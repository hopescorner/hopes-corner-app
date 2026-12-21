import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ShowersSection } from '../ShowersSection';

// Mock next-auth
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

// Mock toast
vi.mock('react-hot-toast', () => ({
    default: {
        loading: vi.fn(() => 'toast-id'),
        success: vi.fn(),
        error: vi.fn(),
    },
}));

// Create mock functions
const mockLoadFromSupabase = vi.fn().mockResolvedValue(undefined);
const mockCancelMultipleShowers = vi.fn().mockResolvedValue(true);
const mockUpdateShowerStatus = vi.fn().mockResolvedValue(undefined);
const mockAddShowerRecord = vi.fn().mockResolvedValue({ id: 'new-shower' });
const mockAddShowerWaitlist = vi.fn().mockResolvedValue({ id: 'new-waitlist' });

const defaultShowerRecords = [
    { id: '1', guestId: 'g1', date: '2026-01-22', time: '09:00', status: 'booked' },
    { id: '2', guestId: 'g2', date: '2026-01-22', time: '09:30', status: 'done' },
    { id: '3', guestId: 'g3', date: '2026-01-22', time: '10:00', status: 'waitlisted' },
    { id: '4', guestId: 'g4', date: '2026-01-22', time: '10:30', status: 'cancelled' },
    { id: '5', guestId: 'g5', date: '2026-01-22', time: '11:00', status: 'no_show' },
];

const defaultGuests = [
    { id: 'g1', name: 'John Doe', preferredName: 'Johnny' },
    { id: 'g2', name: 'Jane Smith', preferredName: null },
    { id: 'g3', name: 'Bob Wilson', preferredName: 'Bobby' },
    { id: 'g4', name: 'Alice Brown', preferredName: null },
    { id: 'g5', name: 'Charlie Davis', preferredName: 'Chuck' },
];

