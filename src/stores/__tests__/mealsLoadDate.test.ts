import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMealsStore, type MealRecord } from '../useMealsStore';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/utils/supabasePagination', () => ({ fetchAllPaginated: vi.fn() }));

const OLD = '2026-11-07';
const meal = (id: string, overrides: Partial<MealRecord> = {}): MealRecord => ({
    id, guestId: `guest-${id}`, count: 1, type: 'guest', date: `${OLD}T12:00:00.000Z`, dateKey: OLD, servedOn: OLD, ...overrides,
});
const recent = meal('recent', { date: '2026-12-28T12:00:00.000Z', dateKey: '2026-12-28', servedOn: '2026-12-28' });

let mealRows: unknown[] = [];
let familyRows: unknown[] = [];
const state = () => useMealsStore.getState();
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

beforeEach(() => {
    useMealsStore.setState(useMealsStore.getInitialState(), true);
    mealRows = [];
    familyRows = [];
    vi.mocked(fetchAllPaginated).mockReset().mockImplementation(async (_client, options) => {
        if (options.table === 'meal_attendance') return mealRows;
        if (options.table === 'family_meal_distributions') return familyRows;
        return [];
    });
});

describe('loadDate', () => {
    it('fetches one service day and keeps records for other days', async () => {
        useMealsStore.setState({ mealRecords: [recent] });
        mealRows = [meal('a'), meal('b', { type: 'lunch_bag' }), meal('c', { type: 'rv' })];
        familyRows = [{ ...meal('f'), type: 'family' }];

        await state().loadDate(OLD);

        for (const table of ['meal_attendance', 'family_meal_distributions']) {
            expect(fetchAllPaginated).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
                table, sinceValue: undefined, filters: [{ column: 'served_on', op: 'eq', value: OLD }],
            }));
        }
        expect(ids(state().mealRecords)).toEqual(['a', 'recent']);
        expect(ids(state().lunchBagRecords)).toEqual(['b']);
        expect(ids(state().rvMealRecords)).toEqual(['c']);
        expect(ids(state().familyMealRecords)).toEqual(['f']);
        expect(state().loadedDates).toEqual([OLD]);
    });

    it('does not duplicate records already in the store', async () => {
        useMealsStore.setState({ mealRecords: [meal('a')] });
        mealRows = [meal('a'), meal('b')];
        await state().loadDate(OLD);
        expect(ids(state().mealRecords)).toEqual(['a', 'b']);
    });

    it('keeps additions, edits and deletions made while the fetch is running', async () => {
        useMealsStore.setState({ mealRecords: [meal('edited'), meal('deleted')] });
        mealRows = [meal('edited'), meal('deleted')];
        const pending = state().loadDate(OLD);
        useMealsStore.setState({ mealRecords: [meal('edited', { count: 2 }), meal('added')] });
        await pending;
        expect(ids(state().mealRecords)).toEqual(['added', 'edited']);
        expect(state().mealRecords.find((r) => r.id === 'edited')?.count).toBe(2);
    });

    it('rejects and does not mark the date loaded when the fetch fails', async () => {
        vi.mocked(fetchAllPaginated).mockRejectedValue(new Error('offline'));
        await expect(state().loadDate(OLD)).rejects.toThrow('offline');
        expect(state().loadedDates).toEqual([]);
    });
});

describe('ensureLoaded coverage', () => {
    it('records the cutoff and forgets individually loaded dates', async () => {
        await state().loadDate(OLD);
        await state().ensureLoaded({ force: true, since: '2026-11-13T20:00:00.000Z' });
        expect(state().loadedSince).toBe('2026-11-13');
        expect(state().loadedDates).toEqual([]);
        expect(state().loadFailed).toBe(false);
    });

    it('flags a failed load, then clears the flag after a good one', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(fetchAllPaginated).mockRejectedValue(new Error('offline'));
        await state().ensureLoaded();
        expect(state()).toMatchObject({ loadFailed: true, isLoaded: false, loadedSince: null });
        vi.mocked(fetchAllPaginated).mockResolvedValue([]);
        await state().ensureLoaded();
        expect(state()).toMatchObject({ loadFailed: false, isLoaded: true });
        spy.mockRestore();
    });
});
