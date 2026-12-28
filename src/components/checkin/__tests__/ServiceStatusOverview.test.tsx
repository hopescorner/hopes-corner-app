import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ServiceStatusOverview } from '../ServiceStatusOverview';
import { useServicesStore } from '@/stores/useServicesStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { useSession } from 'next-auth/react';

// Mock next-auth
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

// Mock Next.js Link
vi.mock('next/link', () => ({
    default: ({ children, href, ...props }: any) => (
        <a href={href} {...props}>{children}</a>
    ),
}));

// Mock date utilities
vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: vi.fn(() => '2026-01-22'),
    pacificDateStringFrom: vi.fn((date) => {
        if (!date) return '2026-01-22';
        if (typeof date === 'string') return date.split('T')[0];
        return '2026-01-22';
    }),
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
}));

// Mock service slots
vi.mock('@/lib/utils/serviceSlots', () => ({
    generateShowerSlots: vi.fn(() => ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00']),
    generateLaundrySlots: vi.fn(() => ['07:30 - 08:30', '08:30 - 09:30', '09:30 - 10:30']),
    formatSlotLabel: vi.fn((slot) => slot),
}));

// Create mock stores with proper state
const mockShowerRecords: any[] = [];
const mockLaundryRecords: any[] = [];

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: Object.assign(
        vi.fn(() => ({
            showerRecords: mockShowerRecords,
            laundryRecords: mockLaundryRecords,
        })),
        {
            subscribe: vi.fn((callback: () => void) => {
                return () => {};
            }),
            getState: vi.fn(() => ({
                showerRecords: mockShowerRecords,
                laundryRecords: mockLaundryRecords,
            })),
        }
    ),
}));

vi.mock('@/stores/useSettingsStore', () => ({
    useSettingsStore: vi.fn(() => ({
        targets: {
            maxOnsiteLaundrySlots: 5,
        },
    })),
}));

vi.mock('@/stores/useBlockedSlotsStore', () => ({
    useBlockedSlotsStore: vi.fn(() => ({
        blockedSlots: [],
        isSlotBlocked: vi.fn(() => false),
        fetchBlockedSlots: vi.fn(),
    })),
}));

// Slots depend on the time of day, so run on a fixed Monday before opening.
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T06:00:00-08:00'));
});
afterEach(() => vi.useRealTimers());

