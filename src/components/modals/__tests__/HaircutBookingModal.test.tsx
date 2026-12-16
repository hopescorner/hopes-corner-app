import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { HaircutBookingModal } from '../HaircutBookingModal';

const mockSetHaircutPickerGuest = vi.fn();
const mockAddHaircutRecord = vi.fn();
const mockLoadFromSupabase = vi.fn().mockResolvedValue(undefined);
const mockAddAction = vi.fn();

const mockState = {
    haircutPickerGuest: { id: 'g2', preferredName: 'Victor', name: 'Victor V' } as any,
    haircutPickerDate: '2026-12-16',
    haircutRecords: [
        {
            id: 'hc-1',
            guestId: 'g1',
            serviceDate: '2026-12-16',
            dateKey: '2026-12-16',
            date: '2026-12-16T16:00:00Z',
            slotTime: '08:00',
            stylistName: 'Stylist 1',
            status: 'assigned',
            type: 'haircut',
        },
    ] as any[],
};

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => '2026-12-16',
    pacificDateStringFrom: (v: string) => v.split('T')[0],
}));

vi.mock('@/stores/useModalStore', () => ({
    useModalStore: vi.fn(() => ({
        haircutPickerGuest: mockState.haircutPickerGuest,
        haircutPickerDate: mockState.haircutPickerDate,
        setHaircutPickerGuest: mockSetHaircutPickerGuest,
    })),
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: vi.fn(() => ({
        haircutRecords: mockState.haircutRecords,
        addHaircutRecord: mockAddHaircutRecord,
        loadFromSupabase: mockLoadFromSupabase,
    })),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn(() => ({
        guests: [
            { id: 'g1', preferredName: 'Jane' },
            { id: 'g2', preferredName: 'Victor' },
        ],
    })),
}));

vi.mock('@/stores/useActionHistoryStore', () => ({
    useActionHistoryStore: vi.fn(() => ({
        addAction: mockAddAction,
    })),
}));

vi.mock('@/components/ui/ReminderIndicator', () => ({
    ServiceCardReminder: () => null,
}));

describe('HaircutBookingModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockState.haircutPickerGuest = { id: 'g2', preferredName: 'Victor', name: 'Victor V' };
        mockAddHaircutRecord.mockResolvedValue({
            id: 'hc-new',
            guestId: 'g2',
            serviceDate: '2026-12-16',
            slotTime: '08:00',
            stylistName: 'Stylist 2',
            status: 'assigned',
        });
    });

    it('books the next available slot in one click', async () => {
        render(<HaircutBookingModal />);

        const heroBtn = screen.getByRole('button', { name: /Book Next Available Slot/i });
        expect(heroBtn.textContent).toContain('8:00 AM · Stylist 2');

        fireEvent.click(heroBtn);

        await waitFor(() => {
            expect(mockAddHaircutRecord).toHaveBeenCalledWith('g2', {
                serviceDate: '2026-12-16',
                slotTime: '08:00',
                stylistName: 'Stylist 2',
                status: 'assigned',
            });
            expect(mockAddAction).toHaveBeenCalledWith('HAIRCUT_LOGGED', {
                recordId: 'hc-new',
                guestId: 'g2',
            });
            expect(mockSetHaircutPickerGuest).toHaveBeenCalledWith(null);
        });
    });

    it('supports adding a guest directly to the haircut waiting list', async () => {
        mockAddHaircutRecord.mockResolvedValueOnce({
            id: 'hc-wait',
            guestId: 'g2',
            serviceDate: '2026-12-16',
            status: 'waiting',
        });

        render(<HaircutBookingModal />);

        fireEvent.click(screen.getByRole('button', { name: /Waiting List/i }));

        await waitFor(() => {
            expect(mockAddHaircutRecord).toHaveBeenCalledWith('g2', {
                serviceDate: '2026-12-16',
                status: 'waiting',
            });
        });
    });

    it('shows occupied chairs and books a tapped open chair', async () => {
        render(<HaircutBookingModal />);

        expect(screen.getByText('Jane')).toBeDefined();
        const openButtons = screen.getAllByRole('button', { name: /^Open/i });
        fireEvent.click(openButtons[0]);

        await waitFor(() => {
            expect(mockAddHaircutRecord).toHaveBeenCalled();
        });
    });
});
