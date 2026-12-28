import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import React from 'react';
import { MealsSection } from '../MealsSection';

// Mock dependencies
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

const mockDeleteBulkMealRecord = vi.fn().mockResolvedValue(true);
const mockAddMealRecord = vi.fn().mockResolvedValue({ id: 'meal-new' });
const mockAddFamilyMealRecord = vi.fn().mockResolvedValue({ id: 'family-meal-new' });
const mockUpdateAutoMealAdditionsEnabled = vi.fn().mockResolvedValue(undefined);
const mockLoadSettings = vi.fn().mockResolvedValue(undefined);
let mockAutoMealAdditionsEnabled = true;
let mockMealsDataIsLoaded = true;
let mockMealsLoadFailed = false;
let mockLoadedDates: string[] = [];
const mockLoadDate = vi.fn();
let mockMealRecords: Array<{
    id: string;
    guestId: string;
    pickedUpByGuestId?: string | null;
    count: number;
    date: string;
    type: string;
}> = [
    { id: 'm1', guestId: 'g1', pickedUpByGuestId: 'g2', count: 2, date: '2026-01-08', type: 'guest' },
];
let mockShelterMealRecords: Array<{
    id: string;
    count: number;
    date: string;
    type: string;
}> = [];
let mockLunchBagRecords: Array<{
    id: string;
    guestId?: string | null;
    count: number;
    date: string;
    type: string;
    recordedAt?: string;
}> = [
    { id: 'lb1', type: 'lunch_bag', count: 100, date: '2026-01-08' },
    { id: 'lb2', type: 'lunch_bag', count: 25, date: '2026-01-08' },
];

const mockCheckAndAddAutomaticMeals = vi.fn();