describe('ServiceStatusOverview', () => {
    it('does not subtract blocked occupied laundry times twice', () => {
        mockLaundryRecords.push({ date: '2026-01-22', time: '07:30 - 08:30', laundryType: 'onsite', status: 'waiting' });
        vi.mocked(useBlockedSlotsStore).mockReturnValueOnce({
            blockedSlots: [{ serviceType: 'laundry', slotTime: '07:30 - 08:30', date: '2026-01-22', blockedCount: 1 }],
            isSlotBlocked: (service: string, slot: string) => service === 'laundry' && slot === '07:30 - 08:30',
            fetchBlockedSlots: vi.fn(),
        } as any);
        render(<ServiceStatusOverview />);
        const laundry = screen.getByRole('link', { name: /Laundry/ });
        expect(within(laundry).getByText('4')).toBeVisible();
        expect(within(laundry).queryByText(/of .* booked/)).not.toBeInTheDocument();
    });

    it('keeps free shower times available when existing bookings exceed a reduced capacity', () => {
        mockShowerRecords.push(
            { date: '2026-01-22', time: '07:30', status: 'booked' },
            { date: '2026-01-22', time: '07:30', status: 'done' },
        );
        vi.mocked(useBlockedSlotsStore).mockReturnValueOnce({
            blockedSlots: [{ serviceType: 'shower', slotTime: '07:30', date: '2026-01-22', blockedCount: 1 }],
            isSlotBlocked: () => false,
            fetchBlockedSlots: vi.fn(),
        } as any);
        render(<ServiceStatusOverview />);
        const shower = screen.getByRole('link', { name: /Showers/ });
        expect(within(shower).getByText('10')).toBeVisible();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        mockShowerRecords.length = 0;
        mockLaundryRecords.length = 0;
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('renders shower and laundry cards', () => {
        render(<ServiceStatusOverview />);
        
        expect(screen.getByText('Showers')).toBeDefined();
        expect(screen.getByText('Laundry')).toBeDefined();
    });

    it('displays OPEN status when slots are available', () => {
        render(<ServiceStatusOverview />);
        
        const openBadges = screen.getAllByText('OPEN');
        expect(openBadges.length).toBeGreaterThan(0);
    });

    it('shows available slots count for showers', () => {
        // With 6 slots × 2 people = 12 total capacity, and no bookings
        render(<ServiceStatusOverview />);
        
        // Should show some available count (multiple 'Available' labels exist for showers and laundry)
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });

    it('shows next available slot time for showers', () => {
        render(<ServiceStatusOverview />);

        // With no bookings and slots available, should always show a next slot
        const nextSlotLabels = screen.queryAllByText(/Next:|Waitlist only|No more onsite slots/i);
        expect(nextSlotLabels.length).toBeGreaterThan(0);
    });

    it('calculates shower statistics correctly with bookings', () => {
        // Add some shower records
        mockShowerRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'booked', time: '07:30' },
            { id: '2', guestId: 'g2', date: '2026-01-22', status: 'booked', time: '07:30' }
        );

        render(<ServiceStatusOverview />);
        
        // Should still show available since we have 12 slots and only 2 booked
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });

    it('shows FULL status when all slots are booked', () => {
        // Fill all shower slots (6 slots × 2 = 12 bookings needed)
        for (let i = 0; i < 12; i++) {
            mockShowerRecords.push({
                id: `shower-${i}`,
                guestId: `guest-${i}`,
                date: '2026-01-22',
                status: 'booked',
                time: ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00'][Math.floor(i / 2)],
            });
        }

        render(<ServiceStatusOverview />);
        
        // Should show FULL for showers
        const fullBadges = screen.getAllByText('FULL');
        expect(fullBadges.length).toBeGreaterThanOrEqual(1);
    });

    it('calculates laundry statistics correctly', () => {
        mockLaundryRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'waiting', laundryType: 'onsite' },
            { id: '2', guestId: 'g2', date: '2026-01-22', status: 'washer', laundryType: 'onsite' }
        );

        render(<ServiceStatusOverview />);
        
        // With max 5 slots and 2 booked, should show available
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });

    it('excludes waitlisted records from booked count', () => {
        mockShowerRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'waitlisted', time: null }
        );

        render(<ServiceStatusOverview />);
        
        // Waitlisted shouldn't count against available slots
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });

    it('shows waitlist count when showers are full', () => {
        // Fill all slots and add waitlisted
        for (let i = 0; i < 12; i++) {
            mockShowerRecords.push({
                id: `shower-${i}`,
                guestId: `guest-${i}`,
                date: '2026-01-22',
                status: 'booked',
                time: ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00'][Math.floor(i / 2)],
            });
        }
        mockShowerRecords.push({ id: 'waitlist-1', guestId: 'gw1', date: '2026-01-22', status: 'waitlisted' });

        render(<ServiceStatusOverview />);
        
        // Should show "Waitlist" label when full
        expect(screen.getByText('Waitlist')).toBeDefined();
    });

    it('renders as clickable links for admin users', () => {
        render(<ServiceStatusOverview />);
        
        const links = screen.getAllByRole('link');
        expect(links.length).toBe(2); // Shower and Laundry links
        expect(links[0].getAttribute('href')).toBe('/services?tab=showers');
        expect(links[1].getAttribute('href')).toBe('/services?tab=laundry');
    });

    it('only counts today records for statistics', () => {
        // Add a record from yesterday (should be excluded)
        mockShowerRecords.push({
            id: 'yesterday',
            guestId: 'g1',
            date: '2026-01-21',
            status: 'booked',
            time: '07:30',
        });

        render(<ServiceStatusOverview />);
        
        // Yesterday's record shouldn't affect today's count
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });

    it('excludes cancelled records from booked count', () => {
        // Add 2 booked + 1 cancelled for same slot
        mockShowerRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'booked', time: '07:30' },
            { id: '2', guestId: 'g2', date: '2026-01-22', status: 'booked', time: '07:30' },
            { id: '3', guestId: 'g3', date: '2026-01-22', status: 'cancelled', time: '08:00' }
        );

        render(<ServiceStatusOverview />);

        // Cancelled record should NOT reduce available count
        // 6 slots × 2 = 12, minus 2 booked = 10 available (cancelled not counted)
        expect(screen.getByText('10')).toBeDefined();
    });

    it('always finds next slot when available > 0', () => {
        // Book some but not all slots
        mockShowerRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'booked', time: '07:30' },
            { id: '2', guestId: 'g2', date: '2026-01-22', status: 'booked', time: '07:30' }
        );

        render(<ServiceStatusOverview />);

        // With available slots, should always show "Next:" — never a fallback message
        expect(screen.getByText(/Next: 08:00/)).toBeDefined();
    });

    it('does not show a full slot as next when statuses are awaiting + done', () => {
        // App-normalized status is "awaiting" (DB "booked")
        // 09:30 has two occupying records and must be treated as full
        mockShowerRecords.push(
            { id: 'awaiting-1', guestId: 'g1', date: '2026-01-22', status: 'awaiting', time: '09:30' },
            { id: 'done-1', guestId: 'g2', date: '2026-01-22', status: 'done', time: '09:30' }
        );

        render(<ServiceStatusOverview />);

        // Scope to shower card to avoid matching laundry text
        const showerCard = screen.getAllByRole('link')[0];
        expect(within(showerCard).getByText(/Next: 07:30/)).toBeDefined();
        expect(within(showerCard).queryByText(/Next: 09:30/)).toBeNull();
    });

    it('shows "Waitlist only" when all shower slots are booked', () => {
        for (let i = 0; i < 12; i++) {
            mockShowerRecords.push({
                id: `shower-${i}`,
                guestId: `guest-${i}`,
                date: '2026-01-22',
                status: 'booked',
                time: ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00'][Math.floor(i / 2)],
            });
        }

        render(<ServiceStatusOverview />);

        expect(screen.getByText('Waitlist only')).toBeDefined();
    });

    it('shows "No more onsite slots" when all laundry slots are booked', () => {
        for (let i = 0; i < 5; i++) {
            mockLaundryRecords.push({
                id: `laundry-${i}`,
                guestId: `guest-${i}`,
                date: '2026-01-22',
                status: 'waiting',
                laundryType: 'onsite',
            });
        }

        render(<ServiceStatusOverview />);

        expect(screen.getByText('No more onsite slots')).toBeDefined();
    });
});

