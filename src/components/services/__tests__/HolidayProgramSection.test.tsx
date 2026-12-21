import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import React from 'react';
import { HolidayProgramSection } from '../HolidayProgramSection';
import {
    HOLIDAY_STATUS_FILTER_STORAGE_KEY,
    saveHolidayStatusFilter,
} from '@/lib/holiday/rosterStatusFilterPreference';
import { useHolidayStore } from '@/stores/useHolidayStore';
import { HolidayRegistration } from '@/types/holiday';

const splitCsvRow = (row: string) => row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);

vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { name: 'Staff Member', email: 'staff@hopescorner.org' } },
    })),
}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

const mockRegistrations: HolidayRegistration[] = [
    {
        id: 'reg-1',
        ticketNumber: 1,
        eventYear: 2026,
        parentName: 'Example Parent A',
        phone: '650-555-0101',
        city: 'Mountain View',
        housingStatus: 'house_apartment',
        incomeRange: '0_40k',
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'es',
        status: 'registered',
        groceryCards: 1,
        teenCards: 1,
        notes: undefined,
        children: [
            { id: 'c1', name: 'Teen Sample', age: 18, ageGroup: 'teen_16_18', school: 'Graham Middle', gender: 'girl' },
        ],
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
    },
    {
        id: 'reg-2',
        ticketNumber: 2,
        eventYear: 2026,
        parentName: 'Example Parent B',
        phone: '408-555-0102',
        city: 'Sunnyvale',
        housingStatus: 'vehicle_rv_camper',
        incomeRange: '41_65k',
        timeSlot: '09:20 AM - 09:40 AM',

        language: 'zh',
        status: 'checked_in',
        groceryCards: 1,
        teenCards: 0,
        notes: 'Picked up early',
        checkedInAt: '2026-12-20T18:15:00Z',
        children: [
            { id: 'c2', name: 'Child Sample', age: 7, ageGroup: 'child' },
        ],
        createdAt: '2026-11-01T10:05:00Z',
        updatedAt: '2026-11-01T10:05:00Z',
    },
];

function setViewportWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: width,
    });
    window.dispatchEvent(new Event('resize'));
}

function clearPrepopulatedCards() {
    const clear = (label: string, removeLabel: string) => {
        const input = screen.getByLabelText(label) as HTMLInputElement;
        let guard = 0;
        while (Number(input.value || 0) > 0 && guard < 20) {
            fireEvent.click(screen.getByRole('button', { name: removeLabel }));
            guard += 1;
        }
    };
    clear('Grocery Cards', 'Remove one Grocery Card');
    clear('Teen 13+ Cards', 'Remove one Teen 13+ Card');
}

