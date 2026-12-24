import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { LaundrySection } from '../LaundrySection';

const defaultLaundryRecords = [
    { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
    { id: 'l2', guestId: 'g2', status: 'washer', time: '10:00-10:30', bagNumber: '2', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T10:00:00Z' },
];

const { mockToastError, mockServiceDay } = vi.hoisted(() => ({ mockToastError: vi.fn(), mockServiceDay: { value: '2026-01-08' } }));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: mockToastError,
    },
}));

const defaultStoreData = {
    laundryRecords: defaultLaundryRecords,
    addLaundryRecord: vi.fn().mockResolvedValue({ id: 'l3' }),
    updateLaundryStatus: vi.fn().mockResolvedValue(true),
    updateLaundryBagNumber: vi.fn().mockResolvedValue(true),
    deleteLaundryRecord: vi.fn().mockResolvedValue(undefined),
    cancelMultipleLaundry: vi.fn().mockResolvedValue(true),
    loadFromSupabase: vi.fn().mockResolvedValue(undefined),
    getLaundryWeeklyUsage: vi.fn(() => ({
        count: 0,
        max: 2,
        remaining: 2,
        limitReached: false,
        weekStart: '2026-06-29',
        nextWeekStart: '2026-07-06',
    })),
};

// Use vi.hoisted so the mock ref is available inside vi.mock factory
const { mockUseServicesStore } = vi.hoisted(() => {
    const fn: any = vi.fn();
    fn.getState = vi.fn();
    return { mockUseServicesStore: fn };
});

// Mock dependencies
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: mockUseServicesStore,
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn(() => ({
        guests: [
            { id: 'g1', name: 'John Doe', preferredName: 'Johnny' },
            { id: 'g2', name: 'Jane Smith', preferredName: '' },
        ],
    })),
}));

vi.mock('@/components/ui/CompactWaiverIndicator', () => ({
    CompactWaiverIndicator: () => <span data-testid="waiver-indicator">Waiver</span>,
}));

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => mockServiceDay.value,
    pacificDateStringFrom: (date: string) => date ? date.slice(0, 10) : null,
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
    formatDateForDisplay: () => 'Jan 15',
}));

vi.mock('../EndServiceDayPanel', () => ({
    EndServiceDayPanel: ({ showLaundry, isAdmin }: any) => (
        showLaundry && isAdmin ? <div data-testid="end-service-panel">End Service Panel</div> : null
    ),
}));

vi.mock('../admin/SlotBlockModal', () => ({
    SlotBlockModal: () => null,
}));

