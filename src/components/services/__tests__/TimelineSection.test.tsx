import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { TimelineSection } from '../TimelineSection';
import { pacificMinutesFromTimestamp } from '@/lib/services/timelineData';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';

vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

const mockServices = {
    showerRecords: [] as any[],
    laundryRecords: [] as any[],
    bicycleRecords: [] as any[],
    haircutRecords: [] as any[],
    loadedSince: '2000-01-01',
    loadedDates: [] as string[],
};
const mockGuests: any[] = [
    { id: 'g1', name: 'John Smith', preferredName: 'Johnny', firstName: 'John', lastName: 'Smith' },
    { id: 'g2', name: 'Maria Garcia', preferredName: '', firstName: 'Maria', lastName: 'Garcia' },
    { id: 'g3', name: 'Sam Lee', preferredName: 'Sam', firstName: 'Sam', lastName: 'Lee' },
];

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: (selector?: (s: any) => any) => (selector ? selector(mockServices) : mockServices),
}));
vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: (selector?: (s: any) => any) => {
        const state = { guests: mockGuests };
        return selector ? selector(state) : state;
    },
}));

describe('TimelineSection', () => {
    const today = todayPacificDateString();
    const yesterday = pacificDateStringFrom(new Date(new Date(`${today}T12:00:00`).getTime() - 86_400_000));

    beforeEach(() => {
        (window.sessionStorage as any).clear();
        mockServices.showerRecords = [
            // Created later than s2, but scheduled earlier — must sort first by time
            { id: 's2', guestId: 'g2', time: '09:30', status: 'done', date: `${today}T09:30:00-08:00`, dateKey: today, createdAt: `${today}T06:00:00Z` },
            { id: 's1', guestId: 'g1', time: '08:00', status: 'booked', date: `${today}T08:00:00-08:00`, dateKey: today, createdAt: `${today}T15:00:00Z` },
            { id: 's-cancel', guestId: 'g3', time: '10:00', status: 'cancelled', date: `${today}T10:00:00-08:00`, dateKey: today },
            { id: 's-queue', guestId: 'g3', time: null, status: 'waitlisted', date: `${today}T12:00:00Z`, dateKey: today },
            { id: 's-yesterday', guestId: 'g2', time: '11:00', status: 'done', date: `${yesterday}T11:00:00-08:00`, dateKey: yesterday },
        ];
        mockServices.laundryRecords = [
            { id: 'l1', guestId: 'g2', time: '08:30 - 10:00', laundryType: 'onsite', bagNumber: '42', status: 'washer', date: `${today}T08:30:00-08:00`, dateKey: today },
        ];
        mockServices.haircutRecords = [
            { id: 'h1', guestId: 'g3', slotTime: '09:00', stylistName: 'Stylist 1', status: 'assigned', serviceDate: today, date: `${today}T17:00:00Z` },
        ];
        mockServices.bicycleRecords = [];
    });

    it('renders KPI cards, service lanes, and chronological list sorted by slot time', () => {
        render(<TimelineSection />);

        // KPIs: non-cancelled visible by default = s2, s1, s-queue, l1, h1 = 5 items (1 completed, 2 active)
        expect(screen.getByTestId('timeline-kpi-total').textContent).toBe('5');
        expect(screen.getByTestId('timeline-kpi-completed').textContent).toBe('1');
        expect(screen.getByTestId('timeline-kpi-active').textContent).toBe('2');

        // Chart lanes render for shower, laundry, haircut
        expect(screen.getByTestId('timeline-lane-shower')).toBeInTheDocument();
        expect(screen.getByTestId('timeline-lane-laundry')).toBeInTheDocument();
        expect(screen.getByTestId('timeline-lane-haircut')).toBeInTheDocument();

        // Timed rows sorted chronologically: 8 AM shower (s1), 8:30 laundry (l1), 9:00 haircut (h1), 9:30 shower (s2)
        const rows = screen.getByTestId('timeline-rows');
        const rowIds = Array.from(rows.querySelectorAll('[data-testid^="timeline-row-"]')).map((el) =>
            el.getAttribute('data-testid')
        );
        expect(rowIds).toEqual([
            'timeline-row-shower-s1',
            'timeline-row-laundry-l1',
            'timeline-row-haircut-h1',
            'timeline-row-shower-s2',
        ]);

        // Queue item in unscheduled section, not in timed rows
        expect(screen.getByTestId('timeline-queue')).toHaveTextContent('Sam');
        expect(within(rows).queryByText('Queue')).toBeNull();
    });

    it('shows item details in a tooltip when a bar is clicked and dismisses on Escape', () => {
        render(<TimelineSection />);
        const bar = screen.getByTestId('timeline-bar-shower-s1');
        fireEvent.click(bar);

        const tooltip = screen.getByTestId('timeline-tooltip');
        expect(tooltip).toHaveTextContent('Johnny');
        expect(tooltip).toHaveTextContent('Booked');
        expect(tooltip).toHaveTextContent('8 – 8:30 AM');

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByTestId('timeline-tooltip')).toBeNull();
    });

    it('filters by service and toggles cancelled visibility', () => {
        render(<TimelineSection />);
        expect(screen.queryByText('Cancelled', { selector: 'span' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Cancelled hidden/i }));
        expect(screen.getByTestId('timeline-kpi-total').textContent).toBe('6');
        expect(screen.getByText('Cancelled', { selector: 'span.rounded-full' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /^Showers/ }));
        expect(screen.getByTestId('timeline-lane-shower')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-lane-laundry')).toBeNull();
        expect(screen.queryByTestId('timeline-lane-haircut')).toBeNull();
    });

    it('navigates to previous day via ServiceDatePicker', () => {
        render(<TimelineSection />);
        fireEvent.click(screen.getByLabelText('Previous day'));

        expect(screen.getByTestId('timeline-kpi-total').textContent).toBe('1');
        expect(screen.getByText('Maria Garcia')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-row-shower-s1')).toBeNull();
        // Now line should not show for historical days
        expect(screen.queryByText(/^Now /)).toBeNull();
    });

    it('paginates long schedules with Show all / Show fewer', () => {
        mockServices.showerRecords = Array.from({ length: 35 }, (_, i) => ({
            id: `b-${i}`,
            guestId: 'g1',
            time: '08:00',
            status: 'booked',
            date: `${today}T08:00:00-08:00`,
            dateKey: today,
        }));
        mockServices.laundryRecords = [];
        mockServices.haircutRecords = [];

        render(<TimelineSection />);
        expect(screen.getByTestId('timeline-rows').querySelectorAll('li')).toHaveLength(30);

        fireEvent.click(screen.getByRole('button', { name: 'Show all 35 items' }));
        expect(screen.getByTestId('timeline-rows').querySelectorAll('li')).toHaveLength(35);

        fireEvent.click(screen.getByRole('button', { name: 'Show fewer items' }));
        expect(screen.getByTestId('timeline-rows').querySelectorAll('li')).toHaveLength(30);
    });
});