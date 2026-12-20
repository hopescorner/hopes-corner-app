import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { HolidayReport } from '../HolidayReport';
import type { HolidayRegistration } from '@/types/holiday';
import { selectHolidayMetrics } from '@/stores/useHolidayStore';

const splitCsvRow = (row: string) => row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);

let mockLoadFailed = false;
let mockLoaded = true;
const mockEnsureLoaded = vi.fn();
const mockLoadFromSupabase = vi.fn();
const mockSetSelectedSlotFilter = vi.fn();
const mockSetSearchQuery = vi.fn();
const mockSetStatusFilter = vi.fn();

const mockRegistrations = [
    {
        id: 'reg-1',
        ticketNumber: 1,
        eventYear: 2026,
        parentName: 'Example Parent A',
        phone: '650-555-0101',
        city: 'Mountain View',
        housingStatus: 'house_apartment' as const,
        incomeRange: '0_40k' as const,
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'en' as const,
        status: 'checked_in' as const,
        groceryCards: 1,
        teenCards: 1,
        giftCards: [
            { kind: 'grocery' as const, brand: 'safeway' as const, amount: 50 },
            { kind: 'teen' as const, brand: 'custom' as const, brandName: 'Old Navy', amount: 20 },
        ],
        notes: 'Needs Spanish info',
        checkedInAt: '2026-12-15T17:15:00.000Z',
        checkedInBy: 'Staff Member',
        children: [
            { id: 'c1', name: 'Child A', age: 4, ageGroup: 'toddler' as const, gender: 'girl' },
            { id: 'c2', name: 'Teen B', age: 14, ageGroup: 'teen_14' as const, gender: 'boy' },
        ],
        createdAt: '2026-11-01T12:00:00Z',
        updatedAt: '2026-11-01T12:00:00Z',
    },
    {
        id: 'reg-2',
        ticketNumber: 2,
        eventYear: 2026,
        parentName: 'Example Parent B',
        phone: '650-555-0102',
        city: 'Sunnyvale',
        housingStatus: 'vehicle_rv_camper' as const,
        incomeRange: '41_65k' as const,
        timeSlot: '09:20 AM - 09:40 AM',
        language: 'en' as const,
        status: 'registered' as const,
        groceryCards: 1,
        teenCards: 0,
        notes: undefined,
        checkedInAt: undefined,
        checkedInBy: undefined,
        children: [
            { id: 'c3', name: 'Child C', age: 8, ageGroup: 'child' as const },
        ],
        createdAt: '2026-11-01T12:00:00Z',
        updatedAt: '2026-11-01T12:00:00Z',
    },
];

let mockRoster: HolidayRegistration[] = mockRegistrations;

vi.mock('@/stores/useHolidayStore', () => ({
    useHolidayStore: () => ({
        registrations: mockRoster,
        isLoading: false,
        isLoaded: mockLoaded,
        loadFailed: mockLoadFailed,
        ensureLoaded: mockEnsureLoaded,
        loadFromSupabase: mockLoadFromSupabase,
        selectedSlotFilter: null,
        searchQuery: '',
        statusFilter: 'all',
        setSelectedSlotFilter: mockSetSelectedSlotFilter,
        setSearchQuery: mockSetSearchQuery,
        setStatusFilter: mockSetStatusFilter,
    }),
    selectHolidayMetrics: vi.fn(() => ({
        totalRegistrations: 2,
        checkedInCount: 1,
        pendingCount: 1,
        infantsCount: 0,
        toddlersCount: 1,
        childrenCount: 1,
        teen13Count: 0,
        teen14Count: 1,
        teen15Count: 0,
        teen16To18Count: 0,
        totalChildrenCount: 3,
        teen14PlusCount: 1,
        groceryCardsCount: 2,
        teenCardsCount: 1,
        totalGiftsCount: 10,
        giftsHandedOutCount: 7,
        toysHandedOutCount: 6,
        teen14PlusCheckedInCount: 1,
        checkedInGroceryCardsCount: 1,
        checkedInTeenCardsCount: 1,
        checkedInInfantsCount: 0,
        checkedInToddlersCount: 1,
        checkedInChildrenCount: 0,
        checkedInTeen13Count: 0,
        checkedInTeen14Count: 1,
        checkedInTeen15Count: 0,
        checkedInTeen16To18Count: 0,
    })),
    selectSlotCounts: vi.fn(() => ({
        '09:00 AM - 09:20 AM': 1,
        '09:20 AM - 09:40 AM': 1,
    })),
    selectFilteredHolidayRegistrations: vi.fn(() => mockRegistrations),
}));

