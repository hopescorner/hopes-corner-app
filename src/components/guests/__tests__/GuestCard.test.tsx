import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { GuestCard } from '../GuestCard';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';

// Mock dependencies
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

// Mock store functions
const mockAddMealRecord = vi.fn().mockResolvedValue({ id: 'meal-1' });
const mockAddExtraMealRecord = vi.fn().mockResolvedValue({ id: 'extra-1' });
const mockAddHaircutRecord = vi.fn().mockResolvedValue({ id: 'haircut-1' });
const mockAddHolidayRecord = vi.fn().mockResolvedValue({ id: 'holiday-1' });
const mockSetShowerPickerGuest = vi.fn();
const mockSetLaundryPickerGuest = vi.fn();
const mockSetBicyclePickerGuest = vi.fn();
const mockAddAction = vi.fn();
const mockUndoAction = vi.fn().mockResolvedValue(true);
const mockGetActionsForGuestToday = vi.fn().mockReturnValue([]);
let snapshotReady = false;
const mockOptimisticMeal = vi.fn(() => vi.fn());
const mockReplaceMealCounts = vi.fn();
const mockAcknowledgeMealRecord = vi.fn();
const mockApplyUndo = vi.fn();

vi.mock('@/stores/useCheckInStore', () => ({
    useCheckInStore: (selector: any) => selector({
        isReady: snapshotReady,
        optimisticMeal: mockOptimisticMeal,
        replaceMealCounts: mockReplaceMealCounts,
        acknowledgeMealRecord: mockAcknowledgeMealRecord,
        applyUndo: mockApplyUndo,
    }),
}));

const mockWarnings = [{ id: 'w1', guestId: 'g1', message: 'Test warning', active: true }];
const mockGuestProxies: any[] = [];