vi.mock('@/stores/useMealsStore', () => ({
    useMealsStore: vi.fn((selector) => {
        const state = {
            isLoaded: mockMealsDataIsLoaded,
            loadFailed: mockMealsLoadFailed,
            loadedSince: mockMealsDataIsLoaded ? '2025-11-24' : null,
            loadedDates: mockLoadedDates,
            loadDate: mockLoadDate,
            mealRecords: mockMealRecords,
            extraMealRecords: [],
            rvMealRecords: [
                { id: 'rv1', type: 'rv_delivery', count: 50, date: '2026-01-08' },
            ],
            shelterMealRecords: mockShelterMealRecords,
            dayWorkerMealRecords: [],
            unitedEffortMealRecords: [],
            lunchBagRecords: mockLunchBagRecords,
            familyMealRecords: [],
            selectedDate: '2026-01-08',
            updateMealRecord: vi.fn().mockResolvedValue(true),
            deleteMealRecord: vi.fn().mockResolvedValue(true),
            deleteRvMealRecord: vi.fn().mockResolvedValue(true),
            deleteExtraMealRecord: vi.fn().mockResolvedValue(true),
            addBulkMealRecord: vi.fn().mockResolvedValue({ id: 'm-new' }),
            deleteBulkMealRecord: mockDeleteBulkMealRecord,
            updateBulkMealRecord: vi.fn().mockResolvedValue(true),
            checkAndAddAutomaticMeals: mockCheckAndAddAutomaticMeals,
            addMealRecord: mockAddMealRecord,
            addFamilyMealRecord: mockAddFamilyMealRecord,
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn((selector) => {
        const state = {
            guests: [
                { id: 'g1', name: 'John Doe', preferredName: 'Johnny' },
                { id: 'g2', name: 'Jane Smith', preferredName: '' },
                { id: 'g3', name: 'Child Example', preferredName: '' },
            ],
            guestFamilies: [
                { id: 'family-1', primaryGuestId: 'g1', enrolledInFamilyMeal: true },
                { id: 'family-2', primaryGuestId: 'g2', enrolledInFamilyMeal: true },
            ],
            guestFamilyMembers: [
                { id: 'fm1', familyId: 'family-1', guestId: 'g1' },
                { id: 'fm2', familyId: 'family-1', guestId: 'g3' },
                { id: 'fm3', familyId: 'family-2', guestId: 'g2' },
            ],
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useSettingsStore', () => ({
    useSettingsStore: vi.fn((selector) => {
        const state = {
            autoMealAdditionsEnabled: mockAutoMealAdditionsEnabled,
            updateAutoMealAdditionsEnabled: mockUpdateAutoMealAdditionsEnabled,
            loadSettings: mockLoadSettings,
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => '2026-01-08',
    pacificDateStringFrom: (date: string | Date) => date ? (typeof date === 'string' ? date : date.toISOString()).slice(0, 10) : null,
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
    parsePacificDateParts: (dateStr: string) => {
        const d = new Date(dateStr + 'T12:00:00');
        return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), dayOfWeek: d.getDay() };
    },
}));

vi.mock('../ServiceDayNote', () => ({
    ServiceDayNote: ({ date, serviceType }: { date: string; serviceType: string }) => (
        <div data-testid="service-day-note">{serviceType}:{date}</div>
    ),
}));

describe('MealsSection Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockAutoMealAdditionsEnabled = true;
        mockMealsDataIsLoaded = true;
        mockMealsLoadFailed = false;
        mockLoadedDates = [];
        mockLoadDate.mockReset().mockResolvedValue(undefined);
        mockMealRecords = [
            { id: 'm1', guestId: 'g1', pickedUpByGuestId: 'g2', count: 2, date: '2026-01-08', type: 'guest' },
        ];
        mockShelterMealRecords = [];
        mockLunchBagRecords = [
            { id: 'lb1', type: 'lunch_bag', count: 100, date: '2026-01-08' },
            { id: 'lb2', type: 'lunch_bag', count: 25, date: '2026-01-08' },
        ];
        mockUpdateAutoMealAdditionsEnabled.mockResolvedValue(undefined);
        mockLoadSettings.mockResolvedValue(undefined);
        mockAddFamilyMealRecord.mockResolvedValue({ id: 'family-meal-new' });
    });

    describe('Rendering', () => {
        it('renders component without crashing', () => {
            render(<MealsSection />);
            // Use heading to be more specific, or verify container if text is split
            expect(screen.getByRole('heading', { level: 2 })).toBeDefined();
        });

        it('shows date navigation buttons', () => {
            render(<MealsSection />);
            const buttons = screen.getAllByRole('button');
            expect(buttons.length).toBeGreaterThan(0);
        });

        it('renders only one set of day navigation arrows for admins with a calendar trigger', () => {
            render(<MealsSection />);
            expect(screen.getAllByLabelText('Previous day')).toHaveLength(1);
            expect(screen.getAllByLabelText('Next day')).toHaveLength(1);
            expect(screen.getByLabelText('Toggle calendar')).toBeInTheDocument();
        });

        it('shows the meal note for the selected date', () => {
            render(<MealsSection />);
            expect(screen.getByTestId('service-day-note')).toHaveTextContent('meals:2026-01-08');
        });

        it('opens the calendar and selects another day for the meal log', async () => {
            const user = userEvent.setup();
            render(<MealsSection />);

            await user.click(screen.getByLabelText('Toggle calendar'));
            await user.click(screen.getAllByRole('button', { name: '5' })[0]);

            expect(screen.getByTestId('service-day-note')).toHaveTextContent('meals:2026-01-05');
        });

        it('renders the meal automation switch', () => {
            render(<MealsSection />);

            screen.getByText('Meal Automation').click();
            expect(screen.getByRole('switch', { name: 'Automatic RV, lunch bag, and day worker additions' })).toBeDefined();
            expect(screen.getByText('Meal Automation')).toBeDefined();
        });
    });

    describe('Meal Automation Toggle', () => {
        it('calls settings store when pausing automatic RV, lunch bag, and day worker additions', async () => {
            const user = userEvent.setup();
            render(<MealsSection />);

            await user.click(screen.getByText('Meal Automation'));
            await user.click(screen.getByRole('switch', { name: 'Automatic RV, lunch bag, and day worker additions' }));

            expect(mockUpdateAutoMealAdditionsEnabled).toHaveBeenCalledWith(false);
        });

        it('triggers checkAndAddAutomaticMeals when resuming automatic meal additions', async () => {
            mockAutoMealAdditionsEnabled = false;
            const user = userEvent.setup();
            render(<MealsSection />);

            mockCheckAndAddAutomaticMeals.mockClear();

            await user.click(screen.getByText('Meal Automation'));
            await user.click(screen.getByRole('switch', { name: 'Automatic RV, lunch bag, and day worker additions' }));

            expect(mockUpdateAutoMealAdditionsEnabled).toHaveBeenCalledWith(true);
            expect(mockCheckAndAddAutomaticMeals).toHaveBeenCalled();
        });
    });

    describe('Statistics Display', () => {
        it('displays RV meals count', () => {
            render(<MealsSection />);
            expect(screen.getByText('50')).toBeDefined();
        });

        it('displays lunch bag count', () => {
            render(<MealsSection />);
            expect(screen.getByText('125')).toBeDefined();
        });

        it('displays distinct guests served alongside guest meals', () => {
            // 3 guest-meal rows across 2 distinct guests = 4 meals, 2 guests.
            // Surfacing both makes the lunch-bag-vs-guests delta visible.
            mockMealRecords = [
                { id: 'm1', guestId: 'g1', count: 2, date: '2026-01-08', type: 'guest' },
                { id: 'm2', guestId: 'g2', count: 1, date: '2026-01-08', type: 'guest' },
                { id: 'm3', guestId: 'g2', count: 1, date: '2026-01-08', type: 'guest' },
            ];

            render(<MealsSection />);

            const guestsServedStat = screen.getByText('Guests Served').closest('div');
            expect(guestsServedStat).not.toBeNull();
            expect(within(guestsServedStat as HTMLElement).getByText('2')).toBeDefined();

            const guestMealsStat = within(screen.getByRole('region', { name: 'Meal summary' })).getByText('Guest Meals').closest('div');
            expect(within(guestMealsStat as HTMLElement).getByText('4')).toBeDefined();
        });

        it('displays only shelter meals from the selected date', () => {
            mockShelterMealRecords = [
                { id: 'shelter-selected', type: 'shelter', count: 7, date: '2026-01-08' },
                { id: 'shelter-other-date', type: 'shelter', count: 382, date: '2026-01-03' },
            ];

            render(<MealsSection />);

            const shelterStat = screen.getByLabelText('Shelter icon').closest('div');
            expect(shelterStat).not.toBeNull();
            expect(within(shelterStat as HTMLElement).getByText('7')).toBeDefined();
            expect(within(shelterStat as HTMLElement).queryByText('389')).toBeNull();
        });

        it('groups the six totals and separates the service breakdown', () => {
            render(<MealsSection />);
            expect(within(screen.getByRole('region', { name: 'Meal summary' })).getAllByRole('definition')).toHaveLength(6);
            [
                'Extra icon',
                'RV icon',
                'Day Worker icon',
                'Shelter icon',
                'United Effort icon',
            ].forEach((label) => {
                expect(screen.getByLabelText(label)).toBeDefined();
            });
        });

        it('shows proxy picker count, self meals and collective pickups', () => {
            mockMealRecords = [
                { id: 'm1', guestId: 'g1', pickedUpByGuestId: 'g2', count: 2, date: '2026-01-08', type: 'guest' },
                { id: 'm2', guestId: 'g2', pickedUpByGuestId: null, count: 3, date: '2026-01-08', type: 'guest' },
            ];

            render(<MealsSection />);

            // 1 picker (g2), 2 collective pickups, 3 self meals, 40% of 5 guest meals
            expect(screen.getByText('1 person picked up 2 meals for others')).toBeDefined();
            expect(screen.getByText('3 meals also collected for themselves · 40% of guest meals.')).toBeDefined();
            const pickup = screen.getByText('1 person picked up 2 meals for others');
            expect(pickup.closest('details')).not.toHaveAttribute('open');
            pickup.click();
            expect(pickup.closest('details')).toHaveAttribute('open');
        });

        it('tracks multiple proxy pickers in a single day', () => {
            mockMealRecords = [
                { id: 'm1', guestId: 'g1', pickedUpByGuestId: 'g2', count: 2, date: '2026-01-08', type: 'guest' },
                { id: 'm2', guestId: 'g2', pickedUpByGuestId: 'g1', count: 1, date: '2026-01-08', type: 'guest' },
            ];

            render(<MealsSection />);

            // 2 pickers (g1 and g2), 3 collective pickups, 3 self meals (each picker has self meal as recipient)
            expect(screen.getByText('2 people picked up 3 meals for others')).toBeDefined();
        });

        it('shows "No proxy pickups" empty state when no proxy records exist', () => {
            mockMealRecords = [
                { id: 'm1', guestId: 'g1', pickedUpByGuestId: null, count: 2, date: '2026-01-08', type: 'guest' },
            ];

            render(<MealsSection />);

            expect(screen.getByText('No proxy pickups logged for this date.')).toBeDefined();
        });

        it('shows a loading placeholder instead of the empty state while meals data has not finished loading', () => {
            mockMealsDataIsLoaded = false;
            mockMealRecords = [
                { id: 'm1', guestId: 'g1', pickedUpByGuestId: null, count: 2, date: '2026-01-08', type: 'guest' },
            ];

            render(<MealsSection />);

            expect(screen.getByText('Loading pickup activity…')).toBeDefined();
            expect(screen.queryByText('No proxy pickups logged for this date.')).toBeNull();
        });
    });

    describe('Dates outside the loaded window', () => {
        const openOldDate = () => {
            // Nov 24 is the cutoff day, 45 days before the mocked today.
            for (let i = 0; i < 45; i++) fireEvent.click(screen.getByLabelText('Previous day'));
        };

        it('does not refetch dates inside the loaded window', () => {
            render(<MealsSection />);
            fireEvent.click(screen.getByLabelText('Previous day'));
            expect(mockLoadDate).not.toHaveBeenCalled();
            expect(screen.getByRole('region', { name: 'Meal summary' })).toBeInTheDocument();
        });

        it('fetches the cutoff day and shows loading instead of zeros', () => {
            mockLoadDate.mockReturnValue(new Promise(() => {}));
            render(<MealsSection />);
            openOldDate();
            expect(mockLoadDate).toHaveBeenCalledTimes(1);
            expect(mockLoadDate).toHaveBeenCalledWith('2025-11-24');
            expect(screen.getByRole('status')).toHaveTextContent('Loading meals for this date');
            expect(screen.queryByRole('region', { name: 'Meal summary' })).toBeNull();
            expect(screen.queryByText('No meals logged for this date')).toBeNull();
        });

        it('shows records once the date has been fetched', () => {
            mockLoadedDates = ['2025-11-24'];
            mockMealRecords = [{ id: 'old', guestId: 'g1', count: 2, date: '2025-11-24', type: 'guest' }];
            render(<MealsSection />);
            openOldDate();
            expect(mockLoadDate).not.toHaveBeenCalled();
            expect(screen.getByText(/Activity Log \(1\)/)).toBeInTheDocument();
        });

        it('offers a retry when the fetch fails', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockLoadDate.mockRejectedValueOnce(new Error('offline')).mockReturnValue(new Promise(() => {}));
            render(<MealsSection />);
            openOldDate();
            expect(await screen.findByRole('alert')).toHaveTextContent('Could not load meals');
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
            expect(screen.getByRole('status')).toBeInTheDocument();
            expect(mockLoadDate).toHaveBeenCalledTimes(2);
            spy.mockRestore();
        });

        it('fetches today on its own when the main load failed', () => {
            mockMealsDataIsLoaded = false;
            mockMealsLoadFailed = true;
            mockLoadDate.mockReturnValue(new Promise(() => {}));
            render(<MealsSection />);
            expect(mockLoadDate).toHaveBeenCalledWith('2026-01-08');
            expect(screen.queryByRole('region', { name: 'Meal summary' })).toBeNull();
        });
    });

    describe('Lunch Bag Assignments', () => {
        it('shows guest-attributed lunch bags with assignment info', () => {
            mockLunchBagRecords = [
                { id: 'lb1', type: 'lunch_bag', count: 1, guestId: 'g1', date: '2026-01-08', recordedAt: '2026-01-08T18:00:00Z' },
                { id: 'lb2', type: 'lunch_bag', count: 25, date: '2026-01-08' },
            ];

            render(<MealsSection />);

            expect(screen.getByText('Lunch Bag Assignments')).toBeDefined();
            const bags = within(screen.getByRole('region', { name: 'Meal summary' })).getByText('Lunch Bags');
            expect(bags.closest('div')).toHaveTextContent('26');
            screen.getByText('Lunch Bag Assignments').click();
            expect(screen.getByText('1 assigned to guests · 25 from bulk entries.')).toBeDefined();
            expect(screen.getByText('Bulk entry')).toBeDefined();
        });

        it('shows an empty state when no lunch bags were logged', () => {
            mockLunchBagRecords = [];

            render(<MealsSection />);

            expect(screen.getByText('No lunch bags logged for this date.')).toBeDefined();
        });

        it('lists who picked up meals for whom in the proxy detail panel', () => {
            render(<MealsSection />);

            // m1: g2 (Jane Smith) picked up 2 meals for g1 (Johnny)
            const detailRow = screen
                .getAllByText(/picked up 2 meals for/)
                .find((el) => within(el).queryByText('Jane Smith'));
            expect(detailRow).toBeDefined();
            expect(within(detailRow as HTMLElement).getByText('Johnny')).toBeDefined();
        });
    });

    describe('Meal Records', () => {
        it('shows guest names in records', () => {
            render(<MealsSection />);
            // Appears in the activity log and in the proxy pickup detail list
            expect(screen.getAllByText('Johnny').length).toBeGreaterThanOrEqual(1);
        });

        it('highlights proxy pickups with handshake type', () => {
            render(<MealsSection />);
            expect(screen.getByText('Proxy Pickup')).toBeDefined();
            expect(screen.queryByText('\u{1F91D} Proxy Pickup')).toBeNull();
            expect(screen.getByText('Picked up by Jane Smith')).toBeDefined();
        });
    });

    describe('Activity Log Filter', () => {
        it('renders filter dropdown with correct options', () => {
            render(<MealsSection />);
            const filterSelect = screen.getByLabelText('Filter activity log');
            expect(filterSelect).toBeDefined();

            const options = within(filterSelect as HTMLElement).getAllByRole('option');
            expect(options.map((o) => o.textContent)).toEqual([
                'All Types',
                'Guest Meals',
                'Extra Meals',
                'RV Meals',
                'Day Worker',
                'Shelter',
                'Lunch Bags',
                'United Effort',
                'Family Meals',
            ]);
        });

        it('filters activity log by selected type', async () => {
            const user = userEvent.setup();
            render(<MealsSection />);

            const filterSelect = screen.getByLabelText('Filter activity log');
            await user.selectOptions(filterSelect, 'lunch_bag');

            // After filtering to lunch_bag, only lunch bag records should appear
            // The header should show filtered count
            expect(screen.getByText(/Activity Log/)).toBeDefined();
        });

        it('shows batch delete button only when filtering lunch bags', async () => {
            const user = userEvent.setup();
            render(<MealsSection />);

            // Initially no batch delete button
            expect(screen.queryByText(/Delete All/)).toBeNull();

            // Select lunch_bag filter
            const filterSelect = screen.getByLabelText('Filter activity log');
            await user.selectOptions(filterSelect, 'lunch_bag');

            // Now batch delete button should appear with count
            expect(screen.getByText('Delete All (2)')).toBeDefined();
        });

        it('calls deleteBulkMealRecord for each lunch bag on batch delete', async () => {
            const user = userEvent.setup();
            // Mock window.confirm to return true
            vi.spyOn(window, 'confirm').mockReturnValue(true);

            render(<MealsSection />);

            const filterSelect = screen.getByLabelText('Filter activity log');
            await user.selectOptions(filterSelect, 'lunch_bag');

            const deleteBtn = screen.getByText('Delete All (2)');
            await user.click(deleteBtn);

            expect(mockDeleteBulkMealRecord).toHaveBeenCalledTimes(2);
            expect(mockDeleteBulkMealRecord).toHaveBeenCalledWith('lb1', 'lunch_bag');
            expect(mockDeleteBulkMealRecord).toHaveBeenCalledWith('lb2', 'lunch_bag');

            vi.restoreAllMocks();
        });

        it('does not delete when confirm is cancelled', async () => {
            const user = userEvent.setup();
            vi.spyOn(window, 'confirm').mockReturnValue(false);

            render(<MealsSection />);

            const filterSelect = screen.getByLabelText('Filter activity log');
            await user.selectOptions(filterSelect, 'lunch_bag');

            const deleteBtn = screen.getByText('Delete All (2)');
            await user.click(deleteBtn);

            expect(mockDeleteBulkMealRecord).not.toHaveBeenCalled();

            vi.restoreAllMocks();
        });
    });

    describe('Individual Meal Limit Pre-check', () => {
        it('blocks adding a meal for a guest already at the base meal limit without calling the store', async () => {
            // g1 has count: 2 meals on 2026-01-08 (at the MAX_BASE_MEALS_PER_DAY limit)
            const user = userEvent.setup();
            render(<MealsSection />);

            // Open the add panel
            const addBtn = screen.getByText('Add Bulk Meals');
            await user.click(addBtn);

            // Scope to the Individual Meal Entry section
            const individualSection = screen.getByText('Individual Meal Entry').closest('section')!;

            // Click on Johnny (g1) who already has 2 meals
            const guestList = within(individualSection).getByTestId('individual-guest-list');
            const johnnyButton = within(guestList).getByRole('button', { name: /Johnny/ });
            await user.click(johnnyButton);

            // Click the add button inside the individual section
            const submitBtn = within(individualSection).getByRole('button', { name: /add.*guest/i });
            await user.click(submitBtn);

            // Should show a specific error toast, NOT call the store
            expect(toast.error).toHaveBeenCalledWith(
                'All 1 selected guest already at the 2 base meals/day limit'
            );
            expect(mockAddMealRecord).not.toHaveBeenCalled();
        });

        it('allows adding a meal for a guest with 0 meals', async () => {
            // g2 (Jane Smith) has no meal records → count = 0
            const user = userEvent.setup();
            render(<MealsSection />);

            const addBtn = screen.getByText('Add Bulk Meals');
            await user.click(addBtn);

            const individualSection = screen.getByText('Individual Meal Entry').closest('section')!;
            const guestList = within(individualSection).getByTestId('individual-guest-list');
            const janeButton = within(guestList).getByRole('button', { name: /Jane Smith/ });
            await user.click(janeButton);

            const submitBtn = within(individualSection).getByRole('button', { name: /add.*guest/i });
            await user.click(submitBtn);

            expect(toast.error).not.toHaveBeenCalled();
            expect(mockAddMealRecord).toHaveBeenCalledWith('g2', 1, null, '2026-01-08');
        });

        it('surfaces specific error message when store addMealRecord throws', async () => {
            mockAddMealRecord.mockRejectedValueOnce(new Error('Guest already has 2 base meals today (max 2)'));
            const user = userEvent.setup();
            render(<MealsSection />);

            const addBtn = screen.getByText('Add Bulk Meals');
            await user.click(addBtn);

            const individualSection = screen.getByText('Individual Meal Entry').closest('section')!;
            const guestList = within(individualSection).getByTestId('individual-guest-list');
            const janeButton = within(guestList).getByRole('button', { name: /Jane Smith/ });
            await user.click(janeButton);

            const submitBtn = within(individualSection).getByRole('button', { name: /add.*guest/i });
            await user.click(submitBtn);

            // With multiple guest handler, failures are counted and reported as a count
            expect(toast.error).toHaveBeenCalledWith('1 guest failed to update');
        });
    });

    describe('Family Meal Program selection', () => {
        const openFamilyPanel = async () => {
            const user = userEvent.setup();
            render(<MealsSection />);
            await user.click(screen.getByRole('button', { name: /add bulk meals/i }));
            await screen.findByText('Family Meal Program');
            return user;
        };

        it('selects all visible households and applies one meal count to all of them', async () => {
            const user = await openFamilyPanel();

            await user.click(screen.getByLabelText('Select all visible households'));
            expect(screen.getByText(/2 households selected · 3 total meals/i)).toBeDefined();

            const bulkInput = screen.getByLabelText('Bulk meals per member for selected households');
            await user.clear(bulkInput);
            await user.type(bulkInput, '3');
            await user.click(screen.getByRole('button', { name: /apply to selected/i }));

            expect((screen.getByLabelText('Meals per member for Johnny household') as HTMLInputElement).value).toBe('3');
            expect((screen.getByLabelText('Meals per member for Jane Smith household') as HTMLInputElement).value).toBe('3');
            expect(screen.getByText(/2 households selected · 9 total meals/i)).toBeDefined();

            await user.click(screen.getByRole('button', { name: /save 2 households/i }));
            await waitFor(() => {
                expect(mockAddFamilyMealRecord).toHaveBeenCalledWith('family-1', 3, 2, '2026-01-08');
                expect(mockAddFamilyMealRecord).toHaveBeenCalledWith('family-2', 3, 1, '2026-01-08');
            });
        });

        it('supports different meal counts for different households', async () => {
            const user = await openFamilyPanel();

            await user.click(screen.getByLabelText('Select Johnny household'));
            fireEvent.change(screen.getByLabelText('Meals per member for Johnny household'), { target: { value: '2' } });

            await user.click(screen.getByLabelText('Select Jane Smith household'));
            fireEvent.change(screen.getByLabelText('Meals per member for Jane Smith household'), { target: { value: '4' } });

            await user.click(screen.getByRole('button', { name: /save 2 households/i }));
            await waitFor(() => {
                expect(mockAddFamilyMealRecord).toHaveBeenCalledWith('family-1', 2, 2, '2026-01-08');
                expect(mockAddFamilyMealRecord).toHaveBeenCalledWith('family-2', 4, 1, '2026-01-08');
            });
        });

        it('select-all respects the household search', async () => {
            const user = await openFamilyPanel();

            await user.type(screen.getByLabelText('Search family meal program households'), 'John');
            await user.click(screen.getByLabelText('Select all visible households'));

            expect(screen.getByRole('button', { name: /save 1 household/i })).toBeDefined();
        });

        it('clears the selection', async () => {
            const user = await openFamilyPanel();

            await user.click(screen.getByLabelText('Select all visible households'));
            await user.click(screen.getByRole('button', { name: /^clear$/i }));

            expect(screen.getByRole('button', { name: /select families above/i })).toBeDisabled();
        });
    });
});