describe('HolidayProgramSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        setViewportWidth(1280);
        useHolidayStore.setState({
            registrations: [...mockRegistrations],
            isLoading: false,
            isLoaded: true,
            selectedSlotFilter: null,
            searchQuery: '',
            statusFilter: 'all',
            ensureLoaded: vi.fn().mockResolvedValue(undefined),
            loadFromSupabase: vi.fn().mockResolvedValue(undefined),
            checkInRegistration: vi.fn().mockResolvedValue(true),
            undoCheckIn: vi.fn().mockResolvedValue(true),
            addWalkInRegistration: vi.fn().mockResolvedValue(mockRegistrations[0]),
            addWaitlistRegistration: vi.fn().mockResolvedValue(mockRegistrations[0]),
            deleteRegistration: vi.fn().mockResolvedValue(true),
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        setViewportWidth(1280);
    });

    it('renders the staff hub and summary metrics bar', () => {
        render(<HolidayProgramSection />);

        expect(screen.getByRole('heading', { name: 'Holiday Toy & Gift Distribution Program' })).toBeDefined();
        expect(screen.getByText('Staff Event Management Hub')).toBeDefined();
        expect(screen.getByText('Manage parent check-ins, distribute grocery & teen gift cards, and track toy inventory.')).toBeDefined();
        expect(screen.queryByText(/^Holiday Program$/)).toBeNull();
        expect(screen.getByText('Registered Families')).toBeDefined();
        expect(screen.getAllByText('Example Parent A').length).toBeGreaterThan(0);
        expect(screen.queryAllByText('Example Parent B')).toHaveLength(0);
        expect(screen.getByRole('button', { name: 'Registered / Waiting' })).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        expect(screen.getAllByText('Example Parent B').length).toBeGreaterThan(0);

        // reg-2 (Example Parent B) is checked in with 1 child age 7 (toy) and 1 grocery card, 0 teen cards
        const giftsCard = screen.getByTestId('holiday-gifts-handed-out-card');
        expect(giftsCard.textContent).toContain('Gifts Handed Out');
        expect(giftsCard.textContent).toContain('3');
        expect(giftsCard.textContent).toContain('/ 7');
        expect(giftsCard.textContent).toContain('43%');
        expect(giftsCard.textContent).toContain('3 Toys · 0 Teen Cards');
        expect(screen.getByTestId('holiday-grocery-cards-card').textContent).toContain('1 Handed Out');
        expect(screen.getByTestId('holiday-teen-cards-card').textContent).toContain('0 Handed Out');
    });

    it('moves families between Checked In and Completed when the saved card mix changes', () => {
        const partial = {
            ...mockRegistrations[0], status: 'checked_in' as const, checkedInAt: '2026-12-20T18:00:00Z',
            groceryCards: 1, teenCards: 1, recordedCardCount: 2,
        };
        const complete = { ...partial, teenCards: 2, recordedCardCount: 3 };
        const setFamily = (family: HolidayRegistration) => {
            act(() => useHolidayStore.setState({ registrations: [family, mockRegistrations[1]] }));
        };
        setFamily(partial);
        saveHolidayStatusFilter('checked_in');
        render(<HolidayProgramSection />);
        expect(screen.getByText('2/3 numbers recorded')).toBeVisible();
        setFamily(complete);
        expect(screen.queryByText('Example Parent A')).toBeNull();
        expect(screen.getByText('Example Parent B')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
        expect(screen.getByText('Example Parent A')).toBeVisible();
        expect(screen.getByLabelText('Edit cards or notes for Ticket #1')).toBeVisible();
        expect(screen.getByLabelText('Undo check-in for Ticket #1')).toBeVisible();
        expect(screen.queryByText('Example Parent B')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        expect(screen.getByText('Example Parent A')).toBeVisible();
        expect(screen.getByText('Example Parent B')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
        setFamily(partial);
        expect(screen.queryByText('Example Parent A')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Checked In' }));
        expect(screen.getByText('Example Parent A')).toBeVisible();
    });

    it('filters registrations by searching parent or ticket', () => {
        render(<HolidayProgramSection />);

        const searchInput = screen.getByPlaceholderText(/Search by ticket #/i);
        fireEvent.change(searchInput, { target: { value: 'Example Parent A' } });

        expect(screen.getAllByText('Example Parent A').length).toBeGreaterThan(0);
        expect(screen.queryAllByText('Example Parent B').length).toBe(0);
    });

    it('finds a formatted phone number with or without punctuation and country code', () => {
        render(<HolidayProgramSection />);
        const search = screen.getByPlaceholderText(/Search by ticket #/i);
        for (const value of ['6505550101', '+1 (650) 555-0101', '0101', '#1']) {
            fireEvent.change(search, { target: { value } });
            expect(screen.getByText('Example Parent A')).toBeVisible();
            expect(screen.queryByText('Example Parent B')).toBeNull();
        }
    });

    it('defaults Show Shopper QR on and only opens it once check-in succeeds', async () => {
        const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        useHolidayStore.setState({
            checkInRegistration: save,
            registrations: [{ ...mockRegistrations[0], shopperToken: 'HCS2.example.sig' }],
        });
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        const checkbox = screen.getByLabelText('Show Shopper QR after check-in');
        expect(checkbox).toBeChecked();
        clearPrepopulatedCards();
        fireEvent.click(screen.getByText('Complete Check-In'));
        expect(await screen.findByRole('alert')).toHaveTextContent(/reopen this ticket/i);
        expect(screen.queryByText('Open View')).toBeNull();
        fireEvent.click(screen.getByText('Complete Check-In'));
        expect(await screen.findByRole('link', { name: 'Open View' })).toHaveAttribute('href', expect.stringContaining('HCS2.example.sig'));
        expect(screen.queryByText('Event Day Check-In')).toBeNull();
    });

    it('lets staff opt out of Shopper QR on check-in and never opens it when editing a checked-in family', async () => {
        const save = vi.fn().mockResolvedValue(true);
        useHolidayStore.setState({
            checkInRegistration: save,
            registrations: [
                { ...mockRegistrations[0], shopperToken: 'HCS2.new.sig' },
                { ...mockRegistrations[1], shopperToken: 'HCS2.existing.sig' },
            ],
        });
        render(<HolidayProgramSection />);

        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        const checkbox = screen.getByLabelText('Show Shopper QR after check-in');
        expect(checkbox).toBeChecked();
        fireEvent.click(checkbox);
        expect(checkbox).not.toBeChecked();
        clearPrepopulatedCards();
        fireEvent.click(screen.getByText('Complete Check-In'));
        await waitFor(() => expect(screen.queryByText('Event Day Check-In')).toBeNull());
        expect(screen.queryByRole('link', { name: 'Open View' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Checked In' }));
        fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #2'));
        expect(screen.queryByLabelText('Show Shopper QR after check-in')).toBeNull();
        clearPrepopulatedCards();
        fireEvent.click(screen.getByText('Save Changes'));
        await waitFor(() => expect(screen.queryByText('Edit Cards and Notes')).toBeNull());
        expect(screen.queryByRole('link', { name: 'Open View' })).toBeNull();
    });

    it('separates Cards and Undo Check-In into distinct rows on checked-in mobile cards', async () => {
        const undoSpy = vi.fn().mockResolvedValue(true);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        useHolidayStore.setState({ undoCheckIn: undoSpy });
        setViewportWidth(375);

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Checked In' }));
        const cardsBtn = screen.getByLabelText('Edit cards or notes for Ticket #2');
        const undoBtn = screen.getByLabelText('Undo check-in for Ticket #2');

        expect(undoBtn).toHaveTextContent('Undo Check-In');
        expect(cardsBtn.parentElement).not.toBe(undoBtn.parentElement);

        fireEvent.click(undoBtn);
        expect(confirmSpy).toHaveBeenCalled();
        await waitFor(() => expect(undoSpy).toHaveBeenCalledWith('reg-2', mockRegistrations[1].updatedAt));
        confirmSpy.mockRestore();
    });

    it('does not silently round a fractional card count or save a blank as zero', () => {
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        for (const value of ['', '1.5', '-1', '101']) {
            fireEvent.change(screen.getByLabelText('Grocery Cards'), { target: { value } });
            fireEvent.click(screen.getByText('Complete Check-In'));
        }
        expect(useHolidayStore.getState().checkInRegistration).not.toHaveBeenCalled();
    });

    it('accepts multiple scanner entries, preserves zeroes and blocks duplicate serials', async () => {
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        const grocery = screen.getByLabelText('Grocery card 1');
        fireEvent.change(grocery, { target: { value: '000123' } });
        fireEvent.keyDown(grocery, { key: 'Enter' });
        expect(screen.getByLabelText('Teen card 1')).toHaveFocus();
        fireEvent.change(screen.getByLabelText('Teen card 1'), { target: { value: 'A-100' } });
        fireEvent.change(screen.getByLabelText('Teen card 2'), { target: { value: 'a100' } });
        fireEvent.click(screen.getByText('Complete Check-In'));
        expect(screen.getByRole('alert')).toHaveTextContent(/twice/);
        expect(useHolidayStore.getState().checkInRegistration).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('Teen card 2'), { target: { value: '000124' } });
        fireEvent.click(screen.getByText('Complete Check-In'));
        expect(useHolidayStore.getState().checkInRegistration).toHaveBeenCalledWith('reg-1', expect.objectContaining({
            cardNumbers: { grocery: ['000123'], teen: ['A-100', '000124'] },
        }));
        await waitFor(() => expect(screen.queryByText('Complete Check-In')).toBeNull());
    });

    it('edits an existing check-in with the version staff reviewed and requires serials for saved cards', async () => {
        saveHolidayStatusFilter('checked_in');
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #2'));
        expect(screen.queryByText('Complete Check-In')).toBeNull();
        fireEvent.change(screen.getByPlaceholderText(/Enter notes/i), { target: { value: 'Updated' } });
        fireEvent.click(screen.getByText('Save Changes'));
        expect(screen.getByRole('alert')).toHaveTextContent(/1 grocery card/i);
        expect(useHolidayStore.getState().checkInRegistration).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('Grocery card 1'), { target: { value: '000222' } });
        fireEvent.click(screen.getByText('Save Changes'));
        expect(useHolidayStore.getState().checkInRegistration).toHaveBeenCalledWith('reg-2', {
            editing: true, groceryCards: 1, teenCards: 0, notes: 'Updated',
            cardNumbers: { grocery: ['000222'], teen: [] },
            expectedUpdatedAt: mockRegistrations[1].updatedAt,
        });
        await waitFor(() => expect(screen.queryByText('Save Changes')).toBeNull());
    });

    it('confirms clean undo from the roster and warns about recorded gift cards', async () => {
        const undoSpy = vi.fn().mockResolvedValue(true);
        useHolidayStore.setState({
            undoCheckIn: undoSpy,
            registrations: [
                mockRegistrations[0],
                { ...mockRegistrations[1], recordedCardCount: 2 },
            ],
        });
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

        saveHolidayStatusFilter('checked_in');
        render(<HolidayProgramSection />);
        const undoBtn = screen.getByLabelText('Undo check-in for Ticket #2');

        fireEvent.click(undoBtn);
        expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('resets card counts to defaults'));
        expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('releases all 2 recorded gift cards'));
        expect(undoSpy).not.toHaveBeenCalled();

        fireEvent.click(undoBtn);
        await waitFor(() => expect(undoSpy).toHaveBeenCalledWith('reg-2', mockRegistrations[1].updatedAt));

        confirmSpy.mockRestore();
    });

    it('blocks saving until a pending barcode scan finishes or staff close the camera', async () => {
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));
        const submit = screen.getByRole('button', { name: 'Complete Check-In' });
        expect(submit).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
        expect(submit).toBeEnabled();
    });

    it('shows the saved override at QR handoff so staff can tell the shopper', async () => {
        useHolidayStore.setState({
            registrations: [{ ...mockRegistrations[0], shopperToken: 'HCS2.example.sig' }],
            checkInRegistration: vi.fn().mockResolvedValue({ status: 'checked_in', teenCards: 0 }),
        });
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        clearPrepopulatedCards();
        expect(screen.getByLabelText('Teen 13+ Cards')).toHaveValue('0');
        expect(screen.queryByText(/Tell the shopper/)).toBeNull();
        fireEvent.click(screen.getByText('Complete Check-In'));
        expect(await screen.findByText(/Teen cards on the checklist: 2. Staff recorded: 0/)).toBeVisible();
    });

    it('rejects partial card data before a notes edit can replace saved numbers', async () => {
        const reg = { ...mockRegistrations[1], groceryCards: 2, recordedCardCount: 2 };
        useHolidayStore.setState({ registrations: [reg] });
        const fetchCards = vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ records: [{
            id: reg.id, updatedAt: reg.updatedAt, cardNumbers: { grocery: ['0001'], teen: [] },
        }] }));
        try {
            render(<HolidayProgramSection />);
            fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
            fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #2'));
            expect(await screen.findByRole('alert')).toHaveTextContent(/Could not verify saved cards/);
            expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
        } finally {
            fetchCards.mockRestore();
        }
    });

    it('allows clean undo inside the edit check-in modal even when saved cards fail to load', async () => {
        const undoSpy = vi.fn().mockResolvedValue(true);
        const originalFetch = global.fetch;
        global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
        useHolidayStore.setState({
            undoCheckIn: undoSpy,
            registrations: [
                { ...mockRegistrations[1], recordedCardCount: 1, timeSlot: 'Waitlist' },
            ],
        });
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
        fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #2'));
        const undoBtn = await screen.findByRole('button', { name: 'Undo Check-In' });
        expect(undoBtn).not.toBeDisabled();

        await screen.findByText(/Could not verify saved cards/);
        fireEvent.click(undoBtn);
        expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('waitlisted'));
        expect(undoSpy).not.toHaveBeenCalled();
        expect(screen.getByText('Edit Cards and Notes')).toBeVisible();
        await waitFor(() => expect(undoBtn).not.toBeDisabled());
        expect(screen.getByText(/Could not verify saved cards/)).toBeVisible();

        fireEvent.click(undoBtn);
        await waitFor(() => expect(undoSpy).toHaveBeenCalledWith('reg-2', mockRegistrations[1].updatedAt));
        await waitFor(() => expect(screen.queryByText('Edit Cards and Notes')).toBeNull());

        confirmSpy.mockRestore();
        global.fetch = originalFetch;
    });

    it('opens check-in modal and completes check-in with notes', async () => {
        const checkInSpy = vi.fn().mockResolvedValue(true);
        useHolidayStore.setState({ checkInRegistration: checkInSpy });

        render(<HolidayProgramSection />);

        const checkInButton = screen.getAllByRole('button', { name: /^Check In$/i })[0];
        fireEvent.click(checkInButton);

        await waitFor(() => {
            expect(screen.getByText('Event Day Check-In')).toBeDefined();
            expect(screen.getByRole('heading', { name: /Ticket #1 – Example Parent A/i })).toBeDefined();
            expect(screen.getByText('Teen (16-18)')).toBeDefined();
        });

        clearPrepopulatedCards();
        const notesTextarea = screen.getByPlaceholderText(/Enter notes/i);
        fireEvent.change(notesTextarea, { target: { value: 'Handed grocery card #4421' } });

        const confirmBtn = screen.getByRole('button', { name: /Complete Check-In/i });
        fireEvent.click(confirmBtn);

        expect(checkInSpy).toHaveBeenCalledWith('reg-1', expect.objectContaining({
            notes: 'Handed grocery card #4421',
        }));
    });

    it('auto-populates eligible card slots and allows check-in before cards are recorded at the GC station', async () => {
        const checkInSpy = vi.fn().mockResolvedValue(true);
        useHolidayStore.setState({ checkInRegistration: checkInSpy });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));

        expect(screen.getByText(/Eligible: 1 Grocery \(\$50\) · 2 Teen \(\$25\)/i)).toBeVisible();
        expect(screen.getByLabelText('Grocery Cards')).toHaveValue('1');
        expect(screen.getByLabelText('Teen 13+ Cards')).toHaveValue('2');
        expect(screen.getByLabelText('Grocery card 1')).toBeInTheDocument();
        expect(screen.getByLabelText('Teen card 1')).toBeInTheDocument();
        expect(screen.getByLabelText('Teen card 2')).toBeInTheDocument();
        expect(screen.getAllByText('Needs serial')).toHaveLength(3);
        expect(screen.queryByRole('button', { name: /Add Grocery Card/i })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Complete Check-In' }));
        expect(screen.queryByRole('alert')).toBeNull();
        await waitFor(() => {
            expect(checkInSpy).toHaveBeenCalledWith('reg-1', expect.objectContaining({
                groceryCards: 0,
                teenCards: 0,
                cardNumbers: { grocery: [], teen: [] },
            }));
        });
    });

    it('auto-populates expected cards when editing at the GC station and blocks saving until serials are entered or cards are removed', async () => {
        const checkInSpy = vi.fn().mockResolvedValue(true);
        const checkedInReg = {
            ...mockRegistrations[0],
            status: 'checked_in' as const,
            groceryCards: 0,
            teenCards: 0,
            giftCards: [],
            recordedCardCount: 0,
            checkedInAt: '2026-12-20T18:00:00Z',
            checkedInBy: 'Staff Member',
        };
        saveHolidayStatusFilter('checked_in');
        useHolidayStore.setState({
            registrations: [checkedInReg],
            checkInRegistration: checkInSpy,
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #1'));

        expect(screen.getByLabelText('Grocery Cards')).toHaveValue('1');
        expect(screen.getByLabelText('Teen 13+ Cards')).toHaveValue('2');
        expect(screen.getAllByText('Needs serial')).toHaveLength(3);

        fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
        expect(screen.getByRole('alert')).toHaveTextContent(/1 grocery card and 2 teen cards/i);
        expect(screen.getByLabelText('Grocery card 1')).toHaveAttribute('aria-invalid', 'true');
        expect(checkInSpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Remove one Grocery Card' }));
        fireEvent.click(screen.getByRole('button', { name: 'Remove one Teen 13+ Card' }));
        fireEvent.click(screen.getByRole('button', { name: 'Remove one Teen 13+ Card' }));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByLabelText('Grocery Cards')).toHaveValue('0');
        expect(screen.getByLabelText('Teen 13+ Cards')).toHaveValue('0');
        expect(screen.queryByLabelText('Grocery card 1')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
        await waitFor(() => {
            expect(checkInSpy).toHaveBeenCalledWith('reg-1', expect.objectContaining({
                editing: true,
                groceryCards: 0,
                teenCards: 0,
                cardNumbers: { grocery: [], teen: [] },
            }));
        });
    });

    it('saves auto-populated cards once every serial is entered', async () => {
        const checkInSpy = vi.fn().mockResolvedValue(true);
        useHolidayStore.setState({ checkInRegistration: checkInSpy });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));
        fireEvent.change(screen.getByLabelText('Grocery card 1'), { target: { value: '005500' } });
        fireEvent.change(screen.getByLabelText('Teen card 1'), { target: { value: '005501' } });
        fireEvent.change(screen.getByLabelText('Teen card 2'), { target: { value: '005502' } });
        fireEvent.click(screen.getByRole('button', { name: 'Complete Check-In' }));
        await waitFor(() => {
            expect(checkInSpy).toHaveBeenCalledWith('reg-1', expect.objectContaining({
                groceryCards: 1,
                teenCards: 2,
                cardNumbers: { grocery: ['005500'], teen: ['005501', '005502'] },
            }));
        });
    });

    it('steps card counts with the plus/minus buttons and selects the current value on focus', () => {
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));

        const groceryInput = screen.getByLabelText('Grocery Cards') as HTMLInputElement;
        const decrease = screen.getByRole('button', { name: 'Remove one Grocery Card' });
        const increase = screen.getByRole('button', { name: 'Add one Grocery Card' });

        expect(groceryInput).toHaveValue('1');
        expect(decrease).toBeEnabled();
        fireEvent.click(increase);
        expect(groceryInput).toHaveValue('2');
        fireEvent.click(decrease);
        expect(groceryInput).toHaveValue('1');
        fireEvent.click(decrease);
        expect(groceryInput).toHaveValue('0');
        expect(decrease).toBeDisabled();
        fireEvent.click(increase);
        expect(groceryInput).toHaveValue('1');

        fireEvent.focus(groceryInput);
        expect(groceryInput.selectionStart).toBe(0);
        expect(groceryInput.selectionEnd).toBe(1);
    });

    it('updates live checkout status as cards are counted, filled to limit, and over limit', () => {
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));

        const statusPanel = screen.getByTestId('gift-card-checkout-status');
        const groceryTile = screen.getByTestId('gc-status-grocery');
        const teenTile = screen.getByTestId('gc-status-teen');

        expect(within(statusPanel).getByRole('status')).toHaveTextContent(/3 more gift cards left to scan/i);
        expect(groceryTile).toHaveTextContent('0 / 1');
        expect(groceryTile).toHaveTextContent('1 more left');
        expect(groceryTile).toHaveTextContent('1 open — scan or type serial to count');
        expect(teenTile).toHaveTextContent('0 / 2');
        expect(teenTile).toHaveTextContent('2 more left');
        expect(teenTile).toHaveTextContent('2 open — scan or type serial to count');
        expect(screen.getAllByText('Needs serial')).toHaveLength(3);

        fireEvent.change(screen.getByLabelText('Grocery card 1'), { target: { value: '001100' } });
        expect(groceryTile).toHaveTextContent('1 / 1');
        expect(groceryTile).toHaveTextContent('Limit reached');
        expect(screen.getByText('Counted')).toBeVisible();
        expect(within(statusPanel).getByRole('status')).toHaveTextContent(/2 more gift cards left to scan/i);

        fireEvent.change(screen.getByLabelText('Teen card 1'), { target: { value: '002200' } });
        expect(teenTile).toHaveTextContent('1 / 2');
        expect(teenTile).toHaveTextContent('1 more left');
        expect(within(statusPanel).getByRole('status')).toHaveTextContent(/1 more gift card left to scan/i);

        fireEvent.change(screen.getByLabelText('Teen card 2'), { target: { value: '002201' } });
        expect(teenTile).toHaveTextContent('2 / 2');
        expect(teenTile).toHaveTextContent('Limit reached');
        expect(within(statusPanel).getByRole('status')).toHaveTextContent(/Limit reached — all 3 eligible gift cards recorded/i);

        fireEvent.click(screen.getByRole('button', { name: 'Add one Grocery Card' }));
        expect(screen.getByText('Extra (over limit)')).toBeVisible();
        fireEvent.change(screen.getByLabelText('Grocery card 2'), { target: { value: '003300' } });
        expect(groceryTile).toHaveTextContent('2 / 1');
        expect(groceryTile).toHaveTextContent('1 over limit');
        expect(within(statusPanel).getByRole('status')).toHaveTextContent(/Over eligible limit/i);
    });

    it('shows Not eligible on Teen 13+ card tile when family has no eligible teens', () => {
        useHolidayStore.setState({
            registrations: [
                {
                    ...mockRegistrations[0],
                    teenCards: 0,
                    children: [{ id: 'kid-only', name: 'Kid Only', age: 8, ageGroup: 'child' }],
                },
            ],
        });
        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Check In' }));

        const teenTile = screen.getByTestId('gc-status-teen');
        expect(teenTile).toHaveTextContent('0 / 0');
        expect(teenTile).toHaveTextContent('Not eligible');
        expect(screen.getByTestId('gc-status-grocery')).toHaveTextContent('1 more left');
    });

    it('renders only mobile cards on narrow viewports and opens shopper QR modal', async () => {
        saveHolidayStatusFilter('all');
        setViewportWidth(375);
        const { container } = render(<HolidayProgramSection />);

        expect(container.querySelector('table')).toBeNull();
        expect(screen.getByTestId('mobile-reg-card-1')).toBeDefined();
        expect(screen.getByTestId('mobile-reg-card-2')).toBeDefined();

        const shopperQrButtons = screen.getAllByRole('button', { name: /Shopper QR/i });
        expect(shopperQrButtons).toHaveLength(2);

        // Default descending sort puts Ticket #2 first
        fireEvent.click(shopperQrButtons[0]);

        await waitFor(() => {
            expect(screen.getByText(/Volunteer Shopper QR/i)).toBeDefined();
            expect(screen.getAllByText(/Ticket #2/i).length).toBeGreaterThan(0);
            expect(screen.getByRole('button', { name: /Copy Link/i })).toBeDefined();
        });
    });

    it('sorts registrations by ticket number descending by default and allows toggling to ascending across desktop and mobile', () => {
        saveHolidayStatusFilter('all');
        const { container } = render(<HolidayProgramSection />);

        const getDesktopTicketNumbers = () =>
            Array.from(container.querySelectorAll('tbody tr')).map((row) =>
                row.querySelector('td')?.textContent?.match(/#\d+/)?.[0]
            );
        const getMobileCardOrder = () =>
            Array.from(container.querySelectorAll('[data-testid^="mobile-reg-card-"]')).map((el) =>
                el.getAttribute('data-testid')
            );

        // Desktop viewport mounts ONLY the table (zero mobile card DOM nodes)
        expect(getMobileCardOrder()).toEqual([]);

        // Descending by default (newest ticket first)
        const headerCell = container.querySelector('th[aria-sort]');
        expect(headerCell?.getAttribute('aria-sort')).toBe('descending');
        expect(getDesktopTicketNumbers()).toEqual(['#2', '#1']);

        // Toggle to ascending via the toolbar button
        const toolbarToggle = screen.getByTestId('holiday-ticket-sort-toggle');
        expect(toolbarToggle.textContent).toContain('Ticket # ↓');
        fireEvent.click(toolbarToggle);

        expect(headerCell?.getAttribute('aria-sort')).toBe('ascending');
        expect(toolbarToggle.textContent).toContain('Ticket # ↑');
        expect(getDesktopTicketNumbers()).toEqual(['#1', '#2']);

        // Toggle back to descending via the column header button
        fireEvent.click(screen.getByRole('button', { name: /Ticket & Arrival/i }));

        expect(headerCell?.getAttribute('aria-sort')).toBe('descending');
        expect(getDesktopTicketNumbers()).toEqual(['#2', '#1']);

        // Resize to mobile viewport: table unmounts and mobile cards reflect the same sort order
        act(() => {
            setViewportWidth(375);
        });
        expect(container.querySelector('table')).toBeNull();
        expect(getMobileCardOrder()).toEqual(['mobile-reg-card-2', 'mobile-reg-card-1']);

        fireEvent.click(screen.getByTestId('holiday-ticket-sort-toggle'));
        expect(getMobileCardOrder()).toEqual(['mobile-reg-card-1', 'mobile-reg-card-2']);
    });

    it('keeps the chosen ticket sort after the roster is reloaded', () => {
        saveHolidayStatusFilter('all');
        const ticketNumbers = (container: HTMLElement) =>
            Array.from(container.querySelectorAll('tbody tr td:first-child span.font-extrabold')).map(el => el.textContent);
        const first = render(<HolidayProgramSection />);
        fireEvent.click(screen.getByTestId('holiday-ticket-sort-toggle'));
        const ascending = ticketNumbers(first.container);
        expect(ascending.length).toBeGreaterThan(1);
        first.unmount();

        const reloaded = render(<HolidayProgramSection />);
        expect(reloaded.container.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('ascending');
        expect(ticketNumbers(reloaded.container)).toEqual(ascending);
    });

    it('captures birthdate, auto-calculated age, and school name for walk-in children', async () => {
        const addSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        useHolidayStore.setState({ addWalkInRegistration: addSpy });

        render(<HolidayProgramSection />);

        const walkInBtn = screen.getByRole('button', { name: /Add Walk-In/i });
        fireEvent.click(walkInBtn);

        await waitFor(() => {
            expect(screen.getByText('Register Family On-Site')).toBeDefined();
        });

        const currentYear = new Date().getFullYear();
        const birthdate = `${currentYear - 9}-01-01`;
        fireEvent.change(screen.getByLabelText(/Child 1 birthdate/i), {
            target: { value: birthdate },
        });

        expect(screen.getByText('Age 9')).toBeDefined();

        fireEvent.change(screen.getByPlaceholderText('Child Name'), {
            target: { value: 'Kid One' },
        });
        fireEvent.change(screen.getByPlaceholderText('School Name'), {
            target: { value: 'Castro Elementary' },
        });
        fireEvent.change(screen.getByLabelText(/Parent Name/i), {
            target: { value: 'Walk In Parent' },
        });
        fireEvent.change(screen.getByLabelText(/^Phone/i), {
            target: { value: '(650) 555-0123' },
        });

        fireEvent.submit(screen.getByRole('button', { name: /Save Walk-In/i }).closest('form')!);

        await waitFor(() => {
            expect(addSpy).toHaveBeenCalledWith(expect.objectContaining({
                parentName: 'Walk In Parent',
                children: [
                    expect.objectContaining({
                        name: 'Kid One',
                        birthdate,
                        age: 9,
                        school: 'Castro Elementary',
                    }),
                ],
            }));
        });
    });

    it('opens waitlist modal, captures child gender, and submits without an arrival slot', async () => {
        const addWaitlistSpy = vi.fn().mockResolvedValue({
            ...mockRegistrations[0],
            id: 'waitlist-1',
            ticketNumber: 241,
            timeSlot: 'Waitlist',
            status: 'waitlisted',
        });
        useHolidayStore.setState({ addWaitlistRegistration: addWaitlistSpy });

        render(<HolidayProgramSection />);

        fireEvent.click(screen.getByRole('button', { name: /Add to Waitlist/i }));

        await waitFor(() => {
            expect(screen.getByText('Add Family to Waitlist')).toBeDefined();
        });

        const currentYear = new Date().getFullYear();
        const birthdate = `${currentYear - 10}-03-10`;
        fireEvent.change(screen.getByLabelText(/Parent Name/i), { target: { value: 'Waitlist Parent' } });
        fireEvent.change(screen.getByLabelText(/^Phone/i), { target: { value: '(650) 555-0141' } });
        fireEvent.change(screen.getByPlaceholderText('Child Name'), { target: { value: 'Wait Kid' } });
        fireEvent.change(screen.getByLabelText(/Child 1 birthdate/i), { target: { value: birthdate } });
        fireEvent.change(screen.getByPlaceholderText('School Name'), { target: { value: 'Castro Elementary' } });
        fireEvent.change(screen.getByLabelText(/Child 1 gender/i), { target: { value: 'girl' } });

        fireEvent.submit(screen.getByRole('button', { name: /Save Waitlist Entry/i }).closest('form')!);

        await waitFor(() => {
            expect(addWaitlistSpy).toHaveBeenCalledWith(expect.objectContaining({
                parentName: 'Waitlist Parent',
                timeSlot: undefined,
                children: [
                    expect.objectContaining({
                        name: 'Wait Kid',
                        birthdate,
                        gender: 'girl',
                    }),
                ],
            }));
        });
    });

    it('blocks a walk-in submission until every child has a birthdate and school', async () => {
        const addSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        useHolidayStore.setState({ addWalkInRegistration: addSpy });
        const toast = await import('react-hot-toast');

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Add Walk-In/i }));

        await waitFor(() => {
            expect(screen.getByText('Register Family On-Site')).toBeDefined();
        });

        fireEvent.change(screen.getByLabelText(/Parent Name/i), {
            target: { value: 'Walk In Parent' },
        });
        fireEvent.change(screen.getByLabelText(/^Phone/i), {
            target: { value: '(650) 555-0123' },
        });
        fireEvent.change(screen.getByPlaceholderText('Child Name'), {
            target: { value: 'Kid One' },
        });

        fireEvent.submit(screen.getByRole('button', { name: /Save Walk-In/i }).closest('form')!);

        await waitFor(() => {
            expect(toast.default.error).toHaveBeenCalledWith('Please enter the birthdate for child 1');
        });
        expect(addSpy).not.toHaveBeenCalled();
    });

    it('shows waitlist tab totals and allows removing a waitlisted family', async () => {
        const deleteSpy = vi.fn().mockResolvedValue(true);
        const waitlistedReg: HolidayRegistration = {
            ...mockRegistrations[0],
            id: 'waitlist-reg',
            ticketNumber: 241,
            parentName: 'Waitlisted Family',
            timeSlot: 'Waitlist',
            status: 'waitlisted',
        };
        useHolidayStore.setState({
            registrations: [...mockRegistrations, waitlistedReg],
            deleteRegistration: deleteSpy,
        });

        const originalConfirm = window.confirm;
        window.confirm = vi.fn(() => true);

        render(<HolidayProgramSection />);

        expect(screen.getByText(/Waitlisted Families:/i).textContent).toContain('1');

        fireEvent.click(screen.getByRole('button', { name: /^Waitlist$/i }));
        expect(screen.getAllByText('Waitlisted Family').length).toBeGreaterThan(0);

        fireEvent.click(screen.getAllByRole('button', { name: /Remove waitlist entry/i })[0]);

        await waitFor(() => {
            expect(deleteSpy).toHaveBeenCalledWith('waitlist-reg');
        });

        window.confirm = originalConfirm;
    });

    it('records the family language and not-in-school marker for walk-ins', async () => {
        const addSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        useHolidayStore.setState({ addWalkInRegistration: addSpy });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Add Walk-In/i }));

        await waitFor(() => {
            expect(screen.getByText('Register Family On-Site')).toBeDefined();
        });

        fireEvent.change(screen.getByLabelText(/Parent Name/i), {
            target: { value: 'Familia Ejemplo' },
        });
        const phoneInput = screen.getByLabelText(/^Phone/i) as HTMLInputElement;
        fireEvent.change(phoneInput, { target: { value: '+1 (650) 555-0123' } });
        expect(phoneInput.value).toBe('(650) 555-0123');

        fireEvent.change(screen.getByLabelText(/Language/i), {
            target: { value: 'es' },
        });

        fireEvent.change(screen.getByPlaceholderText('Child Name'), {
            target: { value: 'Niño Pequeño' },
        });
        const currentYear = new Date().getFullYear();
        const birthdate = `${currentYear - 3}-01-01`;
        fireEvent.change(screen.getByLabelText(/Child 1 birthdate/i), {
            target: { value: birthdate },
        });

        fireEvent.click(screen.getByLabelText(/Not in school yet/i));

        fireEvent.submit(screen.getByRole('button', { name: /Save Walk-In/i }).closest('form')!);

        await waitFor(() => {
            expect(addSpy).toHaveBeenCalledWith(expect.objectContaining({
                language: 'es',
                children: [
                    expect.objectContaining({
                        name: 'Niño Pequeño',
                        birthdate,
                        school: 'not_in_school',
                    }),
                ],
            }));
        });
    });

    it('shows edit buttons only for registrations waiting for check-in', () => {
        render(<HolidayProgramSection />);

        // reg-1 is registered (single active desktop breakpoint), reg-2 is checked in
        const editButtons = screen.getAllByTitle(/Edit registration/i);
        expect(editButtons).toHaveLength(1);
    });

    it('opens edit modal prefilled and saves family changes', async () => {
        const updateSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        useHolidayStore.setState({ updateFamilyRegistration: updateSpy });

        render(<HolidayProgramSection />);

        fireEvent.click(screen.getAllByTitle(/Edit registration/i)[0]);

        await waitFor(() => {
            expect(screen.getByText('Edit Registration')).toBeDefined();
        });

        expect(screen.getByPlaceholderText('Age')).toHaveAttribute('max', '18');
        const genderSelect = screen.getByLabelText('Child 1 gender') as HTMLSelectElement;
        expect(genderSelect.value).toBe('girl');
        const genderOptions = Array.from(genderSelect.options).map((option) => option.textContent);
        expect(genderOptions).toEqual(['Select gender', 'Girl', 'Boy', 'Prefer not to say']);
        fireEvent.change(genderSelect, { target: { value: 'boy' } });

        const nameInput = screen.getByDisplayValue('Example Parent A');
        fireEvent.change(nameInput, { target: { value: 'Example Parent A Updated' } });

        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() => {
            expect(updateSpy).toHaveBeenCalledWith('reg-1', expect.objectContaining({
                parentName: 'Example Parent A Updated',
                timeSlot: '09:00 AM - 09:20 AM',
                children: [
                    expect.objectContaining({
                        name: 'Teen Sample',
                        gender: 'boy',
                    }),
                ],
            }));
        });
    });

    it('exports boy/girl/prefer-not-to-say gender counts per family', () => {
        const originalBlob = global.Blob;
        const originalCreateObjectUrl = global.URL.createObjectURL;
        let capturedCsv = '';
        global.Blob = class extends originalBlob {
            constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
                super(parts, options);
                capturedCsv = (parts ?? []).join('');
            }
        } as typeof Blob;
        global.URL.createObjectURL = vi.fn(() => 'blob:holiday-export');

        const originalCreateElement = Document.prototype.createElement.bind(document);
        const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
            const element = originalCreateElement(tag);
            if (tag === 'a') {
                Object.defineProperty(element, 'click', { value: vi.fn(), writable: true });
            }
            return element;
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));

        const [headerRow, ...dataRows] = capturedCsv.split('\n');
        const headers = splitCsvRow(headerRow);
        const boyIndex = headers.indexOf('Boy');
        const girlIndex = headers.indexOf('Girl');
        const preferNotToSayIndex = headers.indexOf('Prefer Not to Say');
        expect(boyIndex).toBeGreaterThan(-1);
        expect(girlIndex).toBeGreaterThan(-1);
        expect(preferNotToSayIndex).toBeGreaterThan(-1);
        expect(headers).not.toContain('Child 1 Gender');
        const rowForTicket1 = dataRows.find((row) => row.startsWith('1,'));
        const rowForTicket2 = dataRows.find((row) => row.startsWith('2,'));
        expect(rowForTicket1).toBeDefined();
        expect(rowForTicket2).toBeDefined();
        const ticket1Columns = splitCsvRow(rowForTicket1!);
        const ticket2Columns = splitCsvRow(rowForTicket2!);
        expect(ticket1Columns[boyIndex]).toBe('0');
        expect(ticket1Columns[girlIndex]).toBe('1');
        expect(ticket1Columns[preferNotToSayIndex]).toBe('0');
        expect(ticket2Columns).toHaveLength(headers.length);
        expect(ticket2Columns[headers.indexOf('Estimated Toys (All Ages)')]).toBe('3');
        expect(ticket2Columns[headers.indexOf('Grocery Cards Handed Out')]).toBe('1');
        expect(ticket2Columns[headers.indexOf('Teen Cards Handed Out')]).toBe('0');
        expect(ticket2Columns[boyIndex]).toBe('0');
        expect(ticket2Columns[girlIndex]).toBe('0');
        expect(ticket2Columns[preferNotToSayIndex]).toBe('0');

        createElementSpy.mockRestore();
        global.Blob = originalBlob;
        global.URL.createObjectURL = originalCreateObjectUrl;
    });

    it('refreshes registrations from the protected API every 30 seconds', async () => {
        vi.useFakeTimers();
        const reload = vi.fn().mockResolvedValue(undefined);
        useHolidayStore.setState({ loadFromSupabase: reload });

        render(<HolidayProgramSection />);

        await act(async () => {
            vi.advanceTimersByTime(30_000);
        });

        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('skips 30-second background polling while hidden in an inactive tab', async () => {
        vi.useFakeTimers();
        const reload = vi.fn().mockResolvedValue(undefined);
        useHolidayStore.setState({ loadFromSupabase: reload });

        render(
            <div hidden>
                <HolidayProgramSection />
            </div>
        );

        await act(async () => {
            vi.advanceTimersByTime(60_000);
        });

        expect(reload).not.toHaveBeenCalled();
    });

    it('does not recompute roster suspicion or re-render roster rows while typing in Walk-In modal', async () => {
        const suspicionModule = await import('@/lib/holiday/suspiciousEntries');
        const suspicionSpy = vi.spyOn(suspicionModule, 'analyzeHolidayChildrenSuspicion');

        render(<HolidayProgramSection />);

        fireEvent.click(screen.getByRole('button', { name: /Add Walk-In/i }));
        await waitFor(() => {
            expect(screen.getByText('Register Family On-Site')).toBeDefined();
        });

        suspicionSpy.mockClear();

        const parentNameInput = screen.getByLabelText(/Parent Name/i);
        fireEvent.change(parentNameInput, { target: { value: 'W' } });
        fireEvent.change(parentNameInput, { target: { value: 'Wa' } });
        fireEvent.change(parentNameInput, { target: { value: 'Wal' } });
        fireEvent.change(parentNameInput, { target: { value: 'Walk-In' } });

        // Typing parent fields in Walk-In modal triggers zero roster or child-suspicion recomputations
        expect(suspicionSpy).not.toHaveBeenCalled();
        suspicionSpy.mockRestore();
    });

    it('shows next ticket preview, live slot availability, and keeps the assigned ticket & time visible for 2 seconds after walk-in submit', async () => {
        vi.useFakeTimers();
        const savedWalkIn: HolidayRegistration = {
            ...mockRegistrations[0],
            id: 'reg-walkin-55',
            ticketNumber: 55,
            parentName: 'Walk In Guest',
            timeSlot: '09:20 AM - 09:40 AM',
            groceryCards: 1,
            teenCards: 0,
            children: [
                { id: 'c55', name: 'Kid 55', age: 8, birthdate: '2018-01-01', ageGroup: 'child', school: 'Castro Elementary' },
            ],
        };
        const addSpy = vi.fn().mockResolvedValue(savedWalkIn);
        // Fill the first slot completely (16/16) so the walk-in modal auto-selects the 2nd slot
        const fullFirstSlotRegs: HolidayRegistration[] = Array.from({ length: 16 }, (_, idx) => ({
            ...mockRegistrations[0],
            id: `full-${idx + 1}`,
            ticketNumber: idx + 1,
            timeSlot: '09:00 AM - 09:20 AM',
        }));
        useHolidayStore.setState({
            registrations: fullFirstSlotRegs,
            addWalkInRegistration: addSpy,
        });

        render(<HolidayProgramSection />);

        fireEvent.click(screen.getByRole('button', { name: /Add Walk-In/i }));

        // Pre-submit preview shows latest/next ticket and auto-selected next open slot with count
        const preview = screen.getByTestId('walkin-ticket-slot-preview');
        expect(preview.textContent).toContain('Est. Next Ticket: #17');
        expect(preview.textContent).toContain('09:20 AM - 09:40 AM (0/16)');
        const slotSelect = screen.getByLabelText(/Time Slot/i) as HTMLSelectElement;
        expect(slotSelect.value).toBe('09:20 AM - 09:40 AM');
        expect(slotSelect.options[0].textContent).toContain('16/16 · Full');
        expect(slotSelect.options[0].disabled).toBe(true);

        fireEvent.change(screen.getByLabelText(/Parent Name/i), { target: { value: 'Walk In Guest' } });
        fireEvent.change(screen.getByLabelText(/^Phone/i), { target: { value: '(650) 555-0199' } });
        fireEvent.change(screen.getByPlaceholderText('Child Name'), { target: { value: 'Kid 55' } });
        fireEvent.change(screen.getByLabelText(/Child 1 birthdate/i), { target: { value: '2018-01-01' } });
        fireEvent.change(screen.getByPlaceholderText('School Name'), { target: { value: 'Castro Elementary' } });

        await act(async () => {
            fireEvent.submit(screen.getByRole('button', { name: /Save Walk-In/i }).closest('form')!);
        });

        // Confirmation remains on-screen right after submit with ticket number and arrival slot
        expect(screen.getByTestId('walkin-confirmation-view')).toBeDefined();
        expect(screen.getByTestId('walkin-confirmed-ticket').textContent).toBe('#55');
        expect(screen.getByTestId('walkin-confirmed-slot').textContent).toContain('09:20 AM - 09:40 AM');

        // Still visible at 1.5s so staff can write down the ticket number
        await act(async () => {
            vi.advanceTimersByTime(1_500);
        });
        expect(screen.getByTestId('walkin-confirmation-view')).toBeDefined();

        // Automatically closes once 2 seconds elapse
        await act(async () => {
            vi.advanceTimersByTime(500);
        });
        expect(screen.queryByTestId('walkin-confirmation-view')).toBeNull();
    });

    it('disables Save Walk-In and warns staff when the selected slot is full', async () => {
        const { HOLIDAY_TIME_SLOTS, MAX_PARENTS_PER_HOLIDAY_SLOT } = await import('@/lib/holiday/constants');
        const allFullRegs: HolidayRegistration[] = HOLIDAY_TIME_SLOTS.flatMap((slot, sIdx) =>
            Array.from({ length: MAX_PARENTS_PER_HOLIDAY_SLOT }, (_, idx) => ({
                ...mockRegistrations[0],
                id: `slot-${sIdx}-${idx}`,
                ticketNumber: sIdx * MAX_PARENTS_PER_HOLIDAY_SLOT + idx + 1,
                timeSlot: slot.id,
            }))
        );
        const addSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        useHolidayStore.setState({
            registrations: allFullRegs,
            addWalkInRegistration: addSpy,
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Add Walk-In/i }));

        const saveBtn = screen.getByRole('button', { name: /Save Walk-In/i }) as HTMLButtonElement;
        expect(saveBtn.disabled).toBe(true);
        expect(screen.getByTestId('walkin-slot-full-warning').textContent).toContain(
            'All arrival time slots are currently full.'
        );
    });

    it('recomputes summary metrics and teen card counts across Pacific midnight even when registrations array reference does not change', async () => {
        vi.useFakeTimers();
        // 2026-12-19 23:59:30 PST (UTC-8) -> 2026-12-20T07:59:30Z
        vi.setSystemTime(new Date('2026-12-20T07:59:30Z'));

        const sameArrayRef: HolidayRegistration[] = [
            {
                id: 'reg-midnight',
                ticketNumber: 12,
                eventYear: 2026,
                parentName: 'Midnight Family',
                phone: '650-555-0112',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                timeSlot: '09:00 AM - 09:20 AM',
                language: 'en',
                status: 'registered',
                groceryCards: 1,
                teenCards: 0,
                children: [
                    { id: 'c-bday', name: 'Birthday Teen', age: 12, birthdate: '2013-12-20', ageGroup: 'child' },
                ],
                createdAt: '2026-11-01T10:00:00Z',
                updatedAt: '2026-11-01T10:00:00Z',
            },
        ];

        useHolidayStore.setState({ registrations: sameArrayRef });
        render(<HolidayProgramSection />);

        expect(screen.getByText('(12y)')).toBeDefined();
        const teenCardHeading = screen.getByText('Teen 13+ Gift Cards').parentElement!;
        expect(teenCardHeading.textContent).toContain('0');

        await act(async () => {
            vi.advanceTimersByTime(60_000);
        });

        expect(screen.getByText('(13y)')).toBeDefined();
        expect(teenCardHeading.textContent).toContain('1');
    });

    it('defaults status filter to Registered / Waiting, removes families after check-in, and persists tab selection', async () => {
        const first = render(<HolidayProgramSection />);
        expect(screen.getByRole('button', { name: 'Registered / Waiting' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getAllByText('Example Parent A').length).toBeGreaterThan(0);
        expect(screen.queryAllByText('Example Parent B')).toHaveLength(0);

        act(() => {
            useHolidayStore.setState({
                registrations: [
                    { ...mockRegistrations[0], status: 'checked_in', checkedInAt: '2026-12-20T18:20:00Z' },
                    mockRegistrations[1],
                ],
            });
        });
        expect(screen.queryAllByText('Example Parent A')).toHaveLength(0);

        fireEvent.click(screen.getByRole('button', { name: 'Checked In' }));
        expect(window.localStorage.getItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY)).toBe('checked_in');
        expect(screen.getAllByText('Example Parent A').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Example Parent B').length).toBeGreaterThan(0);
        first.unmount();

        const reloaded = render(<HolidayProgramSection />);
        expect(screen.getByRole('button', { name: 'Checked In' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getAllByText('Example Parent B').length).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        expect(window.localStorage.getItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY)).toBe('all');
        reloaded.unmount();

        render(<HolidayProgramSection />);
        expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('paginates a full 240-family roster to 50 rows per page, resets to page 1 on filter, and supports Show All', async () => {
        saveHolidayStatusFilter('all');
        const { HOLIDAY_TIME_SLOTS, MAX_PARENTS_PER_HOLIDAY_SLOT } = await import('@/lib/holiday/constants');
        const fullRoster: HolidayRegistration[] = HOLIDAY_TIME_SLOTS.flatMap((slot, sIdx) =>
            Array.from({ length: MAX_PARENTS_PER_HOLIDAY_SLOT }, (_, idx) => {
                const ticketNumber = sIdx * MAX_PARENTS_PER_HOLIDAY_SLOT + idx + 1;
                return {
                    ...mockRegistrations[0],
                    id: `roster-${ticketNumber}`,
                    ticketNumber,
                    parentName: `Family ${ticketNumber}`,
                    timeSlot: slot.id,
                    status: ticketNumber % 3 === 0 ? ('checked_in' as const) : ('registered' as const),
                };
            })
        );
        useHolidayStore.setState({ registrations: fullRoster });

        const { container } = render(<HolidayProgramSection />);

        // Only 50 desktop rows mounted initially (not 240, and zero mobile cards)
        expect(container.querySelectorAll('tbody tr')).toHaveLength(50);
        expect(container.querySelectorAll('[data-testid^="mobile-reg-card-"]')).toHaveLength(0);
        expect(screen.getByTestId('holiday-roster-pagination').textContent).toContain(
            'Showing 1–50 of 240 families'
        );
        expect(container.querySelector('tbody tr td')?.textContent).toContain('#240');

        // Navigate to page 2 -> tickets #190 down to #141
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByTestId('holiday-roster-pagination').textContent).toContain(
            'Showing 51–100 of 240 families'
        );
        expect(container.querySelector('tbody tr td')?.textContent).toContain('#190');

        // Filtering resets back to page 1 automatically
        fireEvent.change(screen.getByPlaceholderText(/Search by ticket #/i), {
            target: { value: 'Family 12' },
        });
        expect(screen.queryByTestId('holiday-roster-pagination')).toBeNull();
        expect(container.querySelectorAll('tbody tr').length).toBeGreaterThan(0);

        // Clearing search returns to page 1; Show All mounts all 240 rows on demand
        fireEvent.change(screen.getByPlaceholderText(/Search by ticket #/i), {
            target: { value: '' },
        });
        expect(screen.getByTestId('holiday-roster-pagination').textContent).toContain(
            'Showing 1–50 of 240 families'
        );
        fireEvent.click(screen.getByRole('button', { name: /Show All \(240\)/i }));
        expect(container.querySelectorAll('tbody tr')).toHaveLength(240);
    });
});


describe('age display parity (desktop + mobile)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setViewportWidth(1280);
        useHolidayStore.setState({
            registrations: [
                {
                    id: 'reg-age',
                    ticketNumber: 9,
                    eventYear: 2026,
                    parentName: 'Age Family',
                    phone: '650-555-0199',
                    city: 'Mountain View',
                    housingStatus: 'house_apartment',
                    incomeRange: '0_40k',
                    timeSlot: '09:00 AM - 09:20 AM',
                    language: 'en',
                    status: 'registered',
                    groceryCards: 1,
                    teenCards: 0,
                    createdAt: '2026-11-01T10:00:00Z',
                    updatedAt: '2026-11-01T10:00:00Z',
                    children: [
                        { id: 'older', name: 'Older Kid', age: 12, ageGroup: 'child' },
                        { id: 'infant', name: 'Baby', age: 0, ageGroup: 'infant' },
                    ],
                },
            ],
            isLoading: false,
            isLoaded: true,
            selectedSlotFilter: null,
            searchQuery: '',
            statusFilter: 'all',
            ensureLoaded: vi.fn().mockResolvedValue(undefined),
            loadFromSupabase: vi.fn().mockResolvedValue(undefined),
            checkInRegistration: vi.fn().mockResolvedValue(true),
            undoCheckIn: vi.fn().mockResolvedValue(true),
        });
    });

    it('renders the same age on desktop and mobile while only mounting the active breakpoint', async () => {
        const { container } = render(<HolidayProgramSection />);
        await waitFor(() => expect(screen.getAllByText('Age Family').length).toBeGreaterThan(0));

        // Desktop viewport: only desktop table mounts
        expect(container.querySelector('table')).not.toBeNull();
        expect(container.querySelector('[data-testid^="mobile-reg-card-"]')).toBeNull();
        expect(screen.getAllByText('(12y)').length).toBe(1);
        expect(screen.getAllByText('(0y)').length).toBe(1);

        // Mobile viewport: only mobile cards mount with matching resolved ages
        act(() => {
            setViewportWidth(375);
        });
        expect(container.querySelector('table')).toBeNull();
        expect(screen.getByTestId('mobile-reg-card-9')).toBeDefined();
        expect(screen.getAllByText('(12y)').length).toBe(1);
        expect(screen.getAllByText('(0y)').length).toBe(1);
    });

    it('resolves birthdate-backed ages in Edit Registration and Check-In modals when stored age is 0', async () => {
        const updateSpy = vi.fn().mockResolvedValue(null);
        const currentYear = new Date().getFullYear();
        const bday15 = `${currentYear - 15}-01-01`;
        const bday13 = `${currentYear - 13}-01-01`;
        const bday8 = `${currentYear - 8}-01-01`;
        const bday6 = `${currentYear - 6}-01-01`;

        useHolidayStore.setState({
            updateFamilyRegistration: updateSpy,
            registrations: [
                {
                    id: 'reg-ticket-9',
                    ticketNumber: 9,
                    eventYear: currentYear,
                    parentName: 'Sample Parent',
                    phone: '(650) 555-0109',
                    city: 'Mountain View',
                    housingStatus: 'house_apartment',
                    incomeRange: '0_40k',
                    timeSlot: '09:00 AM - 09:20 AM',
                    language: 'es',
                    status: 'registered',
                    groceryCards: 1,
                    teenCards: 0,
                    createdAt: '2026-11-01T10:00:00Z',
                    updatedAt: '2026-11-01T10:00:00Z',
                    children: [
                        { id: 'kid-1', name: 'Sample Teen', age: 0, birthdate: bday15, ageGroup: 'infant' },
                        { id: 'kid-2', name: 'Sample Preteen', age: 0, birthdate: bday13, ageGroup: 'infant' },
                        { id: 'kid-3', name: 'Sample Child', age: 0, birthdate: bday8, ageGroup: 'infant' },
                    ],
                },
            ],
        });

        render(<HolidayProgramSection />);

        // Edit Registration modal must prefill resolved ages (15, 13, 8), never 0, and auto-calculate added children
        fireEvent.click(screen.getAllByTitle(/Edit registration/i)[0]);
        await waitFor(() => expect(screen.getByText('Edit Registration')).toBeDefined());

        const ageInputs = screen.getAllByPlaceholderText('Age') as HTMLInputElement[];
        expect(ageInputs.map((el) => el.value)).toEqual(['15', '13', '8']);
        expect(ageInputs.every((el) => el.readOnly)).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: /\+ Add Child/i }));
        const updatedAgeInputs = screen.getAllByPlaceholderText('Age') as HTMLInputElement[];
        expect(updatedAgeInputs[3].value).toBe('');

        fireEvent.change(screen.getAllByPlaceholderText('Child Name')[3], {
            target: { value: 'Sample Kid' },
        });
        fireEvent.change(screen.getByLabelText('Child 4 birthdate'), {
            target: { value: bday6 },
        });
        expect((screen.getAllByPlaceholderText('Age')[3] as HTMLInputElement).value).toBe('6');

        fireEvent.submit(screen.getByRole('button', { name: /Save Changes/i }).closest('form')!);
        await waitFor(() => {
            expect(updateSpy).toHaveBeenCalledWith(
                'reg-ticket-9',
                expect.objectContaining({
                    children: [
                        expect.objectContaining({ name: 'Sample Teen', age: 15, birthdate: bday15 }),
                        expect.objectContaining({ name: 'Sample Preteen', age: 13, birthdate: bday13 }),
                        expect.objectContaining({ name: 'Sample Child', age: 8, birthdate: bday8 }),
                        expect.objectContaining({ name: 'Sample Kid', age: 6, birthdate: bday6 }),
                    ],
                })
            );
        });

        fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

        // Check-In modal must also show resolved ages, age groups, and 1 Teen 14+ card
        fireEvent.click(screen.getAllByRole('button', { name: /^Check In$/i })[0]);
        await waitFor(() => expect(screen.getByText('Event Day Check-In')).toBeDefined());

        expect(screen.getByText('Age 15')).toBeDefined();
        expect(screen.getByText('Teen (15)')).toBeDefined();
        expect(screen.getByText('Age 13')).toBeDefined();
        expect(screen.getByText('Teen (13)')).toBeDefined();
        expect(screen.getByText('Age 8')).toBeDefined();
        // 'Child (5-12)' appears in both the summary breakdown bar and the check-in modal row
        expect(screen.getAllByText('Child (5-12)').length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByText('Age 0')).toBeNull();
        expect(screen.getByText(/Eligible: 1 Grocery \(\$50\) · 3 Teen \(\$25\)/i)).toBeVisible();
        expect((screen.getByLabelText(/Grocery Cards/i) as HTMLInputElement).value).toBe('1');
        expect((screen.getByLabelText(/Teen 13\+ Cards/i) as HTMLInputElement).value).toBe('3');
    });

    it('flags suspicious same-year birthdates with a reason, filters via Flagged button, and never blocks saving', async () => {
        const updateSpy = vi.fn().mockResolvedValue(mockRegistrations[0]);
        const currentYear = new Date().getFullYear();

        useHolidayStore.setState({
            updateFamilyRegistration: updateSpy,
            registrations: [
                ...mockRegistrations,
                {
                    id: 'reg-ticket-139',
                    ticketNumber: 139,
                    eventYear: currentYear,
                    parentName: 'Flagged Example',
                    phone: '(650) 555-0139',
                    city: 'Mountain View',
                    housingStatus: 'house_apartment',
                    incomeRange: '0_40k',
                    timeSlot: '11:40 AM - 12:00 PM',
                    language: 'es',
                    status: 'registered',
                    groceryCards: 1,
                    teenCards: 1,
                    createdAt: '2026-11-01T10:00:00Z',
                    updatedAt: '2026-11-01T10:00:00Z',
                    children: [
                        { id: 'n1', name: 'Nora Example', age: 0, birthdate: `${currentYear}-02-16`, ageGroup: 'infant' },
                        { id: 'j1', name: 'Clara Example', age: 12, birthdate: '2014-03-26', ageGroup: 'child' },
                        { id: 'g1', name: 'Diego Example', age: 14, birthdate: '2012-04-10', ageGroup: 'teen_14' },
                        { id: 'e1', name: 'Leo Example', age: 0, birthdate: `${currentYear}-01-01`, ageGroup: 'infant' },
                    ],
                },
            ],
        });

        render(<HolidayProgramSection />);

        // Flagged filter button shows count (1) and filters down to only the suspicious ticket
        const flaggedBtn = screen.getByRole('button', { name: /Flagged \(1\)/i });
        expect(flaggedBtn.getAttribute('aria-pressed')).toBe('false');

        fireEvent.click(flaggedBtn);
        expect(flaggedBtn.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getAllByText('Flagged Example').length).toBeGreaterThan(0);
        expect(screen.queryAllByText('Example Parent A').length).toBe(0);

        // Visible reason is rendered in the active view
        expect(
            screen.getAllByText(new RegExp(`Nora Example.*Leo Example.*likely current-year typo`, 'i')).length
        ).toBeGreaterThanOrEqual(1);

        // Edit Registration modal displays the non-blocking reason banner AND still allows saving without changes
        fireEvent.click(screen.getAllByTitle(/Edit registration/i)[0]);
        await waitFor(() => expect(screen.getByText('Edit Registration')).toBeDefined());

        expect(
            screen.getByText(/Possible birthdate \/ age issue \(review only — will not block saving\)/i)
        ).toBeDefined();

        fireEvent.submit(screen.getByRole('button', { name: /Save Changes/i }).closest('form')!);
        await waitFor(() => {
            expect(updateSpy).toHaveBeenCalledWith('reg-ticket-139', expect.objectContaining({
                parentName: 'Flagged Example',
            }));
        });
    });

    it('defaults waitlist check-in to 0 grocery and 0 teen cards and counts them only when entered at the GC table', async () => {
        const checkInSpy = vi.fn().mockImplementation(async (_id, data) => ({
            status: 'checked_in',
            checkedInAt: '2026-12-20T19:00:00Z',
            checkedInBy: 'Staff',
            groceryCards: data.groceryCards,
            teenCards: data.teenCards,
            recordedCardCount: data.cardNumbers ? data.cardNumbers.grocery.length + data.cardNumbers.teen.length : 0,
            notes: data.notes,
            updatedAt: '2026-12-20T19:00:01Z',
        }));
        const waitlistedReg: HolidayRegistration = {
            ...mockRegistrations[0],
            id: 'waitlist-teen',
            ticketNumber: 241,
            parentName: 'Waitlist Teen Family',
            timeSlot: 'Waitlist',
            status: 'waitlisted',
            groceryCards: 0,
            teenCards: 0,
            children: [{ id: 'wt1', name: 'Alex', age: 16, ageGroup: 'teen_16_18', school: 'MVHS' }],
        };
        useHolidayStore.setState({
            registrations: [waitlistedReg],
            checkInRegistration: checkInSpy,
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /^Waitlist$/i }));
        expect(screen.getAllByText('No GC guaranteed').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: /^Check In$/i }));
        expect(screen.getByText(/Waitlist families are not guaranteed gift cards/i)).toBeVisible();
        expect(screen.getByLabelText('Grocery Cards')).toHaveValue('0');
        expect(screen.getByLabelText('Teen 13+ Cards')).toHaveValue('0');

        fireEvent.click(screen.getByRole('button', { name: 'Complete Check-In' }));
        await waitFor(() => {
            expect(checkInSpy).toHaveBeenCalledWith('waitlist-teen', expect.objectContaining({
                groceryCards: 0,
                teenCards: 0,
                cardNumbers: { grocery: [], teen: [] },
            }));
        });
        expect(screen.getByTestId('holiday-grocery-cards-card').textContent).toContain('0 Handed Out');
        expect(screen.getByTestId('holiday-teen-cards-card').textContent).toContain('0 Handed Out');

        useHolidayStore.setState({
            registrations: [{
                ...waitlistedReg,
                status: 'checked_in',
                updatedAt: '2026-12-20T19:00:01Z',
            }],
        });
        fireEvent.click(screen.getByRole('button', { name: /^Registrations$/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Checked In' }));
        expect(screen.getAllByText('No GC').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #241'));
        fireEvent.change(screen.getByLabelText('Grocery Cards'), { target: { value: '1' } });
        fireEvent.click(screen.getByRole('group', { name: 'Grocery card 1 store ($50)' }).querySelector('button:nth-child(3)')!);
        fireEvent.change(screen.getByLabelText('Grocery card 1'), { target: { value: '009911' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
        await waitFor(() => {
            expect(checkInSpy).toHaveBeenLastCalledWith('waitlist-teen', expect.objectContaining({
                editing: true,
                groceryCards: 1,
                teenCards: 0,
                cardNumbers: { grocery: ['009911'], teen: [], brands: { grocery: ['safeway'], teen: [] } },
            }));
        });
    });

    it('exports 0 grocery and 0 teen cards for waitlisted families in CSV', () => {
        const originalBlob = global.Blob;
        const originalCreateObjectUrl = global.URL.createObjectURL;
        let capturedCsv = '';
        global.Blob = class extends originalBlob {
            constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
                super(parts, options);
                capturedCsv = (parts ?? []).join('');
            }
        } as typeof Blob;
        global.URL.createObjectURL = vi.fn(() => 'blob:holiday-waitlist-export');

        const originalCreateElement = Document.prototype.createElement.bind(document);
        const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
            const element = originalCreateElement(tag);
            if (tag === 'a') {
                Object.defineProperty(element, 'click', { value: vi.fn(), writable: true });
            }
            return element;
        });

        useHolidayStore.setState({
            registrations: [
                ...mockRegistrations,
                {
                    ...mockRegistrations[0],
                    id: 'waitlist-csv',
                    ticketNumber: 241,
                    timeSlot: 'Waitlist',
                    status: 'waitlisted',
                    groceryCards: 1,
                    teenCards: 1,
                },
            ],
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));

        const [headerRow, ...dataRows] = capturedCsv.split('\n');
        const headers = splitCsvRow(headerRow);
        const waitlistRow = dataRows.find((row) => row.startsWith('241,'));
        expect(waitlistRow).toBeDefined();
        const cols = splitCsvRow(waitlistRow!);
        expect(cols[headers.indexOf('Grocery Card')]).toBe('0');
        expect(cols[headers.indexOf('Teen 13+ Cards')]).toBe('0');

        createElementSpy.mockRestore();
        global.Blob = originalBlob;
        global.URL.createObjectURL = originalCreateObjectUrl;
    });

    it('flags over-limit checked-in families, switches filter to show them, ignores waitlist with 1 grocery card, and populates GC Audit CSV column', () => {
        saveHolidayStatusFilter('registered');
        const originalBlob = global.Blob;
        const originalCreateObjectUrl = global.URL.createObjectURL;
        let capturedCsv = '';
        global.Blob = class extends originalBlob {
            constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
                super(parts, options);
                capturedCsv = (parts ?? []).join('');
            }
        } as typeof Blob;
        global.URL.createObjectURL = vi.fn(() => 'blob:holiday-audit-export');

        const originalCreateElement = Document.prototype.createElement.bind(document);
        const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
            const element = originalCreateElement(tag);
            if (tag === 'a') {
                Object.defineProperty(element, 'click', { value: vi.fn(), writable: true });
            }
            return element;
        });

        try {
            useHolidayStore.setState({
                registrations: [
                    ...mockRegistrations,
                    {
                        ...mockRegistrations[0],
                        id: 'reg-over-225',
                        ticketNumber: 225,
                        parentName: 'Audit Over Family',
                        status: 'checked_in',
                        groceryCards: 2,
                        teenCards: 0,
                        giftCards: [
                            { kind: 'grocery', brand: 'walmart', amount: 50 },
                            { kind: 'grocery', brand: 'safeway', amount: 50 },
                        ],
                        children: [
                            { id: 'c225', name: 'Kid 225', birthdate: '2018-05-01', age: 8, ageGroup: 'child' },
                        ],
                        checkedInAt: '2026-12-20T18:00:00Z',
                    },
                    {
                        ...mockRegistrations[0],
                        id: 'reg-waitlist-1g',
                        ticketNumber: 241,
                        parentName: 'Waitlist One Card',
                        timeSlot: 'Waitlist',
                        status: 'checked_in',
                        groceryCards: 1,
                        teenCards: 0,
                        giftCards: [
                            { kind: 'grocery', brand: 'walmart', amount: 50 },
                        ],
                        children: [
                            { id: 'c241', name: 'Kid 241', birthdate: '2018-05-01', age: 8, ageGroup: 'child' },
                        ],
                        checkedInAt: '2026-12-20T18:00:00Z',
                    },
                ],
            });

            render(<HolidayProgramSection />);

            const overBtn = screen.getByRole('button', { name: /Over GC \(1\)/i });
            expect(overBtn).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(overBtn);
            expect(overBtn).toHaveAttribute('aria-pressed', 'true');
            expect(screen.getAllByText('Audit Over Family').length).toBeGreaterThan(0);
            expect(screen.queryAllByText('Waitlist One Card')).toHaveLength(0);
            expect(screen.getAllByText('Over GC (+1)').length).toBeGreaterThan(0);
            expect(screen.getAllByText('Over GC limit: received 2 Grocery (eligible 1)').length).toBeGreaterThan(0);

            fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
            const [headerRow, ...dataRows] = capturedCsv.split('\n');
            const headers = splitCsvRow(headerRow);
            const auditIndex = headers.indexOf('GC Audit');
            expect(auditIndex).toBeGreaterThan(-1);
            const overRow = dataRows.find((row) => row.startsWith('225,'));
            const waitlistRow = dataRows.find((row) => row.startsWith('241,'));
            expect(splitCsvRow(overRow!)[auditIndex]).toBe('Over GC limit: received 2 Grocery (eligible 1)');
            expect(splitCsvRow(waitlistRow!)[auditIndex]).toBe('');
        } finally {
            createElementSpy.mockRestore();
            global.Blob = originalBlob;
            global.URL.createObjectURL = originalCreateObjectUrl;
        }
    });

    it('lets staff mark a checked-in family with fewer gift cards complete from the roster or modal', async () => {
        saveHolidayStatusFilter('checked_in');
        const setCardsCompletedSpy = vi.fn().mockResolvedValue(true);
        const checkInSpy = vi.fn().mockResolvedValue({ status: 'checked_in', updatedAt: '2026-12-20T18:05:00Z' });
        const partialFamily: HolidayRegistration = {
            ...mockRegistrations[0],
            id: 'reg-partial-162',
            ticketNumber: 162,
            parentName: 'Partial Card Family',
            status: 'checked_in',
            checkedInAt: '2026-12-20T18:00:00Z',
            groceryCards: 1,
            teenCards: 1,
            recordedCardCount: 2,
            cardsCompleted: false,
            updatedAt: '2026-12-20T18:00:00Z',
            children: [
                { id: 'c162-1', name: 'Teen 15', birthdate: '2011-05-01', age: 15, ageGroup: 'teen_15' },
                { id: 'c162-2', name: 'Child 8', birthdate: '2018-05-01', age: 8, ageGroup: 'child' },
            ],
        };
        const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async () => Response.json({
            records: [{
                id: 'reg-partial-162',
                ticketNumber: 162,
                parentName: 'Partial Card Family',
                updatedAt: '2026-12-20T18:00:00Z',
                groceryCards: 1,
                teenCards: 1,
                cardNumbers: { grocery: ['001122'], teen: ['003344'] },
            }],
        }));

        try {
            useHolidayStore.setState({
                registrations: [partialFamily],
                setCardsCompleted: setCardsCompletedSpy,
                checkInRegistration: checkInSpy,
            });
            render(<HolidayProgramSection />);

            expect(screen.getByText('2/3 numbers recorded')).toBeVisible();
            fireEvent.click(screen.getByRole('button', { name: 'Mark Ticket #162 complete' }));
            await waitFor(() => {
                expect(setCardsCompletedSpy).toHaveBeenCalledWith('reg-partial-162', true, '2026-12-20T18:00:00Z');
            });

            fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #162'));
            await screen.findByDisplayValue('001122');
            const checkbox = screen.getByRole('checkbox', { name: /Mark complete/i });
            expect(checkbox).not.toBeChecked();
            fireEvent.click(checkbox);
            fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
            await waitFor(() => {
                expect(checkInSpy).toHaveBeenCalledWith('reg-partial-162', expect.objectContaining({
                    editing: true,
                    cardsCompleted: true,
                }));
            });

            act(() => {
                useHolidayStore.setState({
                    registrations: [{ ...partialFamily, cardsCompleted: true }],
                });
            });
            expect(screen.queryByText('Partial Card Family')).toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
            expect(screen.getByText('2/3 numbers recorded · Marked complete')).toBeVisible();

            fireEvent.click(screen.getByLabelText('Edit cards or notes for Ticket #162'));
            await screen.findByDisplayValue('001122');
            const reopenCheckbox = screen.getByRole('checkbox', { name: /Mark complete/i });
            expect(reopenCheckbox).toBeChecked();
            fireEvent.click(reopenCheckbox);
            fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
            await waitFor(() => {
                expect(checkInSpy).toHaveBeenLastCalledWith('reg-partial-162', expect.objectContaining({
                    editing: true,
                    cardsCompleted: false,
                }));
            });
        } finally {
            fetchSpy.mockRestore();
        }
    });

    it('switches to the staff Event Report tab and returns to Registrations', () => {
        saveHolidayStatusFilter('registered');
        useHolidayStore.setState({
            registrations: [
                {
                    ...mockRegistrations[0],
                    status: 'checked_in',
                    checkedInAt: '2026-12-20T18:00:00Z',
                    updatedAt: '2026-12-20T18:15:00Z',
                    recordedCardCount: 1,
                },
            ],
        });

        render(<HolidayProgramSection />);
        fireEvent.click(screen.getByRole('button', { name: /Event Report/i }));
        expect(screen.getByTestId('holiday-event-analytics-staff')).toBeInTheDocument();
        expect(screen.getByText('Event Operations & Timing Analytics')).toBeInTheDocument();
        expect(screen.queryByPlaceholderText(/Search by ticket #/i)).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Registrations' }));
        expect(screen.queryByTestId('holiday-event-analytics-staff')).toBeNull();
        expect(screen.getByPlaceholderText(/Search by ticket #/i)).toBeInTheDocument();
    });

    it('shows Needs Review filter, fraud callout actions, and check-in verification banner', async () => {
        saveHolidayStatusFilter('registered');
        const reviewSpy = vi.fn().mockResolvedValue(true);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const flaggedReg: HolidayRegistration = {
            ...mockRegistrations[0],
            id: 'reg-fraud-1',
            ticketNumber: 99,
            parentName: 'Flagged Parent',
            reviewStatus: 'needs_review',
            fraudFlags: [
                {
                    code: 'prior_year_birthdate_mismatch',
                    severity: 'high',
                    message: 'Teen Sample birthdate (04/10/2011) does not match 2026 record (04/10/2016).',
                },
            ],
        };
        useHolidayStore.setState({
            registrations: [flaggedReg, mockRegistrations[1]],
            reviewRegistration: reviewSpy,
        });

        try {
            render(<HolidayProgramSection />);

            const needsReviewBtn = screen.getByRole('button', { name: /Needs Review \(1\)/i });
            fireEvent.click(needsReviewBtn);
            expect(screen.getByText('Flagged Parent')).toBeVisible();
            expect(screen.queryByText('Example Parent B')).toBeNull();
            expect(screen.getByText(/does not match 2026 record/i)).toBeVisible();

            fireEvent.click(screen.getByRole('button', { name: 'Approve Ticket #99' }));
            await waitFor(() => {
                expect(reviewSpy).toHaveBeenCalledWith('reg-fraud-1', 'approve');
            });

            fireEvent.click(screen.getByRole('button', { name: 'Cancel Ticket #99' }));
            await waitFor(() => {
                expect(confirmSpy).toHaveBeenCalled();
                expect(reviewSpy).toHaveBeenCalledWith('reg-fraud-1', 'cancel');
            });

            const checkInButton = screen.getByRole('button', { name: 'Check In' });
            expect(checkInButton).toBeDisabled();
            expect(checkInButton).toHaveAttribute(
                'title',
                expect.stringMatching(/approve or cancel this registration before checking in/i)
            );
            fireEvent.click(checkInButton);
            expect(screen.queryByText('Verification Required Before Distribution')).toBeNull();
        } finally {
            confirmSpy.mockRestore();
        }
    });
});