describe('HolidayReport Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockLoadFailed = false;
        mockLoaded = true;
        mockRoster = mockRegistrations;
    });

    it('renders the holiday executive report header and metrics cards', () => {
        render(<HolidayReport />);

        expect(screen.getByText('Holiday Program Executive Report')).toBeDefined();
        expect(screen.getByText('Export CSV Report')).toBeDefined();
        expect(screen.getByText('Registered Families')).toBeDefined();
        expect(screen.getByText('Total Children (0-18)')).toBeDefined();
        expect(screen.getAllByText('Grocery Cards').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Teen Gift Cards').length).toBeGreaterThan(0);
        expect(screen.getByText('Attendance Rate')).toBeDefined();

        const giftsSummary = screen.getByTestId('report-gifts-handed-out-summary');
        expect(giftsSummary.textContent).toContain('Event-Day Gifts Handed Out');
        expect(giftsSummary.textContent).toContain('7 / 10 (70%)');
        expect(giftsSummary.textContent).toContain('Toys Handed Out (All Ages)');
        expect(giftsSummary.textContent).toContain('Teen Gift Cards Handed Out');
        expect(giftsSummary.textContent).toContain('Grocery Cards Handed Out');
    });

    it('distinguishes a failed first load from zero attendance and warns about stale totals', () => {
        mockLoaded = false;
        mockLoadFailed = true;
        const view = render(<HolidayReport />);
        expect(screen.getByRole('alert')).toHaveTextContent(/Could not load/);
        expect(screen.queryByText('Attendance Rate')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(mockLoadFromSupabase).toHaveBeenCalled();
        mockLoaded = true;
        view.rerender(<HolidayReport />);
        expect(screen.getByRole('alert')).toHaveTextContent(/out of date/);
    });

    it('excludes pending waitlist families from participating cities', () => {
        mockRoster = [...mockRegistrations, {
            ...mockRegistrations[1], id: 'reg-3', ticketNumber: 3, status: 'waitlisted', city: 'Waitlist City',
        }];
        render(<HolidayReport />);
        expect(screen.queryByText('Waitlist City')).toBeNull();
    });

    it('renders demographic breakdowns and slot capacity tiles', () => {
        render(<HolidayReport />);

        expect(screen.getByText('Child Age Group Demographics')).toBeDefined();
        expect(screen.getByText('Geographical Distribution')).toBeDefined();
        expect(screen.getByText('Housing Status Overview')).toBeDefined();
        expect(screen.getByText('Annual Family Income Levels')).toBeDefined();
        expect(screen.getByText('Arrival Time Slot Capacities')).toBeDefined();
    });

    it('uses arrival-slot bookings for capacity even when more families checked in', () => {
        vi.mocked(selectHolidayMetrics).mockReturnValueOnce({
            ...selectHolidayMetrics(mockRegistrations),
            totalRegistrations: 3,
            checkedInCount: 2,
        });

        render(<HolidayReport />);

        expect(screen.getByText('2 / 240')).toBeInTheDocument();
    });

    it('does not render the family distribution roster or expose family and child names', () => {
        render(<HolidayReport />);

        expect(screen.queryByText('Family Distribution Roster')).toBeNull();
        expect(screen.queryByText('#1')).toBeNull();
        expect(screen.queryByText('#2')).toBeNull();
        expect(screen.queryByText('Example Parent A')).toBeNull();
        expect(screen.queryByText('Example Parent B')).toBeNull();
        expect(screen.queryByText('Child A')).toBeNull();
        expect(screen.queryByText('Teen B')).toBeNull();
        expect(screen.queryByText('Child C')).toBeNull();
    });

    it('shows gift card totals by store for checked-in families without ticket numbers, serials, or family names', () => {
        mockRoster = [
            ...mockRegistrations,
            {
                ...mockRegistrations[1],
                id: 'reg-3',
                ticketNumber: 241,
                parentName: 'Waitlist No Cards',
                timeSlot: 'Waitlist',
                status: 'checked_in',
                groceryCards: 0,
                teenCards: 0,
                giftCards: [],
            },
            {
                ...mockRegistrations[1],
                id: 'reg-4',
                ticketNumber: 99,
                parentName: 'Unrecorded Family',
                status: 'checked_in',
                groceryCards: 1,
                teenCards: 1,
                giftCards: [{ kind: 'grocery', brand: 'walmart', amount: 50 }],
            },
        ];

        render(<HolidayReport />);

        const gcSection = screen.getByTestId('holiday-report-gift-cards-section');
        expect(within(gcSection).getByText('Gift Card Distribution by Store')).toBeInTheDocument();
        expect(within(gcSection).getByText('Safeway')).toBeInTheDocument();
        expect(within(gcSection).getByText('Old Navy')).toBeInTheDocument();
        expect(within(gcSection).getByText('Walmart')).toBeInTheDocument();
        expect(within(gcSection).getByText('$120')).toBeInTheDocument();
        expect(within(gcSection).getByText('3 cards across 2 families')).toBeInTheDocument();
        expect(within(gcSection).queryByText('Example Parent A')).toBeNull();
        expect(within(gcSection).queryByText('Unrecorded Family')).toBeNull();
        expect(within(gcSection).queryByText('Waitlist No Cards')).toBeNull();
        expect(within(gcSection).queryByText(/\d+ unrecorded/i)).toBeNull();
        expect(within(gcSection).queryByText('#1')).toBeNull();
        expect(within(gcSection).queryByText('#99')).toBeNull();
        expect(within(gcSection).queryByText('#241')).toBeNull();
    });

    it('handles CSV report download on button click with gift card breakdown and no ticket numbers', () => {
        mockRoster = [
            ...mockRegistrations,
            {
                ...mockRegistrations[1],
                id: 'reg-wait',
                ticketNumber: 241,
                parentName: 'Waitlist CSV Family',
                timeSlot: 'Waitlist',
                status: 'waitlisted',
                groceryCards: 1,
                teenCards: 1,
            },
            {
                ...mockRegistrations[1],
                id: 'reg-no-serial',
                ticketNumber: 120,
                parentName: 'Checked In No Serials',
                status: 'checked_in',
                groceryCards: 1,
                teenCards: 1,
                giftCards: [],
            },
        ];
        const originalBlob = global.Blob;
        const originalCreateObjectUrl = global.URL.createObjectURL;
        let capturedCsv = '';
        global.Blob = class extends originalBlob {
            constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
                super(parts, options);
                capturedCsv = (parts ?? []).join('');
            }
        } as typeof Blob;
        global.URL.createObjectURL = vi.fn(() => 'blob:holiday-report-export');

        const originalCreateElement = Document.prototype.createElement.bind(document);
        const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
            const element = originalCreateElement(tag);
            if (tag === 'a') {
                Object.defineProperty(element, 'click', { value: vi.fn(), writable: true });
            }
            return element;
        });

        render(<HolidayReport />);

        const exportBtn = screen.getByRole('button', { name: /Export CSV Report/i });
        fireEvent.click(exportBtn);

        const [headerRow, ...dataRows] = capturedCsv.split('\n');
        const headers = splitCsvRow(headerRow);
        const boyIndex = headers.indexOf('Boy');
        const girlIndex = headers.indexOf('Girl');
        const preferNotToSayIndex = headers.indexOf('Prefer Not to Say');
        expect(headers).not.toContain('Ticket Number');
        expect(headers).not.toContain('Parent / Guardian Name');
        expect(headers).not.toContain('Phone');
        expect(headers).not.toContain('Notes');
        expect(boyIndex).toBeGreaterThan(-1);
        expect(girlIndex).toBeGreaterThan(-1);
        expect(preferNotToSayIndex).toBeGreaterThan(-1);
        expect(headers).not.toContain('Child 1 Gender');
        expect(capturedCsv).not.toContain('Example Parent A');
        expect(capturedCsv).not.toContain('Example Parent B');
        expect(capturedCsv).not.toContain('Waitlist CSV Family');
        expect(capturedCsv).not.toContain('Checked In No Serials');
        expect(capturedCsv).not.toContain('Child A');

        expect(dataRows).toHaveLength(4);
        const [rowForMaria, rowForJohn, rowForWaitlist, rowForNoSerials] = dataRows;
        expect(splitCsvRow(rowForMaria!)[headers.indexOf('City of Residence')]).toBe('Mountain View');
        expect(splitCsvRow(rowForJohn!)[headers.indexOf('City of Residence')]).toBe('Sunnyvale');

        const mariaCols = splitCsvRow(rowForMaria!);
        const johnCols = splitCsvRow(rowForJohn!);
        const waitlistCols = splitCsvRow(rowForWaitlist!);
        const noSerialCols = splitCsvRow(rowForNoSerials!);
        expect(mariaCols).toHaveLength(headers.length);
        expect(mariaCols[headers.indexOf('Estimated Toys (All Ages)')]).toBe('6');
        expect(mariaCols[headers.indexOf('Teen Cards Handed Out')]).toBe('1');
        expect(mariaCols[headers.indexOf('Grocery Card Stores')]).toBe('Safeway ($50)');
        expect(mariaCols[headers.indexOf('Teen Card Stores')]).toBe('Old Navy ($20)');
        expect(mariaCols[headers.indexOf('Gift Card Total ($)')]).toBe('70');
        expect(mariaCols[boyIndex]).toBe('1');
        expect(mariaCols[girlIndex]).toBe('1');
        expect(mariaCols[preferNotToSayIndex]).toBe('0');
        expect(johnCols[boyIndex]).toBe('0');
        expect(johnCols[girlIndex]).toBe('0');
        expect(johnCols[preferNotToSayIndex]).toBe('0');
        expect(johnCols[headers.indexOf('Gift Card Total ($)')]).toBe('0');
        expect(waitlistCols[headers.indexOf('Grocery Cards')]).toBe('0');
        expect(waitlistCols[headers.indexOf('Teen Gift Cards')]).toBe('0');
        expect(noSerialCols[headers.indexOf('Grocery Cards Handed Out')]).toBe('0');
        expect(noSerialCols[headers.indexOf('Teen Cards Handed Out')]).toBe('0');
        expect(noSerialCols[headers.indexOf('Gift Card Total ($)')]).toBe('0');

        createElementSpy.mockRestore();
        global.Blob = originalBlob;
        global.URL.createObjectURL = originalCreateObjectUrl;
    });

    it('shows a non-PII over-limit aggregate badge only when a checked-in family exceeds GC eligibility', () => {
        const { rerender } = render(<HolidayReport />);
        expect(screen.queryByTestId('holiday-report-over-limit-badge')).toBeNull();

        mockRoster = [
            {
                ...mockRegistrations[0],
                id: 'reg-over',
                ticketNumber: 225,
                parentName: 'Private Audit Name',
                groceryCards: 2,
                teenCards: 1,
                giftCards: [
                    { kind: 'grocery', brand: 'walmart', amount: 50 },
                    { kind: 'grocery', brand: 'safeway', amount: 50 },
                    { kind: 'teen', brand: 'target', amount: 25 },
                ],
            },
        ];

        rerender(<HolidayReport />);
        const badge = screen.getByTestId('holiday-report-over-limit-badge');
        expect(badge).toHaveTextContent('1 family over GC limit (+1 extra)');
        const giftSection = screen.getByTestId('holiday-report-gift-cards-section');
        expect(giftSection.textContent).not.toContain('Private Audit Name');
        expect(giftSection.textContent).not.toContain('225');
    });

    it('renders de-identified Event Operations & Timing Analytics without PII', () => {
        render(<HolidayReport />);
        const analytics = screen.getByTestId('holiday-event-analytics-board');
        expect(analytics).toBeInTheDocument();
        expect(screen.getByTestId('analytics-deidentified-badge')).toBeInTheDocument();
        expect(analytics.textContent).not.toContain('Example Parent A');
        expect(analytics.textContent).not.toContain('Example Parent B');
        expect(analytics.textContent).not.toContain('650-555-0101');
    });
});
