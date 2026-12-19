import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
        parentName: 'Maria Garcia',
        phone: '650-555-0101',
        city: 'Mountain View',
        housingStatus: 'house_apartment' as const,
        incomeRange: '0_40k' as const,
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'en' as const,
        status: 'checked_in' as const,
        groceryCards: 1,
        teenCards: 1,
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
        parentName: 'John Doe',
        phone: '650-555-0202',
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
        totalGiftsCount: 12,
        giftsHandedOutCount: 8,
        toysHandedOutCount: 7,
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
        expect(screen.getByText('Grocery Cards')).toBeDefined();
        expect(screen.getByText('Teen Gift Cards')).toBeDefined();
        expect(screen.getByText('Attendance Rate')).toBeDefined();

        const giftsSummary = screen.getByTestId('report-gifts-handed-out-summary');
        expect(giftsSummary.textContent).toContain('Event-Day Gifts Handed Out');
        expect(giftsSummary.textContent).toContain('8 / 12 (67%)');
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

    it('renders the family distribution roster table with participant details', () => {
        render(<HolidayReport />);

        expect(screen.getByText('Family Distribution Roster')).toBeDefined();
        expect(screen.getByText('#1')).toBeDefined();
        expect(screen.getByText('Maria Garcia')).toBeDefined();
        expect(screen.getByText('#2')).toBeDefined();
        expect(screen.getByText('John Doe')).toBeDefined();
    });

    it('handles CSV report download on button click with gender category counts', () => {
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
        expect(ticket1Columns).toHaveLength(headers.length);
        expect(ticket1Columns[headers.indexOf('Estimated Toys (All Ages)')]).toBe('7');
        expect(ticket1Columns[headers.indexOf('Teen Cards Handed Out')]).toBe('1');
        expect(ticket1Columns[boyIndex]).toBe('1');
        expect(ticket1Columns[girlIndex]).toBe('1');
        expect(ticket1Columns[preferNotToSayIndex]).toBe('0');
        expect(ticket2Columns[boyIndex]).toBe('0');
        expect(ticket2Columns[girlIndex]).toBe('0');
        expect(ticket2Columns[preferNotToSayIndex]).toBe('0');

        createElementSpy.mockRestore();
        global.Blob = originalBlob;
        global.URL.createObjectURL = originalCreateObjectUrl;
    });
});
