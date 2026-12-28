import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { AnalyticsSection } from '../AnalyticsSection';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { useHolidayStore } from '@/stores/useHolidayStore';
import { useDailyNotesStore } from '@/stores/useDailyNotesStore';
import { useWeatherStore } from '@/stores/useWeatherStore';
import { useHeadlinesStore } from '@/stores/useHeadlinesStore';
import { useModalStore } from '@/stores/useModalStore';
import { todayPacificDateString } from '@/lib/utils/date';

// Mock stores
vi.mock('@/stores/useMealsStore', () => ({
    useMealsStore: vi.fn(),
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: vi.fn(),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn(),
}));

vi.mock('@/stores/useDonationsStore', () => ({
    useDonationsStore: vi.fn(),
}));

vi.mock('@/stores/useHolidayStore', () => ({
    useHolidayStore: vi.fn((selector) => {
        const state = { registrations: [] };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useDailyNotesStore', () => ({
    useDailyNotesStore: vi.fn((selector) => {
        const state = {
            notes: [],
            isLoading: false,
            loadFromSupabase: vi.fn(),
            getNotesForDateRange: vi.fn(() => []),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useWeatherStore', () => ({
    useWeatherStore: vi.fn((selector) => {
        const state = {
            records: [],
            weatherByDate: {},
            isLoading: false,
            ensureLoaded: vi.fn(),
            getWeatherForDate: vi.fn(() => null),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useHeadlinesStore', () => ({
    useHeadlinesStore: vi.fn((selector) => {
        const state = {
            records: [],
            headlineByDate: {},
            isLoading: false,
            ensureLoaded: vi.fn(),
            getHeadlinesForDate: vi.fn(() => []),
            saveHeadlines: vi.fn(),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useModalStore', () => ({
    useModalStore: vi.fn((selector) => {
        const state = { openNoteModal: vi.fn() };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

// Mock Recharts to avoid issues in test environment
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: any) => <div style={{ width: '100%', height: '100%' }}>{children}</div>,
    ComposedChart: ({ children }: any) => <div>{children}</div>,
    AreaChart: ({ children }: any) => <div>{children}</div>,
    BarChart: () => <div />,
    Bar: () => <div />,
    Line: () => <div />,
    XAxis: () => <div />,
    YAxis: () => <div />,
    CartesianGrid: () => <div />,
    Tooltip: () => <div />,
    Legend: () => <div />,
    PieChart: () => <div />,
    Pie: () => <div />,
    Cell: () => <div />,
    Area: ({ dataKey }: any) => <div data-testid={`area-${dataKey}`} />,
}));

describe('AnalyticsSection Demographic Filters', () => {
    const today = todayPacificDateString();

    const mockGuests = [
        { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        { id: 'g2', location: 'Palo Alto', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
        { id: 'g3', location: 'Mountain View', age: 'Adult 18-59', gender: 'Non-binary', housingStatus: 'Temp. shelter' },
        { id: 'g4', location: 'San Jose', age: 'Child 0-17', gender: 'Male', housingStatus: 'RV or vehicle' },
        { id: 'g5', location: 'Unknown', age: 'Unknown', gender: 'Unknown', housingStatus: 'Unknown' },
    ];

    const mockMealRecords = [
        { date: today, guestId: 'g1', count: 1 },
        { date: today, guestId: 'g2', count: 1 },
        { date: today, guestId: 'g3', count: 1 },
        { date: today, guestId: 'g4', count: 1 },
    ];

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: mockMealRecords,
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [],
                laundryRecords: [],
                bicycleRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('renders Demographics tab with filter controls', () => {
        render(<AnalyticsSection />);

        // Switch to Demographics tab
        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Should show demographic filters section
        expect(screen.getByText('Demographic Filters')).toBeDefined();
        // Should show meal types section
        expect(screen.getByText('Meal Types')).toBeDefined();
    });

    it('renders demographic filter section with dropdowns', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Should show all filter dropdowns with default options
        expect(screen.getByText('All Locations')).toBeDefined();
        expect(screen.getByText('All Age Groups')).toBeDefined();
        expect(screen.getByText('All Genders')).toBeDefined();
        expect(screen.getByText('All Statuses')).toBeDefined();
    });

    it('renders demographic breakdown cards', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Should show demographic breakdown section
        expect(screen.getByText('Guest Demographics')).toBeDefined();
        // Should show active guest count badge
        expect(screen.getByText(/active guests/i)).toBeDefined();
    });

    it('allows selecting location filter', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click on location dropdown
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Should show Mountain View filter pill (in the filter pills area)
        const mountainViewPills = screen.getAllByText('Mountain View');
        expect(mountainViewPills.length).toBeGreaterThan(0);
    });

    it('allows selecting multiple location filters', () => {
        render(<AnalyticsSection />);

        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });
        fireEvent.change(locationSelect, { target: { value: 'Palo Alto' } });

        const uniqueGuestsCard = screen.getByRole('group', { name: 'Unique Guests Served' });
        expect(uniqueGuestsCard.querySelector('p.font-metric')?.textContent).toBe('3');
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Palo Alto').length).toBeGreaterThan(0);
    });

    it('allows selecting age group filter', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click on age group dropdown (second dropdown)
        const ageSelect = screen.getByRole('combobox', { name: 'Age Group' });
        fireEvent.change(ageSelect, { target: { value: 'Adult 18-59' } });

        // Should show Adult 18-59 filter pill (check for multiple instances)
        const adultElements = screen.getAllByText('Adult 18-59');
        expect(adultElements.length).toBeGreaterThan(0);
    });

    it('allows selecting gender filter', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click on gender dropdown (third dropdown)
        const genderSelect = screen.getByRole('combobox', { name: 'Gender' });
        fireEvent.change(genderSelect, { target: { value: 'Male' } });

        // Should show Male filter pill (check for multiple instances)
        const maleElements = screen.getAllByText('Male');
        expect(maleElements.length).toBeGreaterThan(0);
    });

    it('allows selecting housing status filter', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click on housing status dropdown (fourth dropdown)
        const housingSelect = screen.getByRole('combobox', { name: 'Housing Status' });
        fireEvent.change(housingSelect, { target: { value: 'Unhoused' } });

        // Should show Unhoused filter pill (check for multiple instances)
        const unhousedElements = screen.getAllByText('Unhoused');
        expect(unhousedElements.length).toBeGreaterThan(0);
    });

    it('allows clearing demographic filters', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Set a filter first
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Should show clear filters button
        expect(screen.getByText('Clear Filters')).toBeDefined();

        // Click clear filters
        fireEvent.click(screen.getByText('Clear Filters'));

        // All filters should reset to 'all'
        expect(screen.getByText('All Locations')).toBeDefined();
    });

    it('shows empty state when no guests match filter', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Apply filter for location with no matching guests
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Unknown' } });

        // Should show empty state
        expect(screen.getByText(/No guests found/i)).toBeDefined();
    });
});

describe('AnalyticsSection Meal Type Filters', () => {
    const today = todayPacificDateString();

    const mockGuests = [
        { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        { id: 'g2', location: 'Palo Alto', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
    ];

    const mockMealRecords = [
        { date: today, guestId: 'g1', count: 1 },
        { date: today, guestId: 'g2', count: 1 },
    ];

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: mockMealRecords,
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [],
                laundryRecords: [],
                bicycleRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('renders meal type filter buttons', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Should show meal type filter buttons
        expect(screen.getByText('Guest Meals')).toBeDefined();
        expect(screen.getByText('Extra Meals')).toBeDefined();
        expect(screen.getByText('RV Meals')).toBeDefined();
        expect(screen.getByText('Day Worker')).toBeDefined();
        expect(screen.getByText('Shelter')).toBeDefined();
        expect(screen.getByText('United Effort')).toBeDefined();
        expect(screen.getByText('Lunch Bags')).toBeDefined();
    });

    it('allows toggling meal type filters', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click on Guest Meals toggle (should deselect)
        const guestMealsBtn = screen.getByText('Guest Meals');
        fireEvent.click(guestMealsBtn);

        // Button should still exist (just toggled off)
        expect(screen.getByText('Guest Meals')).toBeDefined();
    });

    it('allows selecting all meal types', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click Select All - there are two "All" buttons (for meal types and filters)
        const allButtons = screen.getAllByText('All');
        // The first "All" button is in the meal types section
        fireEvent.click(allButtons[0]);

        // All meal types should be selected
        expect(screen.getByText('Guest Meals')).toBeDefined();
    });

    it('allows clearing all meal types', () => {
        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Click Clear - there are multiple "Clear" buttons
        const clearButtons = screen.getAllByText(/Clear/i);
        fireEvent.click(clearButtons[0]);

        // Meal types should still be visible (just toggled off)
        expect(screen.getByText('Guest Meals')).toBeDefined();
    });
});

describe('AnalyticsSection Multiple Filter Combinations', () => {
    const today = todayPacificDateString();

    it('handles combination of demographic filters and meal type filters', () => {
        const mockGuests = [
            { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
            { id: 'g2', location: 'Mountain View', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
        ];

        const mockMealRecords = [
            { date: today, guestId: 'g1', count: 1 },
            { date: today, guestId: 'g2', count: 1 },
        ];

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: mockMealRecords,
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = { showerRecords: [], laundryRecords: [], bicycleRecords: [] };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Apply demographic filter
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Toggle meal type
        const guestMealsBtn = screen.getByText('Guest Meals');
        fireEvent.click(guestMealsBtn);

        // Both types of filters should work together
        // Mountain View should appear in the filter pills
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);
    });

    it('combines multiple demographic filters correctly', () => {
        const mockGuests = [
            { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
            { id: 'g2', location: 'Mountain View', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
            { id: 'g3', location: 'Palo Alto', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        ];

        const mockMealRecords = [
            { date: today, guestId: 'g1', count: 1 },
            { date: today, guestId: 'g2', count: 1 },
            { date: today, guestId: 'g3', count: 1 },
        ];

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: mockMealRecords,
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = { showerRecords: [], laundryRecords: [], bicycleRecords: [] };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        render(<AnalyticsSection />);

        const demographicsTab = screen.getByText('Demographics');
        fireEvent.click(demographicsTab);

        // Apply location filter
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Apply gender filter
        const genderSelect = screen.getByRole('combobox', { name: 'Gender' });
        fireEvent.change(genderSelect, { target: { value: 'Male' } });

        // Should show both filter pills
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);
        const maleElements = screen.getAllByText('Male');
        expect(maleElements.length).toBeGreaterThan(0);
    });
});

describe('AnalyticsSection Overview and Trends data', () => {
    const today = todayPacificDateString();

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: [{ date: today, guestId: 'g1', count: 1 }],
                rvMealRecords: [{ date: today, guestId: null, count: 2 }],
                extraMealRecords: [{ date: today, guestId: null, count: 3 }],
                dayWorkerMealRecords: [{ date: today, guestId: null, count: 4 }],
                shelterMealRecords: [{ date: today, guestId: null, count: 5 }],
                unitedEffortMealRecords: [{ date: today, guestId: null, count: 6 }],
                lunchBagRecords: [{ date: today, guestId: null, count: 7 }],
                holidayRecords: [],
                haircutRecords: [{ date: today, guestId: 'g1' }],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [],
                laundryRecords: [],
                bicycleRecords: [
                    { date: today, guestId: 'g1', status: 'pending' },
                    { date: today, guestId: 'g2', status: 'in_progress' },
                    { date: today, guestId: 'g3', status: 'done' },
                    { date: today, guestId: 'g4', status: 'cancelled' },
                ],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = {
                guests: [
                    { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
                    { id: 'g2', location: 'Palo Alto', age: 'Adult 18-59', gender: 'Female', housingStatus: 'Housed' },
                    { id: 'g3', location: 'San Jose', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Housed' },
                    { id: 'g4', location: 'Unknown', age: 'Unknown', gender: 'Unknown', housingStatus: 'Unknown' },
                ],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('calculates overview meals using all meal categories', () => {
        render(<AnalyticsSection />);
        expect(screen.getByText('28')).toBeDefined();
    });

    it('excludes lunch bags from the Daily Meals & Weather table', () => {
        render(<AnalyticsSection />);
        fireEvent.click(screen.getByText('Trends'));

        const heading = screen.getByText('Daily Meals & Weather');
        const card = heading.closest('div');
        const rows = card?.querySelectorAll('tbody tr') ?? [];
        // Only today has meals: 1+2+3+4+5+6 = 21 hot meals, 7 lunch bags excluded
        expect(rows.length).toBe(1);
        expect(rows[0].querySelectorAll('td')[2].textContent).toBe('21');
    });

    it('shows donation value for the selected analytics date range', () => {
        vi.mocked(useDonationsStore).mockReturnValue({
            donationRecords: [
                { dateKey: today, weightLbs: 10 },
                { date: `${today}T12:00:00`, weight_lbs: '5.5' },
                { dateKey: today, weightLbs: 0 },
                { dateKey: '2020-01-01', weightLbs: 100 },
            ],
        } as any);

        render(<AnalyticsSection />);

        expect(screen.getAllByText('Donations').length).toBeGreaterThan(0);
        expect(screen.getByText('$30.54')).toBeDefined();
    });

    it('counts only done bicycles in overview (matching dashboard logic)', () => {
        render(<AnalyticsSection />);
        // Only 'done' status bicycle records are counted (1 out of 4: pending, in_progress, done, cancelled)
        // Shows both services count and visits count
        expect(screen.getAllByText('1').length).toBeGreaterThan(0);
        // Should show "visit" label (singular)
        expect(screen.getByText('1 visit')).toBeDefined();
        // Should show "services" label
        expect(screen.getByText('services')).toBeDefined();
    });

    it('renders bicycles and haircuts series in trends chart', async () => {
        render(<AnalyticsSection />);

        fireEvent.click(screen.getByText('Trends'));

        await waitFor(() => {
            expect(screen.getByTestId('area-bicycles')).toBeDefined();
            expect(screen.getByTestId('area-haircuts')).toBeDefined();
        });
    });

    it('counts total repair types as services when bicycle has multiple repairTypes', () => {
        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [],
                laundryRecords: [],
                bicycleRecords: [
                    { date: today, guestId: 'g1', status: 'done', repairTypes: ['Flat Tire', 'Brakes', 'Chain'] },
                    { date: today, guestId: 'g2', status: 'done', repairTypes: ['New Bicycle'] },
                ],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        render(<AnalyticsSection />);
        // 2 visits, 4 services (3 + 1)
        expect(screen.getByText('2 visits')).toBeDefined();
        expect(screen.getByText('4')).toBeDefined();
        expect(screen.getByText('services')).toBeDefined();
    });
});

describe('AnalyticsSection Demographics program-aware filtering', () => {
    const today = todayPacificDateString();

    const mockGuests = [
        { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        { id: 'g2', location: 'Palo Alto', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
        { id: 'g3', location: 'San Jose', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Housed' },
    ];

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: [],
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [
                    { date: today, guestId: 'g1', status: 'done' },
                    { date: today, guestId: 'g2', status: 'done' },
                ],
                laundryRecords: [
                    { date: today, guestId: 'g3', status: 'done' },
                ],
                bicycleRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('hides meal type filters when meals program is deselected', () => {
        render(<AnalyticsSection />);

        fireEvent.click(screen.getByText('Demographics'));

        // Meal Types filter should initially be visible (all programs selected by default)
        expect(screen.getByText('Meal Types')).toBeDefined();

        // Deselect Meals program
        fireEvent.click(screen.getByText('Meals'));

        // Meal Types filter should no longer be visible
        expect(screen.queryByText('Meal Types')).toBeNull();
    });

    it('shows shower/laundry guests in demographics when their programs are selected', () => {
        render(<AnalyticsSection />);

        fireEvent.click(screen.getByText('Demographics'));

        // With all programs selected by default, shower + laundry guests (g1, g2, g3) should appear
        // The badge shows "3 active guests"
        expect(screen.getByText(/3 active guests/i)).toBeDefined();
    });

    it('shows only shower guests when only showers program is selected', () => {
        render(<AnalyticsSection />);

        fireEvent.click(screen.getByText('Demographics'));

        // Deselect everything except Showers
        fireEvent.click(screen.getByText('Meals'));
        fireEvent.click(screen.getByText('Laundry'));
        fireEvent.click(screen.getByText('Bicycles'));
        fireEvent.click(screen.getByText('Haircuts'));
        fireEvent.click(screen.getByText('Holidays'));

        // Only showers selected: g1 and g2 have done shower records
        expect(screen.getByText(/2 active guests/i)).toBeDefined();
    });
});

describe('AnalyticsSection Trends chart — Pacific timezone alignment', () => {
    const today = todayPacificDateString();

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: [{ date: today, dateKey: today, guestId: 'g1', count: 5 }],
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [{ date: today, dateKey: today, guestId: 'g1', status: 'done' }],
                laundryRecords: [],
                bicycleRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: [{ id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' }] };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('displays today date range using Pacific timezone in the overview', () => {
        render(<AnalyticsSection />);

        // Click "Today" preset
        fireEvent.change(screen.getByRole('combobox', { name: 'Period' }), { target: { value: 'today' } });

        // The Unique Guests card shows "1 day from M/D/YYYY to M/D/YYYY"
        const todayFormatted = new Date(today + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' });
        expect(screen.getByText(new RegExp(`1 day.*${todayFormatted.replace('/', '\\/')}`))).toBeDefined();
    });

    it('counts today meals under the correct Pacific day', async () => {
        render(<AnalyticsSection />);

        // Overview should show today's meal count
        expect(screen.getByText('5')).toBeDefined();
    });

    it('uses Pacific date string for date range computation', () => {
        render(<AnalyticsSection />);

        // The "Unique Guests Served" card shows the date range — verify it includes today
        const todayFormatted = new Date(today + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' });
        expect(screen.getByText(new RegExp(todayFormatted))).toBeDefined();
    });
});

describe('AnalyticsSection Cross-tab demographic filtering', () => {
    const today = todayPacificDateString();

    const mockGuests = [
        { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        { id: 'g2', location: 'Palo Alto', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
        { id: 'g3', location: 'Mountain View', age: 'Senior 60+', gender: 'Male', housingStatus: 'Unhoused' },
    ];

    const mockMealRecords = [
        { date: today, guestId: 'g1', count: 10 },
        { date: today, guestId: 'g2', count: 5 },
        { date: today, guestId: 'g3', count: 8 },
    ];

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: mockMealRecords,
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [
                    { date: today, guestId: 'g1', status: 'done' },
                    { date: today, guestId: 'g2', status: 'done' },
                ],
                laundryRecords: [],
                bicycleRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('shows filter controls on Overview tab (not just Demographics)', () => {
        render(<AnalyticsSection />);

        // Overview is the default tab — filters should be visible without switching
        expect(screen.getByText('Demographic Filters')).toBeDefined();
        expect(screen.getByText('Meal Types')).toBeDefined();
    });

    it('location filter reduces Overview meal count to matching guests only', () => {
        render(<AnalyticsSection />);

        // Default: all 3 guests → 10 + 5 + 8 = 23
        expect(screen.getByText('23')).toBeDefined();

        // Filter to Mountain View (g1=10, g3=8 → 18)
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        expect(screen.getByText('18')).toBeDefined();
        expect(screen.queryByText('23')).toBeNull();
    });

    it('location filter updates Unique Guests count on Overview', () => {
        render(<AnalyticsSection />);

        const uniqueGuestsCard = screen.getByRole('group', { name: 'Unique Guests Served' });
        expect(uniqueGuestsCard.querySelector('p.font-metric')?.textContent).toBe('3');

        // Filter to Palo Alto (only g2)
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Palo Alto' } });

        expect(uniqueGuestsCard.querySelector('p.font-metric')?.textContent).toBe('1');
    });

    it('location filter applies to shower counts on Overview', () => {
        render(<AnalyticsSection />);

        // Default: 2 showers (g1 and g2)
        const showerLabel = screen.getByText('Showers', { selector: 'span' });
        const showerCard = showerLabel.closest('[role="group"]')!;
        expect(showerCard.querySelector('p.font-metric')?.textContent).toBe('2');

        // Filter to Mountain View (only g1 has a done shower)
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Showers should show 1 (only g1's shower matches)
        expect(showerCard.querySelector('p.font-metric')?.textContent).toBe('1');
    });

    it('age group filter reduces Overview metrics to matching guests', () => {
        render(<AnalyticsSection />);

        // Filter to Senior 60+ (g2=5 meals, g3=8 meals → 13)
        const ageSelect = screen.getByRole('combobox', { name: 'Age Group' });
        fireEvent.change(ageSelect, { target: { value: 'Senior 60+' } });

        expect(screen.getByText('13')).toBeDefined();
    });

    it('combined location + age filter narrows Overview results', () => {
        render(<AnalyticsSection />);

        // Filter to Mountain View + Senior 60+ → only g3 (8 meals)
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        const ageSelect = screen.getByRole('combobox', { name: 'Age Group' });
        fireEvent.change(ageSelect, { target: { value: 'Senior 60+' } });

        expect(screen.getByText('8')).toBeDefined();
    });

    it('filters persist when switching between Overview and Trends tabs', () => {
        render(<AnalyticsSection />);

        // Set location filter on Overview
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Filter pill should show
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);

        // Switch to Trends tab
        fireEvent.click(screen.getByText('Trends'));

        // Filter pill should still be visible
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);

        // Switch to Demographics tab
        fireEvent.click(screen.getByText('Demographics'));

        // Filter pill should still be visible
        expect(screen.getAllByText('Mountain View').length).toBeGreaterThan(0);
    });

    it('clearing filters restores full Overview counts', () => {
        render(<AnalyticsSection />);

        // Apply a filter
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Verify filtered count
        expect(screen.getByText('18')).toBeDefined();

        // Clear filters
        fireEvent.click(screen.getByText('Clear Filters'));

        // Full count should be back
        expect(screen.getByText('23')).toBeDefined();
    });
});

describe('AnalyticsSection meal type filter affects Overview', () => {
    const today = todayPacificDateString();

    const mockGuests = [
        { id: 'g1', location: 'Mountain View', age: 'Adult 18-59', gender: 'Male', housingStatus: 'Unhoused' },
        { id: 'g2', location: 'Palo Alto', age: 'Senior 60+', gender: 'Female', housingStatus: 'Housed' },
    ];

    beforeEach(() => {
        vi.clearAllMocks();

        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: [{ date: today, guestId: 'g1', count: 10 }],
                rvMealRecords: [{ date: today, guestId: 'g2', count: 7 }],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = { showerRecords: [], laundryRecords: [], bicycleRecords: [] };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useGuestsStore).mockImplementation((selector: any) => {
            const state = { guests: mockGuests };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useDonationsStore).mockReturnValue({} as any);
    });

    it('deselecting a meal type removes its count from Overview total', () => {
        render(<AnalyticsSection />);

        // Default: Guest Meals (10) + RV Meals (7) = 17
        expect(screen.getByText('17')).toBeDefined();

        // Deselect RV Meals
        fireEvent.click(screen.getByText('RV Meals'));

        // Should now show only Guest Meals: 10
        expect(screen.getByText('10')).toBeDefined();
        expect(screen.queryByText('17')).toBeNull();
    });

    it('deselecting all meal types shows 0 meals on Overview', () => {
        render(<AnalyticsSection />);

        // Click Clear to deselect all meal types
        const clearButtons = screen.getAllByText(/Clear/i);
        // First "Clear" is in the Meal Types section
        fireEvent.click(clearButtons[0]);

        // Meal count should be 0
        const mealsLabel = screen.getByText('Meals', { selector: 'span' });
        const mealsCard = mealsLabel.closest('[role="group"]')!;
        expect(mealsCard.querySelector('p.font-metric')?.textContent).toBe('0');
    });

    it('meal type filter and location filter combine on Overview', () => {
        render(<AnalyticsSection />);

        const mealsLabel = screen.getByText('Meals', { selector: 'span' });
        const mealsCard = mealsLabel.closest('[role="group"]')!;

        // Default: 17 total (10 + 7)
        expect(mealsCard.querySelector('p.font-metric')?.textContent).toBe('17');

        // Filter to Mountain View (only g1 → Guest Meals: 10, RV: 0)
        const locationSelect = screen.getByRole('combobox', { name: 'Location' });
        fireEvent.change(locationSelect, { target: { value: 'Mountain View' } });

        // Only g1's Guest Meals count: 10
        expect(mealsCard.querySelector('p.font-metric')?.textContent).toBe('10');

        // Deselect Guest Meals → 0 (RV belongs to g2 who is in Palo Alto)
        fireEvent.click(screen.getByText('Guest Meals'));

        expect(mealsCard.querySelector('p.font-metric')?.textContent).toBe('0');
    });
});

describe('AnalyticsSection Weather Attendance Impact', () => {
    const today = todayPacificDateString();

    it('renders weather attendance impact section when weather data exists', () => {
        vi.mocked(useMealsStore).mockImplementation((selector: any) => {
            const state = {
                mealRecords: [{ date: today, guestId: 'g1', count: 120 }],
                rvMealRecords: [],
                extraMealRecords: [],
                dayWorkerMealRecords: [],
                shelterMealRecords: [],
                unitedEffortMealRecords: [],
                lunchBagRecords: [],
                holidayRecords: [],
                haircutRecords: [],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        vi.mocked(useWeatherStore).mockImplementation((selector: any) => {
            const state = {
                records: [],
                weatherByDate: {
                    [today]: {
                        id: 'w-1',
                        date: today,
                        location: 'Mountain View, CA',
                        tempHigh: 76,
                        tempLow: 54,
                        condition: 'Clear',
                        conditionCategory: 'sunny',
                        precipitationSum: 0,
                        hasRain: false,
                    },
                },
                isLoading: false,
                ensureLoaded: vi.fn(),
                getWeatherForDate: vi.fn((date) => (date === today ? {
                    id: 'w-1',
                    date: today,
                    location: 'Mountain View, CA',
                    tempHigh: 76,
                    tempLow: 54,
                    condition: 'Clear',
                    conditionCategory: 'sunny',
                    precipitationSum: 0,
                    hasRain: false,
                } : null)),
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        render(<AnalyticsSection />);
        fireEvent.click(screen.getByText('Trends'));

        expect(screen.getByText(/Weather & Guest Attendance Impact/i)).toBeDefined();
        expect(screen.getByText('Sunny / Clear Days')).toBeDefined();
        expect(screen.getByText('120 meals')).toBeDefined();
    });

    it('counts checked-in holiday program families and children in range', () => {
        vi.mocked(useHolidayStore).mockImplementation((selector: any) => {
            const state = {
                registrations: [
                    {
                        id: 'h-1',
                        status: 'checked_in',
                        checkedInAt: `${today}T18:00:00Z`,
                        children: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
                    },
                    {
                        id: 'h-2',
                        status: 'checked_in',
                        checkedInAt: `${today}T19:00:00Z`,
                        children: [{ id: 'c4' }, { id: 'c5' }],
                    },
                    {
                        id: 'h-3',
                        status: 'registered',
                        createdAt: `${today}T12:00:00Z`,
                        children: [{ id: 'c6' }],
                    },
                    {
                        id: 'h-4',
                        status: 'checked_in',
                        checkedInAt: '2020-12-20T18:00:00Z',
                        children: [{ id: 'c7' }],
                    },
                ],
            };
            return typeof selector === 'function' ? selector(state) : state;
        });

        render(<AnalyticsSection />);

        const subtitle = screen.getByText('2 families · 5 children');
        const card = subtitle.closest('div');
        expect(card?.textContent).toContain('Holidays');
        expect(card?.textContent).toContain('2');
    });
});