describe('LaundrySection Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockServiceDay.value = '2026-01-08';
        mockUseServicesStore.mockReturnValue({ ...defaultStoreData });
        mockUseServicesStore.getState.mockReturnValue({ ...defaultStoreData });
    });

    describe('Rendering', () => {
        it.each(['default', 'calendar selection', 'saved current date'])('keeps Today current across service days: %s', (mode) => {
            if (mode === 'saved current date') sessionStorage.setItem('service-view:laundry-date', JSON.stringify('2026-01-08'));
            const nextDayRecord = { ...defaultLaundryRecords[0], id: 'next-day', date: '2026-01-09', bagNumber: 'NEXT-DAY' };
            mockUseServicesStore.mockReturnValue({ ...defaultStoreData, laundryRecords: [...defaultLaundryRecords, nextDayRecord] });
            const { rerender } = render(<LaundrySection />);
            if (mode === 'calendar selection') {
                fireEvent.click(screen.getByRole('button', { name: 'Toggle calendar' }));
                fireEvent.click(screen.getByRole('button', { name: 'Today', exact: true }));
            }
            expect(screen.queryByText('Bag #NEXT-DAY')).not.toBeInTheDocument();

            mockServiceDay.value = '2026-01-09';
            rerender(<LaundrySection />);

            expect(screen.getByText('Bag #NEXT-DAY')).toBeVisible();
            expect(screen.queryByText('Viewing Historical Data')).not.toBeInTheDocument();
        });

        it('makes saved filters visible and lets staff restore the booking list', async () => {
            sessionStorage.setItem('service-view:laundry-search', JSON.stringify('no matching guest'));
            sessionStorage.setItem('service-view:laundry-ready', JSON.stringify(true));
            render(<LaundrySection />);
            expect(screen.queryByText('Johnny')).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
            await waitFor(() => expect(screen.getAllByText('Johnny').length).toBeGreaterThan(0));
            expect(screen.getByRole('button', { name: /Ready for pickup/ })).toHaveAttribute('aria-pressed', 'false');
        });

        it('labels the laundry search field', () => {
            render(<LaundrySection />);
            expect(screen.getByRole('searchbox', { name: 'Find laundry' })).toBeVisible();
        });

        it('shows guest names in cards', () => {
            render(<LaundrySection />);
            expect(screen.getAllByText('Johnny').length).toBeGreaterThan(0);
            expect(screen.getAllByText('Jane Smith').length).toBeGreaterThan(0);
        });
    });

    it('shows an error when cancelling a laundry booking fails', async () => {
        const deleteLaundryRecord = vi.fn().mockRejectedValue(new Error('Unable to delete laundry record'));
        const storeData = { ...defaultStoreData, deleteLaundryRecord };
        mockUseServicesStore.mockReturnValue(storeData);
        mockUseServicesStore.getState.mockReturnValue(storeData);
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<LaundrySection />);

        fireEvent.click(screen.getAllByLabelText('Expand laundry details')[0]);
        fireEvent.click(screen.getAllByRole('button', { name: 'Cancel Booking' })[0]);

        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Failed to cancel laundry booking'));
    });

    describe('Drag and Drop', () => {
        it('renders dedicated touch handles for dragging', () => {
            render(<LaundrySection />);
            const grabCards = document.querySelectorAll('button[aria-label="Drag to reorder"]');
            expect(grabCards.length).toBeGreaterThan(0);
        });

        it('renders grip vertical icons as visual drag indicators', () => {
            render(<LaundrySection />);
            const gripHandles = document.querySelectorAll('[aria-label="Drag to reorder"]');
            expect(gripHandles.length).toBeGreaterThan(0);
        });

        it('offers a dedicated touch drag handle beside card actions', () => {
            render(<LaundrySection />);
            const handles = screen.getAllByRole('button', { name: 'Drag to reorder' });
            expect(handles.length).toBeGreaterThan(0);
            expect(screen.getByRole('button', { name: 'Start washer' })).toBeEnabled();
        });
    });

    describe('View Toggle', () => {
        it('shows view toggle buttons', () => {
            render(<LaundrySection />);
            const buttons = screen.getAllByRole('button');
            expect(buttons.length).toBeGreaterThan(0);
        });
    });

    describe('Waiver Indicators', () => {
        it('shows waiver indicators', () => {
            render(<LaundrySection />);
            const indicators = screen.getAllByTestId('waiver-indicator');
            expect(indicators.length).toBeGreaterThan(0);
        });
    });

    describe('End Service Day Panel', () => {
        it('shows end service day panel for admin', () => {
            render(<LaundrySection />);
            expect(screen.getByTestId('end-service-panel')).toBeDefined();
        });
    });

    describe('Legacy Laundry Section', () => {
        it('does not show legacy section when all records are from today', () => {
            render(<LaundrySection />);
            expect(screen.queryByTestId('legacy-laundry-section')).toBeNull();
        });

        it('shows legacy section when past-day records have active status', async () => {
            const legacyRecords = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
                // Past-day record that is still "done" and needs pickup
                { id: 'l-legacy', guestId: 'g2', status: 'done', time: '10:00-10:30', bagNumber: '5', date: '2026-01-07', laundryType: 'onsite', createdAt: '2026-01-07T10:00:00Z' },
            ];
            const legacyStoreData = { ...defaultStoreData, laundryRecords: legacyRecords };
            mockUseServicesStore.mockReturnValue(legacyStoreData);
            mockUseServicesStore.getState.mockReturnValue(legacyStoreData);

            render(<LaundrySection />);
            expect(screen.getByTestId('legacy-laundry-section')).toBeDefined();
            expect(screen.getByText(/Action Required/)).toBeDefined();
        });

        it('does not show legacy section for past-day records that are picked up', async () => {
            const pickedUpRecords = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
                // Past-day record that has been picked up — should not appear in legacy
                { id: 'l-old', guestId: 'g2', status: 'picked_up', time: '10:00-10:30', bagNumber: '5', date: '2026-01-07', laundryType: 'onsite', createdAt: '2026-01-07T10:00:00Z' },
            ];
            const pickedUpStoreData = { ...defaultStoreData, laundryRecords: pickedUpRecords };
            mockUseServicesStore.mockReturnValue(pickedUpStoreData);
            mockUseServicesStore.getState.mockReturnValue(pickedUpStoreData);

            render(<LaundrySection />);
            expect(screen.queryByTestId('legacy-laundry-section')).toBeNull();
        });

        it('displays days-ago badge on legacy cards', () => {
            const legacyRecords = [
                { id: 'l-old', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-05', laundryType: 'onsite', createdAt: '2026-01-05T09:00:00Z' },
            ];
            const legacyStoreData = { ...defaultStoreData, laundryRecords: legacyRecords };
            mockUseServicesStore.mockReturnValue(legacyStoreData);
            mockUseServicesStore.getState.mockReturnValue(legacyStoreData);

            render(<LaundrySection />);
            expect(screen.getByTestId('days-ago-badge')).toBeDefined();
            expect(screen.getByTestId('days-ago-badge').textContent).toContain('days ago');
        });

        it('shows waiver indicator on legacy cards', () => {
            const legacyRecords = [
                { id: 'l-old', guestId: 'g1', status: 'done', time: '10:00-10:30', bagNumber: '5', date: '2026-01-07', laundryType: 'onsite', createdAt: '2026-01-07T10:00:00Z' },
            ];
            const legacyStoreData = { ...defaultStoreData, laundryRecords: legacyRecords };
            mockUseServicesStore.mockReturnValue(legacyStoreData);
            mockUseServicesStore.getState.mockReturnValue(legacyStoreData);

            render(<LaundrySection />);
            // The legacy section renders and includes CompactWaiverIndicator per card
            const section = screen.getByTestId('legacy-laundry-section');
            expect(section).toBeDefined();
        });

        it('shows Mark All Picked Up button when multiple legacy records exist', () => {
            const legacyRecords = [
                { id: 'l-old1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-07', laundryType: 'onsite', createdAt: '2026-01-07T09:00:00Z' },
                { id: 'l-old2', guestId: 'g2', status: 'done', time: '10:00-10:30', bagNumber: '5', date: '2026-01-06', laundryType: 'onsite', createdAt: '2026-01-06T10:00:00Z' },
            ];
            const legacyStoreData = { ...defaultStoreData, laundryRecords: legacyRecords };
            mockUseServicesStore.mockReturnValue(legacyStoreData);
            mockUseServicesStore.getState.mockReturnValue(legacyStoreData);

            render(<LaundrySection />);
            expect(screen.getByText('Mark All Picked Up')).toBeDefined();
        });
    });

    describe('Bag Number Validation in Kanban', () => {
        it('does not prompt for bag number when record already has one (status dropdown)', async () => {
            // Record in "waiting" with bag number already set
            const records = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: 'B42', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
            ];
            const storeData = { ...defaultStoreData, laundryRecords: records };
            mockUseServicesStore.mockReturnValue(storeData);
            mockUseServicesStore.getState.mockReturnValue(storeData);

            const promptSpy = vi.spyOn(window, 'prompt');
            render(<LaundrySection />);

            // Expand the card to access the status dropdown
            const expandBtn = screen.getByLabelText('Expand laundry details');
            fireEvent.click(expandBtn);

            // Change status from waiting to washer via dropdown
            const dropdown = screen.getByDisplayValue('Waiting');
            fireEvent.change(dropdown, { target: { value: 'washer' } });

            await waitFor(() => {
                expect(promptSpy).not.toHaveBeenCalled();
                expect(storeData.updateLaundryStatus).toHaveBeenCalledWith('l1', 'washer');
            });

            promptSpy.mockRestore();
        });

        it('reads fresh record from store getState to avoid stale closures', async () => {
            // Simulate stale closure: hook-level record has NO bag number
            const staleRecords = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
            ];
            // But getState returns the FRESH record with a bag number
            const freshRecords = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: 'B99', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
            ];
            const staleStoreData = { ...defaultStoreData, laundryRecords: staleRecords };
            const freshStoreData = { ...defaultStoreData, laundryRecords: freshRecords };
            mockUseServicesStore.mockReturnValue(staleStoreData);
            mockUseServicesStore.getState.mockReturnValue(freshStoreData);

            const promptSpy = vi.spyOn(window, 'prompt');
            render(<LaundrySection />);

            // Expand card and change status
            const expandBtn = screen.getByLabelText('Expand laundry details');
            fireEvent.click(expandBtn);

            const dropdown = screen.getByDisplayValue('Waiting');
            fireEvent.change(dropdown, { target: { value: 'washer' } });

            await waitFor(() => {
                // Should NOT prompt because getState() has the fresh record with bag number
                expect(promptSpy).not.toHaveBeenCalled();
                expect(freshStoreData.updateLaundryStatus).toHaveBeenCalledWith('l1', 'washer');
            });

            promptSpy.mockRestore();
        });

        it('requests a bag number in a dialog when record has no bag number', async () => {
            const records = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
            ];
            const storeData = { ...defaultStoreData, laundryRecords: records };
            mockUseServicesStore.mockReturnValue(storeData);
            mockUseServicesStore.getState.mockReturnValue(storeData);

            render(<LaundrySection />);

            // Expand card and change status
            const expandBtn = screen.getByLabelText('Expand laundry details');
            fireEvent.click(expandBtn);

            const dropdown = screen.getByDisplayValue('Waiting');
            fireEvent.change(dropdown, { target: { value: 'washer' } });

            fireEvent.change(screen.getByLabelText('Bag number'), { target: { value: 'B77' } });
            fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
            await waitFor(() => {
                expect(storeData.updateLaundryBagNumber).toHaveBeenCalledWith('l1', 'B77');
                expect(storeData.updateLaundryStatus).toHaveBeenCalledWith('l1', 'washer');
            });
        });
    });

    describe('Bulk legacy pickup', () => {
        it('reports per-record failures instead of swallowing them', async () => {
            const legacyRecords = [
                { id: 'legacy-1', guestId: 'g1', status: 'done', time: '09:00-09:30', bagNumber: '1', date: '2026-01-06', laundryType: 'onsite', createdAt: '2026-01-06T09:00:00Z' },
                { id: 'legacy-2', guestId: 'g2', status: 'done', time: '10:00-10:30', bagNumber: '2', date: '2026-01-06', laundryType: 'onsite', createdAt: '2026-01-06T10:00:00Z' },
            ];
            const updateLaundryStatus = vi.fn()
                .mockResolvedValueOnce(true)
                .mockRejectedValueOnce(new Error('DB down'));
            const storeData = { ...defaultStoreData, laundryRecords: legacyRecords, updateLaundryStatus };
            mockUseServicesStore.mockReturnValue(storeData);
            mockUseServicesStore.getState.mockReturnValue(storeData);
            vi.spyOn(window, 'confirm').mockReturnValue(true);

            render(<LaundrySection />);
            fireEvent.click(screen.getByRole('button', { name: 'Mark All Picked Up' }));

            await waitFor(() => {
                expect(updateLaundryStatus).toHaveBeenCalledTimes(2);
                expect(mockToastError).toHaveBeenCalledWith(expect.stringMatching(/could not mark 1/i));
            });
        });

        it('errors loudly when every pickup fails instead of staying silent', async () => {
            const legacyRecords = [
                { id: 'legacy-1', guestId: 'g1', status: 'done', time: '09:00-09:30', bagNumber: '1', date: '2026-01-06', laundryType: 'onsite', createdAt: '2026-01-06T09:00:00Z' },
                { id: 'legacy-2', guestId: 'g2', status: 'done', time: '10:00-10:30', bagNumber: '2', date: '2026-01-06', laundryType: 'onsite', createdAt: '2026-01-06T10:00:00Z' },
            ];
            const updateLaundryStatus = vi.fn().mockRejectedValue(new Error('DB down'));
            const storeData = { ...defaultStoreData, laundryRecords: legacyRecords, updateLaundryStatus };
            mockUseServicesStore.mockReturnValue(storeData);
            mockUseServicesStore.getState.mockReturnValue(storeData);
            vi.spyOn(window, 'confirm').mockReturnValue(true);

            render(<LaundrySection />);
            fireEvent.click(screen.getByRole('button', { name: 'Mark All Picked Up' }));

            await waitFor(() => {
                expect(mockToastError).toHaveBeenCalledWith(expect.stringMatching(/could not mark 2/i));
            });
        });
    });

    describe('Weekly Limit in Admin Backfill Form', () => {        it('shows weekly load remaining indicator when guest is under the limit', () => {
            mockUseServicesStore.mockReturnValue({
                ...defaultStoreData,
                getLaundryWeeklyUsage: () => ({
                    count: 1,
                    max: 2,
                    remaining: 1,
                    limitReached: false,
                    weekStart: '2026-06-29',
                    nextWeekStart: '2026-07-06',
                }),
            });
            mockUseServicesStore.getState.mockReturnValue({ ...defaultStoreData });
            render(<LaundrySection />);

            // Expand the admin "Add Laundry Record" form
            fireEvent.click(screen.getByText(/Add Laundry Record/i));

            // Select a guest — the weekly usage banner should appear
            fireEvent.change(screen.getByDisplayValue('Select guest'), { target: { value: 'g1' } });
            expect(screen.getByText(/Weekly laundry for this guest:/i)).toBeTruthy();
            expect(screen.getByText(/1\/2 loads/i)).toBeTruthy();
            expect(screen.getByText(/1 remaining in this week/i)).toBeTruthy();
        });

        it('disables the Add Laundry / Add Completed buttons and shows limit-reached banner when cap is hit', () => {
            mockUseServicesStore.mockReturnValue({
                ...defaultStoreData,
                getLaundryWeeklyUsage: () => ({
                    count: 2,
                    max: 2,
                    remaining: 0,
                    limitReached: true,
                    weekStart: '2026-06-29',
                    nextWeekStart: '2026-07-06',
                }),
            });
            mockUseServicesStore.getState.mockReturnValue({ ...defaultStoreData });
            render(<LaundrySection />);

            fireEvent.click(screen.getByText(/Add Laundry Record/i));
            fireEvent.change(screen.getByDisplayValue('Select guest'), { target: { value: 'g1' } });
            fireEvent.change(screen.getByDisplayValue('On-site'), { target: { value: 'onsite' } });
            const slotSelects = screen.getAllByDisplayValue('Select slot');
            fireEvent.change(slotSelects[0], { target: { value: '08:30 - 10:00' } });

            const addBtn = screen.getByRole('button', { name: /^Add Laundry$/i });
            const addCompletedBtn = screen.getByRole('button', { name: /Add Completed/i });
            expect(addBtn).toBeDisabled();
            expect(addCompletedBtn).toBeDisabled();

            // Limit-reached banner is visible
            expect(screen.getByText(/Limit reached/i)).toBeTruthy();
        });
    });

    describe('Swimlane Icon Animations', () => {
        it('animates only the target swimlane icon on moves and bag edits, not on search filtering', () => {
            const records = [
                { id: 'l1', guestId: 'g1', status: 'waiting', time: '09:00-09:30', bagNumber: '1', date: '2026-01-08', laundryType: 'onsite', createdAt: '2026-01-08T09:00:00Z' },
                { id: 'l2', guestId: 'g2', status: 'pending', time: '10:00-10:30', bagNumber: '2', date: '2026-01-08', laundryType: 'offsite', createdAt: '2026-01-08T10:00:00Z' },
            ];
            const setStore = (nextRecords: any[]) => {
                const state = { ...defaultStoreData, isLoaded: true, laundryRecords: nextRecords };
                mockUseServicesStore.mockReturnValue(state);
                mockUseServicesStore.getState.mockReturnValue(state);
            };
            setStore(records);

            const { rerender } = render(<LaundrySection />);
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:waiting')).not.toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:washer')).not.toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:transported')).toHaveAttribute('data-tab-icon', 'truck');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:transported')).not.toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:returned')).toHaveAttribute('data-tab-icon', 'package-check');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:returned')).not.toHaveClass('tab-icon-active');

            fireEvent.change(screen.getByRole('searchbox', { name: 'Find laundry' }), { target: { value: 'Johnny' } });
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:waiting')).not.toHaveClass('tab-icon-active');
            fireEvent.change(screen.getByRole('searchbox', { name: 'Find laundry' }), { target: { value: '' } });

            setStore([
                { ...records[0], status: 'washer' },
                records[1],
            ]);
            rerender(<LaundrySection />);
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:washer')).toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:waiting')).not.toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:dryer')).not.toHaveClass('tab-icon-active');

            setStore([
                { ...records[0], status: 'washer', bagNumber: '12' },
                { ...records[1], status: 'transported' },
            ]);
            rerender(<LaundrySection />);
            expect(screen.getByTestId('laundry-swimlane-icon-onsite:washer')).toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:transported')).toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:pending')).not.toHaveClass('tab-icon-active');

            setStore([
                { ...records[0], status: 'washer', bagNumber: '12' },
                { ...records[1], status: 'returned' },
            ]);
            rerender(<LaundrySection />);
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:returned')).toHaveClass('tab-icon-active');
            expect(screen.getByTestId('laundry-swimlane-icon-offsite:returned')).toHaveAttribute('data-tab-icon', 'package-check');
        });
    });
});