// Mock stores with shower data
vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: vi.fn((selector) => {
        const state = {
            showerRecords: defaultShowerRecords,
            cancelMultipleShowers: mockCancelMultipleShowers,
            addShowerRecord: mockAddShowerRecord,
            addShowerWaitlist: mockAddShowerWaitlist,
            loadFromSupabase: mockLoadFromSupabase,
            deleteShowerRecord: vi.fn(),
            updateShowerStatus: mockUpdateShowerStatus,
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn((selector) => {
        const state = { guests: defaultGuests };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useItemsStore', () => ({
    useItemsStore: vi.fn((selector) => {
        const state = {
            distributedItems: [],
            fetchItemsForGuests: vi.fn().mockResolvedValue(undefined),
            checkAvailability: vi.fn(() => ({ available: true })),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useBlockedSlotsStore', () => ({
    useBlockedSlotsStore: vi.fn(() => ({
        blockedSlots: [],
        isSlotBlocked: vi.fn(() => false),
        fetchBlockedSlots: vi.fn(),
    })),
}));

vi.mock('@/stores/useWaiverStore', () => ({
    useWaiverStore: vi.fn(() => ({
        waivers: [],
        hasValidWaiver: vi.fn(() => false),
    })),
}));

// Mock date utilities
vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: vi.fn(() => '2026-01-22'),
    pacificDateStringFrom: vi.fn((date: string | null) => {
        if (!date) return '2026-01-22';
        if (typeof date === 'string') return date.split('T')[0];
        return '2026-01-22';
    }),
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
}));

vi.mock('@/lib/utils/serviceSlots', () => ({
    formatSlotLabel: vi.fn((slot: string) => slot),
    generateShowerSlots: vi.fn(() => ['09:00', '09:30', '10:00']),
}));

describe('ShowersSection Cancelled Tab', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('renders the cancelled tab', () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        expect(cancelledTab).toBeDefined();
    });

    it('defaults to list view', () => {
        render(<ShowersSection />);
        
        const listViewButton = screen.getByTitle('List View');
        // List view button should have the active styling
        expect(listViewButton.className).toContain('text-sky-700');
    });

    it('displays correct count in cancelled tab', () => {
        render(<ShowersSection />);
        
        // Should show count of 2 (one cancelled + one no_show)
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        expect(cancelledTab.textContent).toContain('(2)');
    });

    it('shows cancelled showers when cancelled tab is clicked', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            // Should show Alice Brown (cancelled) and Charlie Davis/Chuck (no_show)
            expect(screen.getAllByText('Alice Brown').length).toBeGreaterThan(0);
            expect(screen.getAllByText('Chuck').length).toBeGreaterThan(0);
        });
    });

    it('cancelled tab is not selected by default', () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        // Active tab has specific styling classes
        expect(cancelledTab.className).toContain('text-slate-500');
    });

    it('cancelled tab becomes selected when clicked', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            expect(cancelledTab.className).toContain('text-sky-700');
        });
    });

    it('shows cancelled status badge with red styling', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            // Find status badges - they should have red styling
            const statusBadges = document.querySelectorAll('[class*="bg-red-50"]');
            expect(statusBadges.length).toBeGreaterThan(0);
        });
    });

    it('shows no_show status badge with red styling', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            // no_show status is displayed in the list view
            expect(screen.getByText('no_show')).toBeDefined();
        });
    });

    it('shows Mark Done button for cancelled showers', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            const completeButtons = screen.getAllByRole('button', { name: /complete cancelled shower/i });
            expect(completeButtons.length).toBe(2); // One for each cancelled/no_show shower
        });
    });

    it('marks the shower done when Mark Done is clicked', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            const completeButtons = screen.getAllByRole('button', { name: /complete cancelled shower/i });
            fireEvent.click(completeButtons[0]);
        });
        
        await waitFor(() => {
            expect(mockUpdateShowerStatus).toHaveBeenCalledWith(expect.any(String), 'done');
        });
    });

    it('shows Undo Cancel button for cancelled (not no_show) showers in list view', async () => {
        render(<ShowersSection />);

        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);

        await waitFor(() => {
            // Only Alice Brown has status 'cancelled'; Charlie Davis has 'no_show'
            const undoButtons = screen.getAllByRole('button', { name: /undo cancellation/i });
            expect(undoButtons.length).toBe(1);
        });
    });

    it('restores cancelled shower to booked when Undo Cancel is clicked', async () => {
        render(<ShowersSection />);

        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);

        await waitFor(() => {
            const undoButton = screen.getByRole('button', { name: /undo cancellation/i });
            fireEvent.click(undoButton);
        });

        await waitFor(() => {
            expect(mockUpdateShowerStatus).toHaveBeenCalledWith('4', 'booked');
        });
    });

    it('does not show COMPLETE or cancel buttons for cancelled showers', async () => {
        render(<ShowersSection />);
        
        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);
        
        await waitFor(() => {
            expect(screen.queryByText('COMPLETE')).toBeNull();
        });
    });

    it('displays empty state when no cancelled showers exist', async () => {        // Override the mock to have no cancelled showers
        const { useServicesStore } = await import('@/stores/useServicesStore');
        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: [
                    { id: '1', guestId: 'g1', date: '2026-01-22', time: '09:00', status: 'booked' },
                ],
                cancelMultipleShowers: mockCancelMultipleShowers,
                addShowerRecord: mockAddShowerRecord,
                addShowerWaitlist: mockAddShowerWaitlist,
                loadFromSupabase: mockLoadFromSupabase,
                deleteShowerRecord: vi.fn(),
                updateShowerStatus: mockUpdateShowerStatus,
            };
            return typeof selector === 'function' ? selector(state) : state;
        });
        
        render(<ShowersSection />);

        const cancelledTab = screen.getAllByRole('button', { name: /cancelled/i })[0];
        fireEvent.click(cancelledTab);

        await waitFor(() => {
            expect(screen.getByText(/no showers in this list/i)).toBeDefined();
        });
    });

    it('excludes terminal no_show showers from End-of-Day cancel', async () => {
        // Reset the store mock: the previous test overrides it with a
        // single-record state.
        const { useServicesStore } = await import('@/stores/useServicesStore');
        vi.mocked(useServicesStore).mockImplementation((selector: any) => {
            const state = {
                showerRecords: defaultShowerRecords,
                cancelMultipleShowers: mockCancelMultipleShowers,
                addShowerRecord: mockAddShowerRecord,
                addShowerWaitlist: mockAddShowerWaitlist,
                loadFromSupabase: mockLoadFromSupabase,
                deleteShowerRecord: vi.fn(),
                updateShowerStatus: mockUpdateShowerStatus,
            };
            return typeof selector === 'function' ? selector(state) : state;
        });
        render(<ShowersSection />);

        // Today has booked (1), waitlisted (3), and no_show (5) records.
        fireEvent.click(screen.getByRole('button', { name: /end showers/i }));
        fireEvent.click(screen.getByRole('button', { name: /^end service day$/i }));

        await waitFor(() => {
            expect(mockCancelMultipleShowers).toHaveBeenCalledWith(['1', '3']);
        });
        expect(mockCancelMultipleShowers).not.toHaveBeenCalledWith(expect.arrayContaining(['5']));
    });
});
