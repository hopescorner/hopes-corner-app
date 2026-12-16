import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import {
    ReminderIndicator,
    ReminderBadge,
    ServiceCardReminder,
} from '../ReminderIndicator';
import type { GuestReminder } from '@/stores/useRemindersStore';

const mockDismissReminder = vi.fn();
const mockGetRemindersForService = vi.fn();
const mockHasActiveReminder = vi.fn();

vi.mock('@/stores/useRemindersStore', () => ({
    useRemindersStore: (selector: (s: any) => any) =>
        selector({
            getRemindersForService: mockGetRemindersForService,
            hasActiveReminder: mockHasActiveReminder,
            dismissReminder: mockDismissReminder,
        }),
}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

const sampleReminders: GuestReminder[] = [
    {
        id: 'rem-1',
        guestId: 'guest-1',
        message: '12/16 received sweatpants',
        appliesTo: ['shower'],
        active: true,
        createdAt: '2026-12-16T10:00:00.000Z',
    },
    {
        id: 'rem-2',
        guestId: 'guest-1',
        message: 'Needs scent-free soap',
        appliesTo: ['all'],
        active: true,
        createdAt: '2026-12-16T11:00:00.000Z',
    },
];

describe('ReminderIndicator', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetRemindersForService.mockReturnValue([]);
        mockHasActiveReminder.mockReturnValue(false);
        mockDismissReminder.mockResolvedValue(true);
    });

    it('returns null when there are no active reminders', () => {
        const { container } = render(
            <ReminderIndicator guestId="guest-1" serviceType="shower" />
        );
        expect(container.firstChild).toBeNull();
    });

    it('renders vibrating bell in compact mode with count badge and hover tooltip', async () => {
        mockGetRemindersForService.mockReturnValue(sampleReminders);

        const { container } = render(
            <ReminderIndicator guestId="guest-1" serviceType="shower" compact />
        );

        expect(screen.getByTestId('vibrating-bell-icon')).toBeInTheDocument();
        expect(container.querySelector('.from-blue-500')).toBeNull();
        expect(screen.getByText('2')).toBeInTheDocument();

        const triggerWrapper = screen.getByLabelText('2 active reminders').parentElement!;
        fireEvent.mouseEnter(triggerWrapper);

        expect(await screen.findByText('Reminders:')).toBeInTheDocument();
        expect(screen.getByText('• 12/16 received sweatpants')).toBeInTheDocument();
        expect(screen.getByText('• Needs scent-free soap')).toBeInTheDocument();

        fireEvent.mouseLeave(triggerWrapper);
        await waitFor(() => {
            expect(screen.queryByText('Reminders:')).not.toBeInTheDocument();
        });
    });

    it('renders vibrating bell in full mode and dismisses a reminder on click', async () => {
        mockGetRemindersForService.mockReturnValue([sampleReminders[0]]);

        render(<ReminderIndicator guestId="guest-1" serviceType="shower" />);

        expect(screen.getByTestId('vibrating-bell-icon')).toBeInTheDocument();
        expect(screen.getByText('12/16 received sweatpants')).toBeInTheDocument();

        fireEvent.click(screen.getByTitle('Dismiss reminder'));

        await waitFor(() => {
            expect(mockDismissReminder).toHaveBeenCalledWith('rem-1');
        });
    });
});

describe('ReminderBadge', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetRemindersForService.mockReturnValue([]);
        mockHasActiveReminder.mockReturnValue(false);
    });

    it('returns null when guest has no active reminder', () => {
        const { container } = render(
            <ReminderBadge guestId="guest-1" serviceType="shower" />
        );
        expect(container.firstChild).toBeNull();
    });

    it('renders vibrating bell and reminder count when active reminders exist', () => {
        mockHasActiveReminder.mockReturnValue(true);
        mockGetRemindersForService.mockReturnValue(sampleReminders);

        render(<ReminderBadge guestId="guest-1" serviceType="shower" />);

        expect(screen.getByTestId('vibrating-bell-icon')).toBeInTheDocument();
        expect(screen.getByText('2')).toBeInTheDocument();
    });
});

describe('ServiceCardReminder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetRemindersForService.mockReturnValue([]);
        mockDismissReminder.mockResolvedValue(true);
    });

    it('renders vibrating bell, header, messages, and supports single and bulk dismiss', async () => {
        mockGetRemindersForService.mockReturnValue(sampleReminders);

        render(<ServiceCardReminder guestId="guest-1" serviceType="shower" />);

        expect(screen.getByTestId('vibrating-bell-icon')).toBeInTheDocument();
        expect(screen.getByText('Staff Reminders')).toBeInTheDocument();
        expect(screen.getByText('12/16 received sweatpants')).toBeInTheDocument();
        expect(screen.getByText('Needs scent-free soap')).toBeInTheDocument();

        const dismissButtons = screen.getAllByRole('button', { name: /Dismiss$/i });
        fireEvent.click(dismissButtons[0]);

        await waitFor(() => {
            expect(mockDismissReminder).toHaveBeenCalledWith('rem-1');
        });

        mockDismissReminder.mockClear();
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss All' }));

        await waitFor(() => {
            expect(mockDismissReminder).toHaveBeenCalledTimes(2);
            expect(mockDismissReminder).toHaveBeenCalledWith('rem-1');
            expect(mockDismissReminder).toHaveBeenCalledWith('rem-2');
        });
    });
});
