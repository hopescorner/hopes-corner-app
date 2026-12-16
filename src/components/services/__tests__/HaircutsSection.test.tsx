import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { HaircutsSection } from '../HaircutsSection';

const addHaircutRecordMock = vi.fn();
const updateHaircutStatusMock = vi.fn();
const moveHaircutSlotMock = vi.fn();
const updateHaircutNotesMock = vi.fn();
const cancelMultipleHaircutsMock = vi.fn();
const deleteHaircutRecordMock = vi.fn();
const patchHaircutMediaFlagsMock = vi.fn();

const mockHaircutRecords: any[] = [];

vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({ data: { user: { role: 'admin' } } })),
}));

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: vi.fn(() => '2026-12-16'),
    pacificDateStringFrom: vi.fn((value: string) => {
        if (!value) return '2026-12-16';
        return value.split('T')[0];
    }),
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: vi.fn(() => ({
        haircutRecords: mockHaircutRecords,
        addHaircutRecord: addHaircutRecordMock,
        updateHaircutStatus: updateHaircutStatusMock,
        moveHaircutSlot: moveHaircutSlotMock,
        updateHaircutNotes: updateHaircutNotesMock,
        cancelMultipleHaircuts: cancelMultipleHaircutsMock,
        deleteHaircutRecord: deleteHaircutRecordMock,
        patchHaircutMediaFlags: patchHaircutMediaFlagsMock,
    })),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn(() => ({
        guests: [
            { id: 'g1', preferredName: 'Jane', name: 'Jane Doe' },
            { id: 'g2', preferredName: 'Victor', name: 'Victor Vega' },
            { id: 'g3', preferredName: 'Maya', name: 'Maya Lin' },
        ],
    })),
}));

vi.mock('../HaircutMediaModal', () => ({
    HaircutMediaModal: ({ isOpen, guestName }: { isOpen: boolean; guestName: string }) =>
        isOpen ? <div data-testid="haircut-media-modal">Media Modal for {guestName}</div> : null,
}));