describe('ServiceStatusOverview — passed slots', () => {
    beforeEach(() => {
        mockShowerRecords.length = 0;
        mockLaundryRecords.length = 0;
    });

    it('leaves passed slots out of the next slot and the available counts', () => {
        vi.setSystemTime(new Date('2026-12-21T09:15:00-08:00'));
        render(<ServiceStatusOverview />);
        const [shower, laundry] = screen.getAllByRole('link');
        expect(within(shower).getByText('Next: 09:30')).toBeVisible();
        expect(within(shower).getByText('4')).toBeVisible();
        expect(within(laundry).getByText('Next: 09:30 - 10:30')).toBeVisible();
        expect(within(laundry).getByText('3')).toBeVisible();
    });

    it('shows Closed, not Full, once every slot has passed', () => {
        vi.setSystemTime(new Date('2026-12-21T15:00:00-08:00'));
        render(<ServiceStatusOverview />);
        expect(screen.getAllByText('CLOSED')).toHaveLength(2);
        expect(screen.getAllByText('No more times today')).toHaveLength(2);
        expect(screen.queryByText('FULL')).toBeNull();
    });
});

describe('ServiceStatusOverview — blocked slots', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockShowerRecords.length = 0;
        mockLaundryRecords.length = 0;
    });

    it('calls fetchBlockedSlots on mount', () => {
        const fetchBlockedSlots = vi.fn();
        vi.mocked(useBlockedSlotsStore).mockReturnValue({
            blockedSlots: [],
            isSlotBlocked: vi.fn(() => false),
            fetchBlockedSlots,
        } as any);

        render(<ServiceStatusOverview />);
        expect(fetchBlockedSlots).toHaveBeenCalled();
    });

    it('reduces shower capacity when a shower slot is blocked', () => {
        // Mock 1 blocked shower slot for today → capacity goes from 12 to 10
        vi.mocked(useBlockedSlotsStore).mockReturnValue({
            blockedSlots: [
                { serviceType: 'shower', slotTime: '08:00', date: '2026-01-22' },
            ],
            isSlotBlocked: vi.fn((type: string, slot: string, date: string) =>
                type === 'shower' && slot === '08:00' && date === '2026-01-22'
            ),
            fetchBlockedSlots: vi.fn(),
        } as any);

        render(<ServiceStatusOverview />);
        // 6 slots × 2 = 12, minus 1 blocked × 2 = 10 available
        expect(screen.getByText('10')).toBeDefined();
    });

    it('reduces laundry capacity when a laundry slot is blocked', () => {
        vi.mocked(useBlockedSlotsStore).mockReturnValue({
            blockedSlots: [
                { serviceType: 'laundry', slotTime: '07:30 - 08:30', date: '2026-01-22' },
            ],
            isSlotBlocked: vi.fn((type: string, slot: string, date: string) =>
                type === 'laundry' && slot === '07:30 - 08:30' && date === '2026-01-22'
            ),
            fetchBlockedSlots: vi.fn(),
        } as any);

        render(<ServiceStatusOverview />);
        // maxOnsiteLaundrySlots=5 minus 1 blocked = 4 available
        expect(screen.getByText('4')).toBeDefined();
    });

    it('skips blocked slots when finding the next available shower slot', () => {
        vi.mocked(useBlockedSlotsStore).mockReturnValue({
            blockedSlots: [
                { serviceType: 'shower', slotTime: '07:30', date: '2026-01-22' },
            ],
            isSlotBlocked: vi.fn((type: string, slot: string, date: string) =>
                type === 'shower' && slot === '07:30' && date === '2026-01-22'
            ),
            fetchBlockedSlots: vi.fn(),
        } as any);

        render(<ServiceStatusOverview />);
        // First unblocked slot is 08:00
        expect(screen.getByText(/Next: 08:00/)).toBeDefined();
    });

    it('skips blocked slots when finding the next available laundry slot', () => {
        vi.mocked(useBlockedSlotsStore).mockReturnValue({
            blockedSlots: [
                { serviceType: 'laundry', slotTime: '07:30 - 08:30', date: '2026-01-22' },
            ],
            isSlotBlocked: vi.fn((type: string, slot: string, date: string) =>
                type === 'laundry' && slot === '07:30 - 08:30' && date === '2026-01-22'
            ),
            fetchBlockedSlots: vi.fn(),
        } as any);

        render(<ServiceStatusOverview />);
        // First unblocked slot is the second one
        expect(screen.getByText(/Next: 08:30 - 09:30/)).toBeDefined();
    });
});