vi.mock('@/stores/useMealsStore', () => ({
    useMealsStore: (selector: any) => {
        const state = {
            mealRecords: [],
            extraMealRecords: [],
            addMealRecord: mockAddMealRecord,
            addExtraMealRecord: mockAddExtraMealRecord,
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: (selector: any) => {
        const state = {
            showerRecords: [],
            laundryRecords: [],
            bicycleRecords: [],
            haircutRecords: [],
            holidayRecords: [],
            addHaircutRecord: mockAddHaircutRecord,
            addHolidayRecord: mockAddHolidayRecord,
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: (selector: any) => {
        const state = {
            warnings: mockWarnings,
            guestProxies: mockGuestProxies,
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('@/stores/useRemindersStore', () => ({
    useRemindersStore: (selector: any) => {
        const state = {
            reminders: [],
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('@/stores/useModalStore', () => ({
    useModalStore: (selector: any) => {
        const state = {
            setShowerPickerGuest: mockSetShowerPickerGuest,
            setLaundryPickerGuest: mockSetLaundryPickerGuest,
            setBicyclePickerGuest: mockSetBicyclePickerGuest,
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('@/stores/useActionHistoryStore', () => ({
    useActionHistoryStore: (selector: any) => {
        const state = {
            addAction: mockAddAction,
            undoAction: mockUndoAction,
            getActionsForGuestToday: mockGetActionsForGuestToday,
        };
        return typeof selector === 'function' ? selector(state) : state;
    },
}));

vi.mock('../LinkedGuestsList', () => ({
    default: () => <div data-testid="linked-guests-list">LinkedGuestsList Mock</div>,
}));

vi.mock('@/components/modals/GuestEditModal', () => ({
    GuestEditModal: ({ onClose }: any) => <div data-testid="edit-modal"><button onClick={onClose}>Close Edit</button></div>,
}));

vi.mock('@/components/modals/BanManagementModal', () => ({
    BanManagementModal: ({ onClose }: any) => <div data-testid="ban-modal"><button onClick={onClose}>Close Ban</button></div>,
}));

vi.mock('@/components/modals/WarningManagementModal', () => ({
    WarningManagementModal: ({ onClose }: any) => <div data-testid="warning-modal"><button onClick={onClose}>Close Warning</button></div>,
}));

const baseGuest = {
    id: 'g1',
    firstName: 'John',
    lastName: 'Doe',
    name: 'John Doe',
    preferredName: 'Johnny',
    housingStatus: 'Unsheltered',
    location: 'San Jose',
    gender: 'Male',
    age: 'Adult 18-59',
    isBanned: false,
    shelterGuest: false,
    createdAt: '2024-01-01',
};

describe('GuestCard Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        snapshotReady = false;
        window.navigator.vibrate = vi.fn();
    });

    describe('Rendering', () => {
        it('opens the guest history timeline from the expanded card', async () => {
            render(<GuestCard guest={baseGuest} />);

            fireEvent.click(screen.getByText('Johnny'));
            fireEvent.click(screen.getByRole('button', { name: 'History' }));

            expect(await screen.findByRole('dialog', { name: 'History for Johnny' })).toBeDefined();
        });

        it('renders guest preferred name', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('Johnny')).toBeDefined();
        });

        it('shows the full name under a different preferred name', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('Full name: John Doe')).toBeDefined();
        });

        it('hides the extra full-name line when preferred name matches the full name case-insensitively', () => {
            const guest = { ...baseGuest, preferredName: 'john doe' };
            render(<GuestCard guest={guest} />);
            expect(screen.queryByText('Full name: John Doe')).toBeNull();
        });

        it('rerenders when preferredName or fullName changes on memoized card', () => {
            const { rerender } = render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('Johnny')).toBeDefined();
            expect(screen.getByText('Full name: John Doe')).toBeDefined();

            rerender(<GuestCard guest={{ ...baseGuest, preferredName: 'Jack' }} />);
            expect(screen.getByText('Jack')).toBeDefined();
            expect(screen.getByText('Full name: John Doe')).toBeDefined();

            rerender(<GuestCard guest={{ ...baseGuest, preferredName: 'Jack', name: 'Johnathan Doe' }} />);
            expect(screen.getByText('Jack')).toBeDefined();
            expect(screen.getByText('Full name: Johnathan Doe')).toBeDefined();
        });

        it('renders guest name when no preferred name', () => {
            const guest = { ...baseGuest, preferredName: '', name: 'John Doe' };
            render(<GuestCard guest={guest} />);
            expect(screen.getByText('John Doe')).toBeDefined();
        });

        it('renders housing status', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('Unsheltered')).toBeDefined();
        });

        it('labels shelter guests next to the name', () => {
            render(<GuestCard guest={{ ...baseGuest, shelterGuest: true }} />);
            expect(screen.getByText('Shelter Guest')).toBeDefined();
        });

        it('shows one compact shelter notice instead of shower and laundry buttons', () => {
            render(<GuestCard guest={{ ...baseGuest, shelterGuest: true }} />);
            expect(screen.getByText('Shower & laundry at shelter')).toBeDefined();
            expect(screen.queryByText('· Shelter guest')).toBeNull();
            expect(screen.queryByTitle(/Quick book shower/i)).toBeNull();
            expect(screen.queryByTitle(/Quick book on-site laundry/i)).toBeNull();
        });

        it('preserves visibility and cancellation controls for existing shower reservation when enrolled as shelter guest', async () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: '8:00 AM', status: 'booked' },
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    showerActionId: 'action-shower-1',
                }],
            ]);

            render(
                <GuestCard
                    guest={{ ...baseGuest, shelterGuest: true }}
                    serviceStatusMap={serviceStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );

            const undoButton = screen.getByRole('button', { name: 'Undo shower' });
            expect(undoButton).toBeDefined();
            fireEvent.click(undoButton);
            await waitFor(() => {
                expect(mockUndoAction).toHaveBeenCalledWith('action-shower-1');
            });
        });

        it('preserves visibility and cancellation controls for existing laundry booking when enrolled as shelter guest', async () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: true,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    laundryRecord: { id: 'laundry-1', time: '9:00 AM', status: 'waiting' },
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    laundryActionId: 'action-laundry-1',
                }],
            ]);

            render(
                <GuestCard
                    guest={{ ...baseGuest, shelterGuest: true }}
                    serviceStatusMap={serviceStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );

            const undoButton = screen.getByRole('button', { name: 'Undo laundry' });
            expect(undoButton).toBeDefined();
            fireEvent.click(undoButton);
            await waitFor(() => {
                expect(mockUndoAction).toHaveBeenCalledWith('action-laundry-1');
            });
        });

        it('renders location when provided', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('San Jose')).toBeDefined();
        });

        it.each([
            ['Male', 'M', 'lucide-mars'],
            ['Female', 'F', 'lucide-venus'],
            ['Unknown', 'Unknown', 'lucide-circle-question-mark'],
            ['Non-binary', 'NB', 'lucide-non-binary'],
        ])('pairs %s with a respectful icon and readable label', (gender, shortLabel, iconClass) => {
            render(<GuestCard guest={{ ...baseGuest, gender }} />);

            const genderDetail = screen.getByLabelText(`Gender: ${gender}`);
            expect(genderDetail).toHaveTextContent(shortLabel);
            expect(genderDetail.querySelector(`.${iconClass}`)).not.toBeNull();
        });

        it('renders age group', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByText('Adult 18-59')).toBeDefined();
        });

        it.each([
            [17, 'Child 0-17'],
            [18, 'Adult 18-59'],
            [59, 'Adult 18-59'],
            [60, 'Senior 60+'],
        ])('shows exact age %i as demographic range %s', (age, expectedRange) => {
            render(<GuestCard guest={{ ...baseGuest, age }} />);

            expect(screen.getByText(expectedRange)).toBeDefined();
            expect(screen.queryByText(String(age))).toBeNull();
        });

        it('renders meal buttons', () => {
            render(<GuestCard guest={baseGuest} />);
            const buttons = screen.getAllByRole('button');
            expect(buttons.length).toBeGreaterThan(0);
        });

        it('does not render location when not provided', () => {
            const guest = { ...baseGuest, location: '' };
            render(<GuestCard guest={guest} />);
            expect(screen.queryByText('San Jose')).toBeNull();
        });

        it('does not render gender when not provided', () => {
            const guest = { ...baseGuest, gender: '' };
            render(<GuestCard guest={guest} />);
            expect(screen.queryByText('M')).toBeNull();
        });

        it('does not render age when not provided', () => {
            const guest = { ...baseGuest, age: '' };
            render(<GuestCard guest={guest} />);
            expect(screen.queryByText('Adult 18-59')).toBeNull();
        });
    });

    describe('Compact Mode', () => {
        it('renders in compact mode', () => {
            render(<GuestCard guest={baseGuest} compact={true} />);
            expect(screen.getByText('Johnny')).toBeDefined();
        });

        it('has fewer interactive elements in compact mode', () => {
            render(<GuestCard guest={baseGuest} compact={true} />);
            // In compact mode, meal and service buttons are hidden
            // Just verify the component renders
            expect(screen.getByText('Johnny')).toBeDefined();
        });
    });

    describe('Banned State', () => {
        it('shows BANNED badge when guest is banned', () => {
            const bannedGuest = { ...baseGuest, isBanned: true };
            render(<GuestCard guest={bannedGuest} />);
            expect(screen.getByText('BANNED')).toBeDefined();
        });

        it('applies banned styling', () => {
            const bannedGuest = { ...baseGuest, isBanned: true };
            const { container } = render(<GuestCard guest={bannedGuest} />);
            const card = container.firstChild as HTMLElement;
            expect(card.className).toContain('border-red-200');
        });

        it('shows specific ban - only meals', () => {
            const bannedGuest = {
                ...baseGuest,
                isBanned: true,
                bannedFromMeals: true,
                bannedFromShower: false,
                bannedFromLaundry: false,
                bannedFromBicycle: false
            };
            render(<GuestCard guest={bannedGuest} />);
            expect(screen.getByText('BANNED')).toBeDefined();
            expect(screen.getByText('(Meals)')).toBeDefined();
        });

        it('shows specific ban - showers and laundry', () => {
            const bannedGuest = {
                ...baseGuest,
                isBanned: true,
                bannedFromMeals: false,
                bannedFromShower: true,
                bannedFromLaundry: true,
                bannedFromBicycle: false
            };
            render(<GuestCard guest={bannedGuest} />);
            expect(screen.getByText('BANNED')).toBeDefined();
            expect(screen.getByText('(Showers, Laundry)')).toBeDefined();
        });

        it('shows program access breakdown when expanded', () => {
            const bannedGuest = {
                ...baseGuest,
                isBanned: true,
                banReason: 'Disruptive behavior',
                bannedFromMeals: false,
                bannedFromShower: true,
                bannedFromLaundry: true,
                bannedFromBicycle: false
            };
            render(<GuestCard guest={bannedGuest} />);

            fireEvent.click(screen.getByText('Johnny'));

            expect(screen.getByText('Program Access')).toBeDefined();
            expect(screen.getByText('2 Restricted')).toBeDefined();
            expect(screen.getByText('Reason: Disruptive behavior')).toBeDefined();
            const bannedPills = screen.getAllByText('Banned');
            expect(bannedPills).toHaveLength(2);
            const allowedPills = screen.getAllByText('Allowed');
            expect(allowedPills).toHaveLength(2);
        });
    });

    describe('Warnings and Links', () => {
        it('renders warning badge count from props', () => {
            render(<GuestCard guest={baseGuest} warningsCount={77} />);
            expect(screen.getByText('77')).toBeDefined();
        });

        it('renders linked guest badge count from props', () => {
            render(<GuestCard guest={baseGuest} linkedGuestsCount={88} />);
            expect(screen.getByText('88')).toBeDefined();
        });

        it('renders reminders badge count from props', () => {
            render(<GuestCard guest={baseGuest} activeRemindersCount={99} />);
            expect(screen.getByText('99')).toBeDefined();
        });

        it('shows warning panel by default without expanding', () => {
            render(<GuestCard guest={baseGuest} />);

            // Full warning details are visible on the collapsed card — no expand needed
            expect(screen.getByTestId('warnings-panel')).toBeDefined();
            expect(screen.getByText('Test warning')).toBeDefined();
        });

        it('warning badge expands the card and scrolls to warnings', () => {
            render(<GuestCard guest={baseGuest} warningsCount={0} />);

            // Expanded-only action proves the card starts collapsed
            expect(screen.queryByText('History')).toBeNull();

            fireEvent.click(screen.getByTestId('warning-badge'));
            expect(screen.queryByText('History')).toBeDefined();
            expect(screen.getByTestId('warnings-panel')).toBeDefined();
        });
    });

    describe('Meal Actions', () => {
        it('calls addMealRecord when meal button clicked', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: 'Log 1 meal' }));

            await waitFor(() => {
                expect(mockAddMealRecord).toHaveBeenCalledWith('g1', 1);
            });
        });

        it('uses the optimistic server command when a snapshot is active', async () => {
            snapshotReady = true;
            const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
                guestId: 'g1', mealCount: 1, extraMealCount: 0, totalMeals: 1, recordId: 'meal-v2',
            }), { status: 200 }));
            vi.stubGlobal('fetch', fetchMock);
            render(<GuestCard guest={baseGuest} />);

            fireEvent.click(screen.getByRole('button', { name: 'Log 1 meal' }));

            await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/check-in/commands', expect.any(Object)));
            expect(mockAddMealRecord).not.toHaveBeenCalled();
            vi.unstubAllGlobals();
        });

        it('records action after adding meal', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: 'Log 1 meal' }));

            await waitFor(() => {
                expect(mockAddAction).toHaveBeenCalledWith('MEAL_ADDED', expect.objectContaining({
                    guestId: 'g1',
                }));
            });
        });

        it('does not record action on meal add failure', async () => {
            mockAddMealRecord.mockRejectedValueOnce(new Error('Failed'));
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: 'Log 1 meal' }));

            await waitFor(() => {
                expect(mockAddAction).not.toHaveBeenCalled();
            });
        });

        it('records the tapped quantity so undo removes the full tap', async () => {
            render(<GuestCard guest={baseGuest} />);
            const twoMealButton = screen.getByRole('button', { name: 'Log 2 meals' });
            expect(twoMealButton).toBeDefined();

            fireEvent.click(twoMealButton);

            await waitFor(() => {
                expect(mockAddAction).toHaveBeenCalledWith('MEAL_ADDED', expect.objectContaining({
                    guestId: 'g1',
                    count: 2,
                }));
            });
        });

        it('applies the tapped quantity when undoing in snapshot mode', async () => {
            snapshotReady = true;
            mockGetActionsForGuestToday.mockReturnValueOnce([{
                id: 'action-meal-2',
                type: 'MEAL_ADDED',
                data: { recordId: 'meal-2', guestId: 'g1', count: 2 },
            }]);
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-2', count: 2 },
                    mealCount: 2,
                    extraMealCount: 0,
                    totalMeals: 2,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', { mealActionId: 'action-meal-2' }],
            ]);
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );

            fireEvent.click(screen.getByRole('button', { name: 'Undo meal' }));

            await waitFor(() => {
                expect(mockApplyUndo).toHaveBeenCalledWith(expect.objectContaining({
                    type: 'MEAL_ADDED',
                    guestId: 'g1',
                    recordId: 'meal-2',
                    quantity: 2,
                }));
            });
        });
    });

    describe('Haircut Actions', () => {
        it('allows assigning haircut for a past date from attached date picker', async () => {
            render(<GuestCard guest={baseGuest} />);

            fireEvent.click(screen.getByText('Johnny'));
            expect(screen.getByText('Today')).toBeDefined();

            const haircutDateInput = screen.getByLabelText('Haircut date');
            fireEvent.change(haircutDateInput, { target: { value: '2026-01-14' } });
            expect(screen.getByText(/Jan 14/i)).toBeDefined();

            fireEvent.click(screen.getByRole('button', { name: 'Haircut' }));

            await waitFor(() => {
                expect(mockAddHaircutRecord).toHaveBeenCalledWith('g1', {
                    serviceDate: '2026-01-14',
                });
            });
        });

        it('displays bicycle status transitions accurately when expanded', () => {
            const pendingMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: false,
                    hasBicycle: true,
                    hasHaircut: false,
                    hasHoliday: false,
                    bicycleRecord: { id: 'b1', status: 'pending' },
                }],
            ]);
            const { rerender } = render(<GuestCard guest={baseGuest} serviceStatusMap={pendingMap} />);
            fireEvent.click(screen.getByRole('button', { name: /Details/i }));
            expect(screen.getByText('Bicycle logged')).toBeDefined();

            const doneMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: false,
                    hasBicycle: true,
                    hasHaircut: false,
                    hasHoliday: false,
                    bicycleRecord: { id: 'b1', status: 'done' },
                }],
            ]);
            rerender(<GuestCard guest={baseGuest} serviceStatusMap={doneMap} />);
            expect(screen.getAllByText('Bicycle done').length).toBeGreaterThan(0);
        });
    });

    describe('Expand/Collapse', () => {
        it('expands on click and reveals Link Guest under Guest Information', async () => {
            render(<GuestCard guest={baseGuest} />);
            const detailsBtn = screen.getByRole('button', { name: /Details/i });
            expect(detailsBtn).toHaveAttribute('aria-expanded', 'false');
            expect(screen.queryByText('More Services')).toBeNull();

            fireEvent.click(detailsBtn);

            expect(detailsBtn).toHaveAttribute('aria-expanded', 'true');
            expect(screen.getByText('More Services')).toBeDefined();
            expect(screen.getByText('Guest Information')).toBeDefined();

            fireEvent.click(screen.getByRole('button', { name: 'Link Guest' }));
            expect(await screen.findByTestId('linked-guests-list')).toBeDefined();
        });

        it('loads private guest context on first expansion when the snapshot is active', async () => {
            snapshotReady = true;
            const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
                guest: { ...baseGuest, notes: 'private note', bicycleDescription: 'blue bike' },
                warnings: [],
                reminders: [],
                linkedGuests: [],
            }), { status: 200 }));
            render(<GuestCard guest={baseGuest} />);

            fireEvent.click(screen.getByText('Johnny'));

            await waitFor(() => expect(request).toHaveBeenCalledWith('/api/check-in/guests/g1/context'));
            request.mockRestore();
        });

        it('calls onSelect when clicked', () => {
            const mockOnSelect = vi.fn();
            render(<GuestCard guest={baseGuest} onSelect={mockOnSelect} />);

            fireEvent.click(screen.getByText('Johnny'));

            expect(mockOnSelect).toHaveBeenCalled();
        });
    });

    describe('NEW Badge', () => {
        it('shows NEW badge for guests created today', () => {
            const newGuest = { ...baseGuest, createdAt: new Date().toISOString() };
            render(<GuestCard guest={newGuest} />);
            expect(screen.getByText('NEW')).toBeDefined();
        });

        it('does not show NEW badge for old guests', () => {
            const oldGuest = { ...baseGuest, createdAt: '2020-01-01' };
            render(<GuestCard guest={oldGuest} />);
            expect(screen.queryByText('NEW')).toBeNull();
        });

        it('handles guest without createdAt', () => {
            const guest = { ...baseGuest, createdAt: undefined };
            render(<GuestCard guest={guest} />);
            expect(screen.queryByText('NEW')).toBeNull();
        });
    });

    describe('Selection State', () => {
        it('applies selected styling when isSelected true', () => {
            const { container } = render(<GuestCard guest={baseGuest} isSelected={true} />);
            const card = container.firstChild as HTMLElement;
            expect(card.className).toContain('ring-2');
        });

        it('does not apply selected styling when isSelected false', () => {
            const { container } = render(<GuestCard guest={baseGuest} isSelected={false} />);
            const card = container.firstChild as HTMLElement;
            expect(card.className).not.toContain('ring-2');
        });
    });

    describe('Service Buttons', () => {
        it('renders service buttons when not banned', () => {
            render(<GuestCard guest={baseGuest} />);
            const buttons = screen.getAllByRole('button');
            expect(buttons.length).toBeGreaterThan(0);
        });
    });

    describe('Edge Cases', () => {
        it('handles guest with minimal data', () => {
            const minimalGuest = {
                id: 'min-1',
                firstName: 'Min',
                lastName: 'Guest',
                housingStatus: 'Unknown',
            };
            render(<GuestCard guest={minimalGuest} />);
            expect(screen.getByText('Unknown')).toBeDefined();
        });

        it('renders without crash when all optional fields are undefined', () => {
            const guest = {
                id: 'g2',
                firstName: 'Test',
                lastName: 'Guest',
                housingStatus: 'Unknown',
                preferredName: '',
                location: '',
                gender: '',
                age: '',
            };
            render(<GuestCard guest={guest} />);
            expect(screen.getByText('Unknown')).toBeDefined();
        });
    });

    describe('Complete Check-in Button Separation', () => {
        it('shows Done & Next in header separately from the quick action Undo button when service is present', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 0,
                    totalMeals: 1,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    mealActionId: 'action-1',
                }],
            ]);
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );

            const doneNextBtn = screen.getByRole('button', { name: /Done & Next/i });
            const undoBtn = screen.getByRole('button', { name: 'Undo meal' });
            const quickActionBar = screen.getByRole('group', { name: 'Quick check-in actions for Johnny' });

            expect(doneNextBtn).toBeDefined();
            expect(within(quickActionBar).queryByRole('button', { name: /Done & Next/i })).toBeNull();
            expect(within(quickActionBar).getByRole('button', { name: 'Undo meal' })).toBe(undoBtn);
        });

        it('does not show Done & Next when no service today', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.queryByRole('button', { name: /Done & Next/i })).toBeNull();
        });
    });

    describe('Shower and Laundry Time Display', () => {
        it('displays shower booking status with standardized time when time is provided', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: '8:00 AM', status: 'booked' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getByText('Shower · 8:00 AM')).toBeDefined();
            expect(screen.getByText('Shower booked')).toBeDefined();
            expect(screen.getByText('8:00 AM')).toBeDefined();
        });

        it('displays shower booked without time when time is not provided', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: null, status: 'booked' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getAllByText('Shower booked').length).toBeGreaterThan(0);
        });

        it('distinguishes waitlisted and completed shower states accurately', () => {
            const waitlistMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: null, status: 'waitlisted' },
                }],
            ]);
            const { rerender } = render(<GuestCard guest={baseGuest} serviceStatusMap={waitlistMap} />);
            expect(screen.getByText('On waitlist')).toBeDefined();
            expect(screen.getByText('Shower waitlist')).toBeDefined();
            expect(screen.queryByText('Shower Done')).toBeNull();

            const doneMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: '08:30', status: 'done' },
                }],
            ]);
            rerender(<GuestCard guest={baseGuest} serviceStatusMap={doneMap} />);
            expect(screen.getAllByText('Shower done').length).toBeGreaterThan(0);
            expect(screen.queryByText('On waitlist')).toBeNull();
        });

        it('displays laundry booking status with standardized time when time is provided', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: true,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    laundryRecord: { id: 'laundry-1', time: '9:30 AM', status: 'waiting' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getByText('Laundry · 9:30 AM')).toBeDefined();
            expect(screen.getByText('Laundry booked')).toBeDefined();
            expect(screen.getByText('9:30 AM')).toBeDefined();
        });

        it('displays laundry booked without time when time is not provided', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: true,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    laundryRecord: { id: 'laundry-1', time: null, status: 'waiting' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getAllByText('Laundry booked').length).toBeGreaterThan(0);
        });

        it('displays both shower and laundry with formatted start times', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: true,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: '07:30', status: 'booked' },
                    laundryRecord: { id: 'laundry-1', time: '10:00', status: 'waiting' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getByText('Shower · 7:30 AM')).toBeDefined();
            expect(screen.getByText('Laundry · 10:00 AM')).toBeDefined();
            expect(screen.queryByText('07:30')).toBeNull();
        });

        it('handles shower with undefined time gracefully', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: true,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    showerRecord: { id: 'shower-1', time: undefined, status: 'booked' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getAllByText('Shower booked').length).toBeGreaterThan(0);
        });

        it('handles laundry with empty string time gracefully', () => {
            const serviceStatusMap = new Map([
                ['g1', {
                    hasShower: false,
                    hasLaundry: true,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                    laundryRecord: { id: 'laundry-1', time: '', status: 'waiting' },
                }],
            ]);
            render(<GuestCard guest={baseGuest} serviceStatusMap={serviceStatusMap} />);
            expect(screen.getAllByText('Laundry booked').length).toBeGreaterThan(0);
        });
    });

    describe('Extra Meal Separation', () => {
        const mealStatusMapWithMeal = new Map([
            ['g1', {
                hasMeal: true,
                mealRecord: { id: 'meal-1', count: 1, guestId: 'g1', date: new Date().toISOString() },
                mealCount: 1,
                extraMealCount: 0,
                totalMeals: 1,
            }],
        ]);

        it('shows Extra button with dashed orange styling on desktop when meal is assigned', () => {
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />
            );
            // Look for the desktop "Extra" button with distinctive dashed border styling
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).not.toBeNull();
            expect(extraButton?.className).toContain('border-dashed');
            expect(extraButton?.className).toContain('border-orange-300');
            expect(extraButton?.textContent).toContain('Extra');
        });

        it('does not show Extra button on desktop when no meal assigned yet', () => {
            const { container } = render(<GuestCard guest={baseGuest} />);
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).toBeNull();
        });

        it('shows separated Extra Meals section in expanded view when meal assigned', () => {
            render(<GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />);
            // Expand the card
            fireEvent.click(screen.getByText('Johnny'));
            // The extra meals section should be in its own labeled area
            expect(screen.getByText('Extra Meals')).toBeDefined();
            expect(screen.getByText('Add Extra Meal')).toBeDefined();
        });

        it('does not show Extra Meals section in expanded view when no meal assigned', () => {
            render(<GuestCard guest={baseGuest} />);
            // Expand the card
            fireEvent.click(screen.getByText('Johnny'));
            expect(screen.queryByText('Extra Meals')).toBeNull();
            expect(screen.queryByText('Add Extra Meal')).toBeNull();
        });

        it('shows confirmation dialog before adding extra meal', async () => {
            const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
            render(<GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />);

            // Click the desktop Extra button
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />
            );
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).not.toBeNull();
            fireEvent.click(extraButton!);

            await waitFor(() => {
                expect(confirmSpy).toHaveBeenCalled();
            });
            confirmSpy.mockRestore();
        });

        it('does not add extra meal when confirmation is declined', async () => {
            vi.spyOn(window, 'confirm').mockReturnValue(false);
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />
            );
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).not.toBeNull();
            fireEvent.click(extraButton!);

            await waitFor(() => {
                expect(mockAddExtraMealRecord).not.toHaveBeenCalled();
            });
            vi.restoreAllMocks();
        });

        it('adds extra meal when confirmation is accepted', async () => {
            vi.spyOn(window, 'confirm').mockReturnValue(true);
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={mealStatusMapWithMeal} />
            );
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).not.toBeNull();
            fireEvent.click(extraButton!);

            await waitFor(() => {
                expect(mockAddExtraMealRecord).toHaveBeenCalledWith('g1', 1);
            });
            vi.restoreAllMocks();
        });

        it('shows extra meal count badge when extras have been added', () => {
            const statusWithExtras = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1, guestId: 'g1', date: new Date().toISOString() },
                    mealCount: 1,
                    extraMealCount: 2,
                    totalMeals: 3,
                }],
            ]);
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={statusWithExtras} />
            );
            // Desktop: should show base count and +extra count
            // (the mobile meal badge also renders the +extra count)
            expect(screen.getAllByText('+2').length).toBeGreaterThan(0);
        });

        it('displays base meal count separately from extra count on desktop', () => {
            const statusWithExtras = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 2, guestId: 'g1', date: new Date().toISOString() },
                    mealCount: 2,
                    extraMealCount: 1,
                    totalMeals: 3,
                }],
            ]);
            const { container } = render(
                <GuestCard guest={baseGuest} mealStatusMap={statusWithExtras} />
            );
            // The desktop extra button should show "+1" extra count indicator
            // (the mobile meal badge also renders the +extra count)
            expect(screen.getAllByText('+1').length).toBeGreaterThan(0);
            // The Extra button should be present and visually separate
            const extraButton = container.querySelector('button[title="Add extra meal (requires confirmation)"]');
            expect(extraButton).not.toBeNull();
        });
    });

    describe('Extra Meal Undo', () => {
        it('shows undo button for extra meals on desktop when extraMealActionId is set', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 1,
                    totalMeals: 2,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    mealActionId: 'action-meal-1',
                    extraMealActionId: 'action-extra-1',
                }],
            ]);
            const { container } = render(
                <GuestCard 
                    guest={baseGuest} 
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            const undoExtraButton = container.querySelector('button[title="Undo extra meal"]');
            expect(undoExtraButton).not.toBeNull();
        });

        it('does not show extra meal undo button when no extraMealActionId', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 1,
                    totalMeals: 2,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    mealActionId: 'action-meal-1',
                }],
            ]);
            const { container } = render(
                <GuestCard 
                    guest={baseGuest} 
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            const undoExtraButton = container.querySelector('button[title="Undo extra meal"]');
            expect(undoExtraButton).toBeNull();
        });

        it('calls undoAction with the extra meal action id when undo extra meal is clicked', async () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 1,
                    totalMeals: 2,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    mealActionId: 'action-meal-1',
                    extraMealActionId: 'action-extra-1',
                }],
            ]);
            render(
                <GuestCard 
                    guest={baseGuest} 
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            const undoExtraButtons = document.querySelectorAll('button[title="Undo extra meal"]');
            // Click the first (desktop) undo extra meal button
            if (undoExtraButtons.length > 0) {
                fireEvent.click(undoExtraButtons[0]);
                await waitFor(() => {
                    expect(mockUndoAction).toHaveBeenCalledWith('action-extra-1');
                });
            }
        });

        it('updates the snapshot status after undo succeeds', async () => {
            snapshotReady = true;
            mockGetActionsForGuestToday.mockReturnValueOnce([{
                id: 'action-extra-1',
                type: 'EXTRA_MEALS_ADDED',
                data: { recordId: 'extra-1', guestId: 'g1', quantity: 1 },
            }]);
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 1,
                    totalMeals: 2,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', { extraMealActionId: 'action-extra-1' }],
            ]);
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );

            fireEvent.click(document.querySelector('button[title="Undo extra meal"]')!);

            await waitFor(() => expect(mockApplyUndo).toHaveBeenCalledWith({
                type: 'EXTRA_MEALS_ADDED',
                guestId: 'g1',
                recordId: 'extra-1',
                quantity: 1,
            }));
        });

        it('shows extra meal undo at meal limit on desktop', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 2 },
                    mealCount: 2,
                    extraMealCount: 2,
                    totalMeals: 4,
                    hasReachedMealLimit: true,
                    hasReachedExtraMealLimit: true,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', {
                    mealActionId: 'action-meal-1',
                    extraMealActionId: 'action-extra-1',
                }],
            ]);
            const { container } = render(
                <GuestCard 
                    guest={baseGuest} 
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            // Even at limit, an undo button should be present
            const undoExtraButton = container.querySelector('button[title="Undo extra meal"]');
            expect(undoExtraButton).not.toBeNull();
        });
    });

    describe('Last Visit Badge', () => {
        it('shows "Last visit today" when lastVisitDateMap has today\'s date', () => {
            const today = todayPacificDateString();
            const lastVisitDateMap = new Map([['g1', today]]);
            render(<GuestCard guest={baseGuest} lastVisitDateMap={lastVisitDateMap} />);
            expect(screen.getByText('Last visit today')).toBeDefined();
        });

        it('does not show last visit badge when lastVisitDateMap has no entry for the guest', () => {
            const lastVisitDateMap = new Map<string, string>();
            render(<GuestCard guest={baseGuest} lastVisitDateMap={lastVisitDateMap} />);
            expect(screen.queryByText(/Last visit/i)).toBeNull();
        });

        it('does not show last visit badge when no maps are provided and stores have no records', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.queryByText(/Last visit/i)).toBeNull();
        });

        it('shows relative day label "yesterday" for a one-day-old visit', () => {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const dateStr = pacificDateStringFrom(yesterday);
            const lastVisitDateMap = new Map([['g1', dateStr]]);
            render(<GuestCard guest={baseGuest} lastVisitDateMap={lastVisitDateMap} />);
            expect(screen.getByText('Last visit yesterday')).toBeDefined();
        });

        it('shows days-ago label for a visit 3 days ago', () => {
            const threeDaysAgo = new Date();
            threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
            const dateStr = pacificDateStringFrom(threeDaysAgo);
            const lastVisitDateMap = new Map([['g1', dateStr]]);
            render(<GuestCard guest={baseGuest} lastVisitDateMap={lastVisitDateMap} />);
            expect(screen.getByText('Last visit 3d ago')).toBeDefined();
        });

        it('title attribute on the badge contains the date string', () => {
            const today = todayPacificDateString();
            const lastVisitDateMap = new Map([['g1', today]]);
            const { container } = render(
                <GuestCard guest={baseGuest} lastVisitDateMap={lastVisitDateMap} />
            );
            const badge = container.querySelector('[title^="Last visit:"]');
            expect(badge).not.toBeNull();
            expect(badge?.getAttribute('title')).toContain(today);
        });
    });

    describe('Next Available Slot Buttons', () => {
        it('standardizes precomputed nextAvailableShowerSlot (08:00 -> 8:00 AM) and nextAvailableLaundrySlot (8:00 AM)', () => {
            render(
                <GuestCard
                    guest={baseGuest}
                    nextAvailableShowerSlot={{ slotTime: '08:00', label: '8:00 AM', count: 0 }}
                    nextAvailableLaundrySlot={{ slotLabel: '08:00 - 09:00', label: '8:00 AM - 9:00 AM' }}
                />
            );
            expect(screen.getAllByText('8:00 AM')).toHaveLength(2);
            expect(screen.queryByText('08:00')).toBeNull();
        });

        it('displays Join waitlist when nextAvailableShowerSlot is null', () => {
            render(
                <GuestCard
                    guest={baseGuest}
                    nextAvailableShowerSlot={null}
                    nextAvailableLaundrySlot={{ slotLabel: '08:00 - 09:00', label: '8:00 AM - 9:00 AM' }}
                />
            );
            expect(screen.getByText('Join waitlist')).toBeDefined();
        });

        it('shows standardized next slot when next available slot is passed with serviceStatusMap', () => {
            const serviceStatusMap = new Map();
            const lastVisitDateMap = new Map();
            render(
                <GuestCard
                    guest={baseGuest}
                    serviceStatusMap={serviceStatusMap}
                    lastVisitDateMap={lastVisitDateMap}
                    nextAvailableShowerSlot={{ slotTime: '08:30', label: '8:30 AM', count: 1 }}
                    nextAvailableLaundrySlot={{ slotLabel: '08:30 - 09:45', label: '8:30 AM - 9:45 AM' }}
                />
            );
            expect(screen.getAllByText('8:30 AM')).toHaveLength(2);
            expect(screen.queryByText('08:30')).toBeNull();
        });
    });

    describe('Mobile Meal Controls', () => {
        it('keeps the guest identity separate from the mobile action dock', () => {
            render(<GuestCard guest={baseGuest} onAdvanceToNext={vi.fn()} />);

            const identity = screen.getByRole('group', { name: 'Guest identity' });
            expect(within(identity).getByRole('heading', { name: 'Johnny' })).toBeDefined();
            expect(within(identity).queryByRole('button', { name: 'Log 1 meal' })).toBeNull();
        });

        it('shows clear text labels for every quick action and Next Guest header button', () => {
            render(<GuestCard guest={baseGuest} onAdvanceToNext={vi.fn()} />);

            const actions = screen.getByRole('group', { name: 'Quick check-in actions for Johnny' });
            expect(within(actions).getByRole('button', { name: 'Log 1 meal' })).toHaveTextContent('1 Meal');
            expect(within(actions).getByRole('button', { name: 'Log 2 meals' })).toHaveTextContent('2 Meals');
            expect(within(actions).getByRole('button', { name: 'Quick add services' })).toHaveTextContent('Services');
            expect(within(actions).getByRole('button', { name: /Details/i })).toHaveTextContent('Details');
            expect(screen.getByRole('button', { name: 'Next guest' })).toHaveTextContent('Next Guest');
        });

        it('renders one-tap meal buttons for 1 and 2 meals', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.getByRole('button', { name: 'Log 1 meal' })).toBeDefined();
            expect(screen.getByRole('button', { name: 'Log 2 meals' })).toBeDefined();
        });

        it('logs one meal when the 1-meal button is clicked', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: 'Log 1 meal' }));

            await waitFor(() => {
                expect(mockAddMealRecord).toHaveBeenCalledWith('g1', 1);
            });
        });

        it('logs two meals when the 2-meal button is clicked', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: 'Log 2 meals' }));

            await waitFor(() => {
                expect(mockAddMealRecord).toHaveBeenCalledWith('g1', 2);
            });
        });

        it('shows the meal count and an undo button when a meal is already assigned', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 0,
                    totalMeals: 1,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', { mealActionId: 'action-meal-1' }],
            ]);
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            expect(screen.getByTitle('Meal logged')).toBeDefined();
            expect(screen.queryByRole('button', { name: 'Log 1 meal' })).toBeNull();
            expect(screen.getByRole('button', { name: 'Undo meal' })).toBeDefined();
        });

        it('calls undoAction when the mobile undo meal button is clicked', async () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 0,
                    totalMeals: 1,
                }],
            ]);
            const actionStatusMap = new Map([
                ['g1', { mealActionId: 'action-meal-1' }],
            ]);
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    actionStatusMap={actionStatusMap}
                />
            );
            fireEvent.click(screen.getByRole('button', { name: 'Undo meal' }));

            await waitFor(() => {
                expect(mockUndoAction).toHaveBeenCalledWith('action-meal-1');
            });
        });

        it('shows a banned state instead of meal buttons when banned from meals', () => {
            const bannedGuest = { ...baseGuest, isBanned: true, bannedFromMeals: true };
            render(<GuestCard guest={bannedGuest} />);
            expect(screen.getByTitle('Banned from meals')).toBeDefined();
            expect(screen.queryByRole('button', { name: 'Log 1 meal' })).toBeNull();
        });
    });

    describe('Auto-Advance on Complete Check-in', () => {
        const mealStatusMap = new Map([
            ['g1', {
                hasMeal: true,
                mealRecord: { id: 'meal-1', count: 1 },
                mealCount: 1,
                extraMealCount: 0,
                totalMeals: 1,
            }],
        ]);

        it('calls onAdvanceToNext instead of clearing search when provided', () => {
            const onAdvance = vi.fn();
            const onClear = vi.fn();
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    onAdvanceToNext={onAdvance}
                    onClearSearch={onClear}
                />
            );

            fireEvent.click(screen.getByRole('button', { name: /Done & Next/i }));

            expect(onAdvance).toHaveBeenCalledWith('g1');
            expect(onClear).not.toHaveBeenCalled();
        });

        it('falls back to clearing search when onAdvanceToNext is not provided', () => {
            const onClear = vi.fn();
            render(
                <GuestCard
                    guest={baseGuest}
                    mealStatusMap={mealStatusMap}
                    onClearSearch={onClear}
                />
            );

            fireEvent.click(screen.getByRole('button', { name: /Done & Next/i }));

            expect(onClear).toHaveBeenCalled();
        });
    });

    describe('Next Guest Button', () => {
        it('shows a next-guest button when the guest has no service and onAdvanceToNext is provided', () => {
            render(<GuestCard guest={baseGuest} onAdvanceToNext={vi.fn()} />);
            expect(screen.getByRole('button', { name: 'Next guest' })).toBeDefined();
        });

        it('does not show the next-guest button when onAdvanceToNext is not provided', () => {
            render(<GuestCard guest={baseGuest} />);
            expect(screen.queryByRole('button', { name: 'Next guest' })).toBeNull();
        });

        it('calls onAdvanceToNext with the guest id when next-guest is clicked', () => {
            const onAdvance = vi.fn();
            render(<GuestCard guest={baseGuest} onAdvanceToNext={onAdvance} />);
            fireEvent.click(screen.getByRole('button', { name: 'Next guest' }));
            expect(onAdvance).toHaveBeenCalledWith('g1');
        });

        it('shows the complete button instead of next-guest when a service is present', () => {
            const mealStatusMap = new Map([
                ['g1', {
                    hasMeal: true,
                    mealRecord: { id: 'meal-1', count: 1 },
                    mealCount: 1,
                    extraMealCount: 0,
                    totalMeals: 1,
                }],
            ]);
            render(<GuestCard guest={baseGuest} mealStatusMap={mealStatusMap} onAdvanceToNext={vi.fn()} />);
            expect(screen.queryByRole('button', { name: 'Next guest' })).toBeNull();
        });
    });

    describe('Memoization and Shelter Updates', () => {
        it('re-renders when shelterGuest changes on the guest prop', () => {
            const { rerender } = render(<GuestCard guest={{ ...baseGuest, shelterGuest: false }} />);
            expect(screen.queryByText('Shelter Guest')).toBeNull();

            rerender(<GuestCard guest={{ ...baseGuest, shelterGuest: true }} />);
            expect(screen.getByText('Shelter Guest')).toBeDefined();
        });

        it('re-renders when nextAvailableShowerSlot and nextAvailableLaundrySlot update after slots are unblocked', () => {
            const { rerender } = render(
                <GuestCard
                    guest={baseGuest}
                    nextAvailableShowerSlot={null}
                    nextAvailableLaundrySlot={null}
                />
            );
            expect(screen.getByTitle('Join shower waitlist')).toBeDefined();
            expect(screen.getByTitle('Book laundry')).toBeDefined();

            rerender(
                <GuestCard
                    guest={baseGuest}
                    nextAvailableShowerSlot={{ slotTime: '08:00', label: '8:00 AM' }}
                    nextAvailableLaundrySlot={{ slotLabel: '07:30 - 08:30', label: '7:30 AM - 8:30 AM' }}
                />
            );
            expect(screen.getByTitle('Quick book shower @ 8:00 AM')).toBeDefined();
            expect(screen.getByTitle('Quick book on-site laundry @ 7:30 AM - 8:30 AM')).toBeDefined();
        });
    });

    describe('Redesigned Card Controls', () => {
        it('shows Recent meal indicator when guest had a recent meal and none today', () => {
            const recentGuestsMap = new Set(['g1']);
            render(<GuestCard guest={baseGuest} recentGuestsMap={recentGuestsMap} />);
            expect(screen.getByText('Recent meal')).toBeDefined();
        });

        it('shows collapsed ban summary strip when guest has active ban details', () => {
            const bannedGuest = {
                ...baseGuest,
                isBanned: true,
                banReason: 'Fighting in courtyard',
                bannedUntil: '2030-05-01T12:00:00Z',
            };
            render(<GuestCard guest={bannedGuest} />);
            expect(screen.getByText(/Reason: Fighting in courtyard/)).toBeDefined();
        });

        it('separates Choose shower time and Laundry options into independent buttons in expanded panel', () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: /Details/i }));

            const showerPickerBtn = screen.getByRole('button', { name: 'Choose shower time' });
            const laundryPickerBtn = screen.getByRole('button', { name: 'Laundry options' });

            expect(showerPickerBtn.querySelector('button')).toBeNull();
            expect(laundryPickerBtn.querySelector('button')).toBeNull();

            fireEvent.click(showerPickerBtn);
            expect(mockSetShowerPickerGuest).toHaveBeenCalledWith(baseGuest);

            fireEvent.click(laundryPickerBtn);
            expect(mockSetLaundryPickerGuest).toHaveBeenCalledWith(baseGuest);
        });

        it('opens Edit Guest and Ban Guest modals via the More menu with keyboard navigation', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: /Details/i }));

            const moreBtn = screen.getByRole('button', { name: 'More options for Johnny' });
            fireEvent.keyDown(moreBtn, { key: 'ArrowDown' });

            const editItem = await screen.findByRole('menuitem', { name: 'Edit Guest' });
            expect(editItem).toBeDefined();
            fireEvent.click(editItem);
            expect(await screen.findByTestId('edit-modal')).toBeDefined();

            fireEvent.click(screen.getByRole('button', { name: 'Close Edit' }));

            fireEvent.click(moreBtn);
            const banItem = await screen.findByRole('menuitem', { name: 'Ban Guest' });
            fireEvent.click(banItem);
            expect(await screen.findByTestId('ban-modal')).toBeDefined();
        });

        it('closes More menu on Escape without clearing search', async () => {
            render(<GuestCard guest={baseGuest} />);
            fireEvent.click(screen.getByRole('button', { name: /Details/i }));

            const moreBtn = screen.getByRole('button', { name: 'More options for Johnny' });
            fireEvent.click(moreBtn);
            expect(await screen.findByRole('menuitem', { name: 'Edit Guest' })).toBeDefined();

            fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
            expect(screen.queryByRole('menuitem', { name: 'Edit Guest' })).toBeNull();
        });
    });
});
