import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useServicesStore } from '../useServicesStore';
import { useGuestsStore } from '../useGuestsStore';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/utils/supabasePagination', () => ({ fetchAllPaginated: vi.fn() }));

const OLD = '2026-11-07';
const SINCE = '2026-11-13T20:00:00.000Z';
const row = (id: string, dateKey = OLD, status = 'done') => ({
    id, guestId: 'g1', date: `${dateKey}T20:00:00.000Z`, dateKey, status,
}) as any;
let rows: Record<string, any[]> = {};
const state = () => useServicesStore.getState();
const ids = (records: { id: string }[]) => records.map((r) => r.id).sort();
const KEYS = ['showerRecords', 'laundryRecords', 'bicycleRecords'] as const;
const setTables = (records: any[]) => {
    rows = { shower_reservations: records, laundry_bookings: records, bicycle_repairs: records };
};

beforeEach(() => {
    useServicesStore.setState(useServicesStore.getInitialState(), true);
    useGuestsStore.setState({ guests: [{ id: 'g1' }] as any });
    rows = {};
    vi.mocked(fetchAllPaginated).mockReset().mockImplementation(async (_client, options) => rows[options.table] ?? []);
});

describe('loadDate', () => {
    it('queries each table for that day only', async () => {
        await state().loadDate(OLD);
        for (const table of ['shower_reservations', 'laundry_bookings']) {
            expect(fetchAllPaginated).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
                table, sinceValue: undefined, filters: [{ column: 'scheduled_for', op: 'eq', value: OLD }],
            }));
        }
        expect(fetchAllPaginated).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
            table: 'bicycle_repairs',
            filters: [
                { column: 'requested_at', op: 'gte', value: '2026-11-07T00:00:00.000Z' },
                { column: 'requested_at', op: 'lt', value: '2026-11-09T00:00:00.000Z' },
            ],
        }));
    });

    it.each(KEYS)('adds the day to %s, keeps other days and drops neighboring rows', async (key) => {
        useServicesStore.setState({ [key]: [row('recent', '2026-12-28')] });
        setTables([row('old'), row('neighbor', '2026-11-08')]);
        await state().loadDate(OLD);
        expect(ids(state()[key])).toEqual(['old', 'recent']);
        expect(state().loadedDates).toEqual([OLD]);
    });

    it.each(KEYS)('keeps %s changes made while the fetch is running', async (key) => {
        const before = [row('edited'), row('deleted')];
        useServicesStore.setState({ [key]: before });
        setTables(before);
        const pending = state().loadDate(OLD);
        useServicesStore.setState({ [key]: [row('edited', OLD, 'cancelled'), row('added')] });
        await pending;
        expect(ids(state()[key])).toEqual(['added', 'edited']);
        expect(state()[key].find((r) => r.id === 'edited')?.status).toBe('cancelled');
    });

    it('rejects and does not mark the date loaded when the fetch fails', async () => {
        vi.mocked(fetchAllPaginated).mockRejectedValue(new Error('offline'));
        await expect(state().loadDate(OLD)).rejects.toThrow('offline');
        expect(state().loadedDates).toEqual([]);
    });
});

describe('periodic reload', () => {
    it.each(KEYS)('keeps an individually loaded day in %s', async (key) => {
        setTables([row('old')]);
        await state().loadDate(OLD);
        setTables([row('recent', '2026-12-28')]);
        await state().ensureLoaded({ force: true, since: SINCE });
        expect(ids(state()[key])).toEqual(['old', 'recent']);
        expect(state()).toMatchObject({ loadedSince: '2026-11-13', loadedDates: [OLD] });
    });

    it.each(KEYS)('does not bring back an old %s record deleted during the reload', async (key) => {
        setTables([row('old'), row('deleted')]);
        await state().loadDate(OLD);
        setTables([]);
        const pending = state().ensureLoaded({ force: true, since: SINCE });
        useServicesStore.setState((s) => ({ [key]: (s[key] as any[]).filter((r) => r.id !== 'deleted') }));
        await pending;
        expect(ids(state()[key])).toEqual(['old']);
    });

    it('trusts the reload for days inside its window', async () => {
        setTables([row('gone', '2026-12-01')]);
        await state().loadDate('2026-12-01');
        setTables([]);
        await state().ensureLoaded({ force: true, since: SINCE });
        expect(state().showerRecords).toEqual([]);
    });
});