describe('HaircutsSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        mockHaircutRecords.length = 0;
        addHaircutRecordMock.mockResolvedValue({ id: 'hc-new' });
        updateHaircutStatusMock.mockResolvedValue(true);
        moveHaircutSlotMock.mockResolvedValue([]);
        updateHaircutNotesMock.mockResolvedValue(true);
        cancelMultipleHaircutsMock.mockResolvedValue(true);
        deleteHaircutRecordMock.mockResolvedValue(undefined);
    });

    it('renders the revamped haircut schedule board and metrics', () => {
        render(<HaircutsSection />);

        expect(screen.getByText('Haircut Schedule')).toBeDefined();
        expect(screen.getByText('Live sync')).toBeDefined();
        expect(screen.getByText('Stylist 1')).toBeDefined();
        expect(screen.getByText('Stylist 4')).toBeDefined();
        expect(screen.getByRole('button', { name: /Add Guest/i })).toBeDefined();
    });

    it('opens quick-add modal from an open slot cell and assigns a guest', async () => {
        render(<HaircutsSection />);

        fireEvent.click(screen.getByRole('button', { name: 'Assign Stylist 2 at 9:30 AM' }));

        expect(screen.getByText('Assign 9:30 AM · Stylist 2')).toBeDefined();
        fireEvent.click(screen.getByRole('button', { name: /Jane/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Assign Haircut' }));

        await waitFor(() => {
            expect(addHaircutRecordMock).toHaveBeenCalledWith('g1', {
                serviceDate: '2026-12-16',
                slotTime: '09:30',
                stylistName: 'Stylist 2',
                status: 'assigned',
                notes: undefined,
            });
        });
    });

    it('supports status progression from assigned to waiting to done and cancelling slots', async () => {
        mockHaircutRecords.push({
            id: 'hc-1',
            guestId: 'g1',
            date: '2026-12-16T16:00:00Z',
            dateKey: '2026-12-16',
            serviceDate: '2026-12-16',
            slotTime: '08:00',
            stylistName: 'Stylist 1',
            status: 'assigned',
            type: 'haircut',
        });

        render(<HaircutsSection />);

        fireEvent.click(screen.getByRole('button', { name: /Check In/i }));
        await waitFor(() => {
            expect(updateHaircutStatusMock).toHaveBeenCalledWith('hc-1', 'waiting');
        });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel Jane haircut' }));
        await waitFor(() => {
            expect(updateHaircutStatusMock).toHaveBeenCalledWith('hc-1', 'cancelled');
        });
    });

    it('frees cancelled slots so a new guest can be assigned and allows re-booking', async () => {
        mockHaircutRecords.push({
            id: 'hc-cancelled',
            guestId: 'g1',
            date: '2026-12-16T16:00:00Z',
            dateKey: '2026-12-16',
            serviceDate: '2026-12-16',
            slotTime: '08:00',
            stylistName: 'Stylist 1',
            status: 'cancelled',
            type: 'haircut',
        });

        render(<HaircutsSection />);

        // Slot 08:00 Stylist 1 is open again
        expect(screen.getByRole('button', { name: 'Assign Stylist 1 at 8:00 AM' })).toBeDefined();

        // Expand cancelled tray and click Re-book
        fireEvent.click(screen.getByRole('button', { name: /Cancelled & No-Show \(1\)/i }));
        fireEvent.click(screen.getByRole('button', { name: /Re-book/i }));

        await waitFor(() => {
            expect(addHaircutRecordMock).toHaveBeenCalledWith('g1', {
                serviceDate: '2026-12-16',
                slotTime: '08:00',
                stylistName: 'Stylist 1',
                status: 'assigned',
            });
        });
    });

    it('supports moving a guest to an open slot and swapping two scheduled guests', async () => {
        mockHaircutRecords.push(
            {
                id: 'hc-1',
                guestId: 'g1',
                date: '2026-12-16T16:00:00Z',
                dateKey: '2026-12-16',
                serviceDate: '2026-12-16',
                slotTime: '08:00',
                stylistName: 'Stylist 1',
                status: 'assigned',
                type: 'haircut',
            },
            {
                id: 'hc-2',
                guestId: 'g2',
                date: '2026-12-16T16:00:00Z',
                dateKey: '2026-12-16',
                serviceDate: '2026-12-16',
                slotTime: '08:15',
                stylistName: 'Stylist 2',
                status: 'waiting',
                type: 'haircut',
            },
        );

        render(<HaircutsSection />);

        fireEvent.click(screen.getByRole('button', { name: 'Move Jane' }));
        expect(screen.getByText(/Moving/i)).toBeDefined();

        fireEvent.click(screen.getByRole('button', { name: /Swap with Victor/i }));

        await waitFor(() => {
            expect(moveHaircutSlotMock).toHaveBeenCalledWith('hc-1', {
                slotTime: '08:15',
                stylistName: 'Stylist 2',
                allowSwap: true,
                nextStatus: null,
            });
        });
    });

    it('seats unscheduled waiting queue guests into the next open slot and opens optional photo waiver modal', async () => {
        mockHaircutRecords.push({
            id: 'hc-wait',
            guestId: 'g3',
            date: '2026-12-16T16:00:00Z',
            dateKey: '2026-12-16',
            serviceDate: '2026-12-16',
            status: 'waiting',
            type: 'haircut',
        });

        render(<HaircutsSection />);

        expect(screen.getByText(/Waiting \/ Walk-in Queue \(1\)/i)).toBeDefined();

        fireEvent.click(screen.getByRole('button', { name: 'Photo waiver and photos for Maya' }));
        expect(screen.getByTestId('haircut-media-modal')).toBeDefined();

        fireEvent.click(screen.getByRole('button', { name: /Assign 8:00 AM/i }));
        await waitFor(() => {
            expect(moveHaircutSlotMock).toHaveBeenCalledWith('hc-wait', {
                slotTime: '08:00',
                stylistName: 'Stylist 1',
                allowSwap: true,
                nextStatus: 'waiting',
            });
        });
    });

    it('switches to Queue & List view and shows status filters and notes', () => {
        mockHaircutRecords.push({
            id: 'hc-1',
            guestId: 'g1',
            date: '2026-12-16T16:00:00Z',
            dateKey: '2026-12-16',
            serviceDate: '2026-12-16',
            slotTime: '08:00',
            stylistName: 'Stylist 1',
            status: 'done',
            photoWaiverSignedAt: '2026-12-16T16:10:00Z',
            beforePhotoCaptured: true,
            afterPhotoCaptured: true,
            type: 'haircut',
        });

        render(<HaircutsSection />);

        fireEvent.click(screen.getByRole('button', { name: /Queue & List/i }));
        expect(screen.getByText('2/2')).toBeDefined();
        expect(screen.getByRole('button', { name: /Waiver & Photos/i })).toBeDefined();
    });

    it('lets staff jump to older haircut days via Past Haircut Days and browse Photos & Waivers', async () => {
        mockHaircutRecords.push({
            id: 'hc-old',
            guestId: 'g1',
            date: '2026-09-15T16:00:00Z',
            dateKey: '2026-09-15',
            serviceDate: '2026-09-15',
            slotTime: '08:30',
            stylistName: 'Stylist 2',
            status: 'done',
            photoWaiverSignedAt: '2026-09-15T16:15:00Z',
            beforePhotoCaptured: true,
            afterPhotoCaptured: true,
            type: 'haircut',
        });

        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                items: [],
                total: 0,
                hasMore: false,
                dates: [],
            }),
        }) as any;

        render(<HaircutsSection />);

        const pastDaysSelect = screen.getByLabelText('Past haircut days');
        fireEvent.change(pastDaysSelect, { target: { value: '2026-09-15' } });

        await waitFor(() => {
            expect(screen.getByText(/Viewing historical haircut schedule:/i)).toBeDefined();
            expect(screen.getByText('Jane')).toBeDefined();
        });

        fireEvent.click(screen.getByRole('button', { name: /Photos & Waivers/i }));
        await waitFor(() => {
            expect(screen.getByText('Haircut Photos & Waivers')).toBeDefined();
            expect(screen.getByLabelText('Filter photos by haircut day')).toBeDefined();
        });
    });
});
