import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * Integration tests for the Services page data loading.
 *
 * Unlike the smoke tests, these use the REAL zustand stores and only mock
 * Supabase at the client edge. This covers the wiring between the page's
 * tab-loading effect and the stores — the seam where a v0.6.0 regression
 * built the list of loaders but never invoked them, leaving the whole
 * Service Center empty (see CHANGELOG 0.6.6).
 */

// Mock next/dynamic so heavy tab sections render as placeholders; the
// data-loading effect under test lives on the page component itself.
vi.mock('next/dynamic', () => ({
    default: (_loader: unknown, options?: { loading?: React.ComponentType }) => {
        const MockDynamicComponent = () => {
            const Loading = options?.loading;
            return Loading ? <Loading /> : null;
        };
        return MockDynamicComponent;
    },
}));

const searchParamsRef = { current: new URLSearchParams() };
vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    usePathname: () => '/services',
    useSearchParams: () => searchParamsRef.current,
}));

vi.mock('next-auth/react', () => ({
    useSession: () => ({ data: { user: { role: 'admin', name: 'Staff' } }, status: 'authenticated' }),
    SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Universal chainable query builder: every filter/modifier returns itself and
// awaiting it resolves with the rows registered for its table.
const tableRows: Record<string, any[]> = {};
const tableErrors: Record<string, { message: string }> = {};
const queriedTables: string[] = [];

const makeBuilder = (table: string) => {
    const result = { data: tableRows[table] ?? [], error: tableErrors[table] ?? null, count: (tableRows[table] ?? []).length };
    const builder: any = {
        then: (resolve: (value: typeof result) => unknown, reject?: (reason?: unknown) => unknown) =>
            Promise.resolve(result).then(resolve, reject),
    };
    for (const method of [
        'select', 'order', 'range', 'limit', 'single', 'maybeSingle',
        'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'is', 'not', 'or', 'ilike', 'like',
        'insert', 'update', 'delete', 'upsert', 'overlaps', 'contains', 'textSearch',
    ]) {
        builder[method] = vi.fn(() => builder);
    }
    return builder;
};

vi.mock('@/lib/supabase/client', () => ({
    createClient: vi.fn(() => ({
        from: vi.fn((table: string) => {
            queriedTables.push(table);
            return makeBuilder(table);
        }),
        rpc: vi.fn(() => makeBuilder('__rpc__')),
        channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn() })),
        removeChannel: vi.fn(),
        auth: { getSession: vi.fn(async () => ({ data: { session: null }, error: null })) },
    })),
}));

import ServicesPage from '../services/page';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { useRemindersStore } from '@/stores/useRemindersStore';
import { useDailyNotesStore } from '@/stores/useDailyNotesStore';
import { todayPacificDateString } from '@/lib/utils/date';

const originalLoaders = {
    services: useServicesStore.getState().ensureLoaded,
    guests: useGuestsStore.getState().ensureLoaded,
    meals: useMealsStore.getState().ensureLoaded,
    reminders: useRemindersStore.getState().ensureLoaded,
    dailyNotes: useDailyNotesStore.getState().ensureLoaded,
};

beforeEach(() => {
    queriedTables.length = 0;
    for (const key of Object.keys(tableRows)) delete tableRows[key];
    for (const key of Object.keys(tableErrors)) delete tableErrors[key];
    searchParamsRef.current = new URLSearchParams();
    useServicesStore.setState({
        isLoaded: false,
        isLoading: false,
        loadError: null,
        showerRecords: [],
        laundryRecords: [],
        bicycleRecords: [],
    } as any);
});

afterEach(() => {
    useServicesStore.setState({ ensureLoaded: originalLoaders.services } as any);
    useGuestsStore.setState({ ensureLoaded: originalLoaders.guests } as any);
    useMealsStore.setState({ ensureLoaded: originalLoaders.meals } as any);
    useRemindersStore.setState({ ensureLoaded: originalLoaders.reminders } as any);
    useDailyNotesStore.setState({ ensureLoaded: originalLoaders.dailyNotes } as any);
});

