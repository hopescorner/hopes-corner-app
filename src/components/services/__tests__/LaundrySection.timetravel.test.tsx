import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import '@testing-library/jest-dom';

// Mock next-auth session
let mockRole = 'admin';
vi.mock('next-auth/react', () => ({
    useSession: () => ({
        data: { user: { role: mockRole } },
        status: 'authenticated',
    }),
}));

// Mock framer-motion to avoid animation issues in tests
vi.mock('framer-motion', () => ({
    motion: {
        div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    },
    AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock date utilities
vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => '2024-01-15',
    pacificDateStringFrom: (date: string) => date.split('T')[0],
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
}));

// Mock stores
const { mockDeleteLaundryRecord, mockLaundryRecords, mockAddLaundryRecord, mockLoadedDates } = vi.hoisted(() => ({
    mockLoadedDates: [] as string[], // Stable, as it is in the real store
    mockDeleteLaundryRecord: vi.fn(),
    mockAddLaundryRecord: vi.fn().mockResolvedValue({ id: 'new-laundry' }),
    mockLaundryRecords: [
        { id: '1', guestId: 'g1', date: '2024-01-15', status: 'waiting', laundryType: 'onsite', bagNumber: null },
        { id: '2', guestId: 'g2', date: '2024-01-15', status: 'washer', laundryType: 'onsite', bagNumber: '101' },
        { id: '3', guestId: 'g3', date: '2024-01-15', status: 'picked_up', laundryType: 'onsite', bagNumber: '102' },
        { id: '4', guestId: 'g4', date: '2024-01-14', status: 'done', laundryType: 'onsite', bagNumber: '103' },
        { id: '5', guestId: 'g5', date: '2024-01-14', status: 'picked_up', laundryType: 'onsite', bagNumber: '104' },
        { id: '6', guestId: 'g1', date: '2024-01-14', status: 'waiting', laundryType: 'onsite', bagNumber: null },
    ]
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: () => ({
        laundryRecords: mockLaundryRecords,
        loadedSince: '2000-01-01',
        loadedDates: mockLoadedDates,
        addLaundryRecord: mockAddLaundryRecord,
        updateLaundryStatus: vi.fn(),
        updateLaundryBagNumber: vi.fn(),
        cancelMultipleLaundry: vi.fn(),
        deleteLaundryRecord: mockDeleteLaundryRecord,
        getLaundryWeeklyUsage: () => ({
            count: 0,
            max: 2,
            remaining: 2,
            limitReached: false,
            weekStart: '2026-06-29',
            nextWeekStart: '2026-07-06',
        }),
    }),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: () => ({
        guests: [
            { id: 'g1', name: 'John Doe', preferredName: '' },
            { id: 'g2', name: 'Jane Smith', preferredName: 'Janie' },
            { id: 'g3', name: 'Bob Wilson', preferredName: '' },
            { id: 'g4', name: 'Alice Brown', preferredName: '' },
            { id: 'g5', name: 'Charlie Davis', preferredName: '' },
        ],
    }),
}));

// Mock child components to simplify tests
vi.mock('../CompactLaundryList', () => ({
    default: () => <div data-testid="compact-laundry-list">Compact List</div>,
}));

vi.mock('../../admin/SlotBlockModal', () => ({
    SlotBlockModal: () => null,
}));

vi.mock('../EndServiceDayPanel', () => ({
    EndServiceDayPanel: ({ isAdmin }: any) =>
        isAdmin ? <div data-testid="end-service-panel">End Service Panel</div> : null,
}));

vi.mock('../ServiceDatePicker', () => ({
    ServiceDatePicker: ({ selectedDate, onDateChange, isAdmin }: any) =>
        isAdmin ? (
            <div data-testid="service-date-picker">
                <span data-testid="selected-date">{selectedDate}</span>
                <button
                    data-testid="go-to-yesterday"
                    onClick={() => onDateChange('2024-01-14')}
                >
                    Go to Yesterday
                </button>
                <button
                    data-testid="go-to-today"
                    onClick={() => onDateChange('2024-01-15')}
                >
                    Go to Today
                </button>
            </div>
        ) : null,
}));

vi.mock('../ServiceDayNote', () => ({
    ServiceDayNote: ({ date, serviceType }: { date: string; serviceType: string }) => (
        <div data-testid="service-day-note">{serviceType}:{date}</div>
    ),
}));

vi.mock('@/components/ui/CompactWaiverIndicator', () => ({
    CompactWaiverIndicator: () => null,
}));

// Import component after mocks are set up
import { LaundrySection } from '../LaundrySection';