describe('ServiceStatusOverview — checkin role renders non-clickable cards', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockShowerRecords.length = 0;
        mockLaundryRecords.length = 0;

        // Override useSession to return checkin role
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'checkin' } },
            status: 'authenticated',
        } as any);
    });

    afterEach(() => {
        // Restore admin role for other test suites
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin' } },
            status: 'authenticated',
        } as any);
    });

    it('does not render clickable links for checkin role', () => {
        render(<ServiceStatusOverview />);
        const links = screen.queryAllByRole('link');
        expect(links.length).toBe(0);
    });

    it('still renders shower and laundry cards', () => {
        render(<ServiceStatusOverview />);
        expect(screen.getByText('Showers')).toBeDefined();
        expect(screen.getByText('Laundry')).toBeDefined();
    });
});

describe('ServiceStatusOverview Reactivity', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockShowerRecords.length = 0;
        mockLaundryRecords.length = 0;
    });

    it('updates when shower records change', async () => {
        const { rerender } = render(<ServiceStatusOverview />);
        
        // Initial state should show available slots
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
        
        // Add records
        mockShowerRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'booked', time: '07:30' }
        );
        
        // Re-render to simulate store update
        rerender(<ServiceStatusOverview />);
        
        // Should still show available (we have more capacity)
        const newAvailableLabels = screen.getAllByText('Available');
        expect(newAvailableLabels.length).toBeGreaterThan(0);
    });

    it('updates when laundry records change', async () => {
        const { rerender } = render(<ServiceStatusOverview />);
        
        // Add laundry record
        mockLaundryRecords.push(
            { id: '1', guestId: 'g1', date: '2026-01-22', status: 'waiting', laundryType: 'onsite' }
        );
        
        // Re-render to simulate store update
        rerender(<ServiceStatusOverview />);
        
        // Component should reflect the change
        const availableLabels = screen.getAllByText('Available');
        expect(availableLabels.length).toBeGreaterThan(0);
    });
});