describe('ServicesPage data loading (integration, real stores)', () => {
    it('shows a visible error and lets staff retry a failed booking load', async () => {
        searchParamsRef.current = new URLSearchParams('tab=laundry');
        tableErrors.laundry_bookings = { message: 'Offline' };
        render(<ServicesPage />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load service bookings');
        delete tableErrors.laundry_bookings;
        fireEvent.click(screen.getByRole('button', { name: 'Retry loading bookings' }));
        await waitFor(() => expect(useServicesStore.getState().isLoaded).toBe(true));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('loads laundry bookings from Supabase into the store when the page mounts', async () => {
        const today = todayPacificDateString();
        tableRows['laundry_bookings'] = [
            {
                id: 'laundry-1',
                guest_id: 'guest-1',
                scheduled_for: today,
                slot_label: '08:30 - 09:45',
                laundry_type: 'onsite',
                bag_number: '11',
                status: 'waiting',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            },
        ];

        render(<ServicesPage />);

        // The page must fetch on its own — without any other page having
        // populated the stores first.
        await waitFor(() => {
            expect(queriedTables).toContain('laundry_bookings');
            const { laundryRecords } = useServicesStore.getState();
            expect(laundryRecords).toHaveLength(1);
            expect((laundryRecords[0] as any).bagNumber).toBe('11');
        });
    });

    it('invokes the loaders for every dataset the overview tab needs', async () => {
        const spies = {
            services: vi.fn(async () => {}),
            guests: vi.fn(async () => {}),
            meals: vi.fn(async () => {}),
        };
        useServicesStore.setState({ ensureLoaded: spies.services } as any);
        useGuestsStore.setState({ ensureLoaded: spies.guests } as any);
        useMealsStore.setState({ ensureLoaded: spies.meals } as any);

        render(<ServicesPage />);

        await waitFor(() => {
            expect(spies.services).toHaveBeenCalled();
            expect(spies.guests).toHaveBeenCalled();
            expect(spies.meals).toHaveBeenCalled();
        });
    });

    it('invokes the loaders for the laundry tab', async () => {
        searchParamsRef.current = new URLSearchParams('tab=laundry');
        const spies = {
            services: vi.fn(async () => {}),
            guests: vi.fn(async () => {}),
            reminders: vi.fn(async () => {}),
        };
        useServicesStore.setState({ ensureLoaded: spies.services } as any);
        useGuestsStore.setState({ ensureLoaded: spies.guests } as any);
        useRemindersStore.setState({ ensureLoaded: spies.reminders } as any);

        render(<ServicesPage />);

        await waitFor(() => {
            expect(spies.services).toHaveBeenCalled();
            expect(spies.guests).toHaveBeenCalled();
            expect(spies.reminders).toHaveBeenCalled();
        });
    });

    it.each(['meals', 'showers', 'laundry'])('loads daily notes for the %s tab', async (tab) => {
        searchParamsRef.current = new URLSearchParams(`tab=${tab}`);
        const ensureDailyNotesLoaded = vi.fn(async () => {});
        useDailyNotesStore.setState({ ensureLoaded: ensureDailyNotesLoaded } as any);

        render(<ServicesPage />);

        await waitFor(() => {
            expect(ensureDailyNotesLoaded).toHaveBeenCalled();
        });
    });

    it('reloads service records when the device comes back online', async () => {
        render(<ServicesPage />);
        await waitFor(() => expect(queriedTables).toContain('shower_reservations'));
        queriedTables.length = 0;

        window.dispatchEvent(new Event('online'));

        await waitFor(() => {
            expect(queriedTables).toContain('shower_reservations');
            expect(queriedTables).toContain('laundry_bookings');
        });
    });

    it('switches service tabs immediately and keeps visited tabs mounted', async () => {
        const pushStateSpy = vi.spyOn(window.history, 'pushState');

        render(<ServicesPage />);

        const overviewTab = screen.getByTestId('services-tab-overview-desktop');
        const showersTab = screen.getByTestId('services-tab-showers-desktop');
        const laundryTab = screen.getByTestId('services-tab-laundry-desktop');

        fireEvent.click(showersTab);
        expect(pushStateSpy).toHaveBeenCalledWith(null, '', expect.stringContaining('tab=showers'));
        expect(showersTab).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(laundryTab);
        expect(pushStateSpy).toHaveBeenCalledWith(null, '', expect.stringContaining('tab=laundry'));
        expect(laundryTab).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(overviewTab);
        expect(pushStateSpy).toHaveBeenCalledWith(null, '', expect.stringContaining('tab=overview'));
        expect(overviewTab).toHaveAttribute('aria-pressed', 'true');

        pushStateSpy.mockRestore();
    });

    it('runs the turkey automatically once an hour across Showers and Laundry', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-16T20:00:00Z'));
        window.localStorage.removeItem('hopes-corner:running-turkey:services-last-run');
        const { unmount } = render(<ServicesPage />);
        const overlay = () => screen.queryByTestId('running-turkey-overlay');
        const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
        const select = (tab: string) => fireEvent.click(screen.getByTestId(`services-tab-${tab}-desktop`));

        try {
            await advance(3_600_000);
            expect(overlay()).toBeNull();

            select('showers');
            await advance(3_599_999);
            expect(overlay()).toBeNull();
            select('laundry');
            await advance(1);
            expect(overlay()).toBeInTheDocument();

            select('overview');
            expect(overlay()).toBeNull();
            select('showers');
            await advance(3_599_999);
            expect(overlay()).toBeNull();
            await advance(1);
            expect(overlay()).toBeInTheDocument();
        } finally {
            unmount();
            vi.useRealTimers();
        }
    });
});