describe('LaundrySection Time Travel', () => {
    beforeEach(() => {
        mockRole = 'admin';
        vi.clearAllMocks();
    });

    it('allows staff to use historical add actions', () => {
        mockRole = 'staff';
        render(<LaundrySection />);
        // Expand the collapsed add form first
        fireEvent.click(screen.getByRole('button', { name: /Add Laundry Record/ }));
        expect(screen.getByRole('button', { name: 'Add Completed' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Add Laundry' })).toBeInTheDocument();
    });

    it('adds a completed laundry record for a historical date', async () => {
        render(<LaundrySection />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('go-to-yesterday'));
        });

        // Expand the collapsed add form first
        fireEvent.click(screen.getByRole('button', { name: /Add Laundry Record/ }));

        fireEvent.change(screen.getByDisplayValue('Select guest'), {
            target: { value: 'g1' },
        });
        fireEvent.change(screen.getByDisplayValue('On-site'), {
            target: { value: 'offsite' },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Add Completed' }));

        await waitFor(() => {
            expect(mockAddLaundryRecord).toHaveBeenCalledWith('g1', 'offsite', undefined, '', '2024-01-14', 'returned');
        });
    });

    describe('Date Picker Visibility', () => {
        it('should render date picker for admin users', () => {
            render(<LaundrySection />);
            expect(screen.getByTestId('service-date-picker')).toBeInTheDocument();
        });
    });

    describe('Today View (Default)', () => {
        it('should show today\'s date by default', () => {
            render(<LaundrySection />);
            expect(screen.getByTestId('selected-date')).toHaveTextContent('2024-01-15');
        });

        it('should show End Service Panel for today', () => {
            render(<LaundrySection />);
            expect(screen.getByTestId('end-service-panel')).toBeInTheDocument();
        });

        it('should not show historical data warning for today', () => {
            render(<LaundrySection />);
            expect(screen.queryByText(/Viewing Historical Data/)).not.toBeInTheDocument();
        });

        it('should show Manage Slots button for today', () => {
            render(<LaundrySection />);
            expect(screen.getByText('Manage Slots')).toBeInTheDocument();
        });

        it('lets staff choose the board layout today', () => {
            render(<LaundrySection />);
            expect(screen.getByTitle('Kanban View')).toBeInTheDocument();
        });
    });

    describe('Historical View', () => {
        it('shows the laundry note for the selected historical date', async () => {
            render(<LaundrySection />);

            fireEvent.click(screen.getByTestId('go-to-yesterday'));

            await waitFor(() => {
                expect(screen.getByTestId('service-day-note')).toHaveTextContent('laundry:2024-01-14');
            });
        });

        it('should show historical warning when viewing past date', async () => {
            render(<LaundrySection />);

            // Click to go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Should show historical warning
            await waitFor(() => {
                expect(screen.getByText(/Viewing Historical Data/)).toBeInTheDocument();
            });
        });

        it('should hide End Service Panel when viewing past date', async () => {
            render(<LaundrySection />);

            // Click to go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // End Service Panel should be hidden
            await waitFor(() => {
                expect(screen.queryByTestId('end-service-panel')).not.toBeInTheDocument();
            });
        });

        it('should hide Manage Slots button when viewing past date', async () => {
            render(<LaundrySection />);

            // Click to go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Manage Slots should be hidden
            await waitFor(() => {
                expect(screen.queryByText('Manage Slots')).not.toBeInTheDocument();
            });
        });

        it('should show historical status restriction message when viewing past date', async () => {
            render(<LaundrySection />);

            // Click to go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Should show read-only message
            await waitFor(() => {
                expect(screen.getByText(/Historical view - status updates disabled/)).toBeInTheDocument();
            });
        });

        it('should show records from selected historical date', async () => {
            render(<LaundrySection />);

            // Click to go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Selected date should be yesterday
            await waitFor(() => {
                expect(screen.getByTestId('selected-date')).toHaveTextContent('2024-01-14');
            });
        });

        it('should return to normal view when going back to today', async () => {
            render(<LaundrySection />);

            // Go to yesterday first
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });
            
            await waitFor(() => {
                expect(screen.getByText(/Viewing Historical Data/)).toBeInTheDocument();
            });

            // Go back to today
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-today'));
            });

            // Warning should be gone
            await waitFor(() => {
                expect(screen.queryByText(/Viewing Historical Data/)).not.toBeInTheDocument();
            });
            // End Service Panel should be back
            expect(screen.getByTestId('end-service-panel')).toBeInTheDocument();
            // Manage Slots should be back
            expect(screen.getByText('Manage Slots')).toBeInTheDocument();
        });

        it('allows canceling past waiting/pending laundry bookings but blocks processed ones', async () => {
            render(<LaundrySection />);

            // Go to yesterday (historical view)
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Find John Doe's card (status: waiting)
            const johnCard = screen.getByText('John Doe').closest('div[class*="bg-white"]');
            expect(johnCard).toBeInTheDocument();

            // Expand John Doe's card details
            const johnExpandBtn = within(johnCard!).getByLabelText(/Expand laundry details/);
            fireEvent.click(johnExpandBtn);

            // Cancel Booking button should be visible
            const cancelBtn = within(johnCard!).getByRole('button', { name: 'Cancel Booking' });
            expect(cancelBtn).toBeInTheDocument();

            // Mock window.confirm to return true
            const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

            // Click Cancel Booking
            await act(async () => {
                fireEvent.click(cancelBtn);
            });

            // Verify deleteLaundryRecord was called
            expect(mockDeleteLaundryRecord).toHaveBeenCalledWith('6');
            confirmSpy.mockRestore();

            // Find Alice Brown's card (status: done)
            const aliceCard = screen.getByText('Alice Brown').closest('div[class*="bg-white"]');
            expect(aliceCard).toBeInTheDocument();

            // Expand Alice Brown's card details
            const aliceExpandBtn = within(aliceCard!).getByLabelText(/Expand laundry details/);
            fireEvent.click(aliceExpandBtn);

            // Cancel Booking button should NOT be visible
            expect(within(aliceCard!).queryByRole('button', { name: 'Cancel Booking' })).not.toBeInTheDocument();
        });
    });

    describe('Record Filtering', () => {
        it('should show all records from historical date including completed', async () => {
            render(<LaundrySection />);

            // Go to yesterday
            await act(async () => {
                fireEvent.click(screen.getByTestId('go-to-yesterday'));
            });

            // Should be viewing yesterday's records
            await waitFor(() => {
                expect(screen.getByTestId('selected-date')).toHaveTextContent('2024-01-14');
            });
        });
    });
});
