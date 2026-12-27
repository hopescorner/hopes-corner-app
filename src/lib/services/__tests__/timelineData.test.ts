import { describe, it, expect } from 'vitest';
import {
    buildTimelineItems,
    parseClockMinutes,
    pacificMinutesFromTimestamp,
    formatMinutesClock,
    formatMinutesRange,
    filterTimelineItems,
    summarizeTimelineItems,
    computeTimeDomain,
    packSubRows,
    buildServiceHistogram,
    findPeakBin,
    DEFAULT_DOMAIN_START,
    DEFAULT_DOMAIN_END,
    type TimelineItem,
} from '../timelineData';

const DAY = '2026-12-26'; // Saturday, PST (UTC-8)

describe('timelineData time helpers', () => {
    it('parses 24-hour, seconds, and AM/PM clock strings', () => {
        expect(parseClockMinutes('08:30')).toBe(510);
        expect(parseClockMinutes('08:30:00')).toBe(510);
        expect(parseClockMinutes('8:30 AM')).toBe(510);
        expect(parseClockMinutes('12:15 PM')).toBe(735);
        expect(parseClockMinutes('12:05 AM')).toBe(5);
        expect(parseClockMinutes('1:30 pm')).toBe(810);
        expect(parseClockMinutes('24:00')).toBeNull();
        expect(parseClockMinutes('13:00 PM')).toBeNull();
        expect(parseClockMinutes('9:75')).toBeNull();
        expect(parseClockMinutes('')).toBeNull();
        expect(parseClockMinutes(null)).toBeNull();
    });

    it('converts ISO timestamps to Pacific minutes regardless of host timezone', () => {
        // 17:30 UTC on Dec 26 is 09:30 PST (UTC-8)
        expect(pacificMinutesFromTimestamp('2026-12-26T17:30:00.000Z')).toBe(570);
        expect(pacificMinutesFromTimestamp('not-a-date')).toBeNull();
        expect(pacificMinutesFromTimestamp(null)).toBeNull();
    });

    it('formats clock and compact range labels', () => {
        expect(formatMinutesClock(510)).toBe('8:30 AM');
        expect(formatMinutesClock(720)).toBe('12 PM');
        expect(formatMinutesClock(0)).toBe('12 AM');
        expect(formatMinutesRange(510, 540)).toBe('8:30 – 9 AM');
        expect(formatMinutesRange(690, 720)).toBe('11:30 AM – 12 PM');
        expect(formatMinutesRange(720, 750)).toBe('12 – 12:30 PM');
    });
});

describe('buildTimelineItems', () => {
    const guests = [
        { id: 'g1', name: 'John Smith', preferredName: 'Johnny' },
        { id: 'g2', name: 'Maria Garcia' },
        { id: 'g3', firstName: 'Sam', lastName: 'Rivera' },
    ];

    it('filters by selected date across all four services and sorts by slot time, not createdAt', () => {
        const items = buildTimelineItems({
            selectedDate: DAY,
            guests,
            showerRecords: [
                { id: 's-late', guestId: 'g1', time: '10:00', status: 'booked', date: `${DAY}T10:00:00-08:00`, dateKey: DAY, createdAt: `${DAY}T06:00:00-08:00` },
                { id: 's-early', guestId: 'g2', time: '08:00', status: 'done', date: `${DAY}T08:00:00-08:00`, dateKey: DAY, createdAt: `${DAY}T07:55:00-08:00` },
                { id: 's-other', guestId: 'g1', time: '09:00', status: 'booked', date: '2026-12-25T09:00:00-08:00', dateKey: '2026-12-25' },
            ],
            laundryRecords: [
                { id: 'l1', guestId: 'g2', time: '07:30 - 08:30', laundryType: 'onsite', bagNumber: '1042', status: 'washer', date: `${DAY}T07:30:00-08:00`, dateKey: DAY },
            ],
            haircutRecords: [
                { id: 'h1', guestId: 'g3', slotTime: '08:15', stylistName: 'Stylist 2', status: 'assigned', serviceDate: DAY, date: `${DAY}T16:15:00.000Z` },
                { id: 'h-other', guestId: 'g3', slotTime: '09:00', status: 'done', serviceDate: '2026-12-27', date: `${DAY}T17:00:00.000Z` },
            ],
            bicycleRecords: [
                { id: 'b1', guestId: 'g1', date: `${DAY}T18:30:00.000Z`, repairTypes: ['Flat tire'], status: 'in_progress' },
            ],
        });

        expect(items.map((i) => i.recordId)).toEqual(['l1', 's-early', 'h1', 's-late', 'b1']);
        expect(items.find((i) => i.recordId === 's-early')?.guestName).toBe('Maria Garcia');
        expect(items.find((i) => i.recordId === 'h1')?.guestName).toBe('Sam Rivera');
        expect(items.find((i) => i.recordId === 'b1')?.startMinutes).toBe(630); // 18:30 UTC = 10:30 PST
    });

    it('keeps unscheduled shower queue items with null startMinutes and human labels', () => {
        const items = buildTimelineItems({
            selectedDate: DAY,
            guests,
            showerRecords: [
                { id: 'q1', guestId: 'g1', time: null, status: 'waitlisted', date: `${DAY}T12:00:00-08:00`, dateKey: DAY },
                { id: 'u1', guestId: 'missing-guest', time: '09:30:00', status: 'no_show', date: `${DAY}T09:30:00-08:00`, dateKey: DAY },
            ],
        });
        const queue = items.find((i) => i.recordId === 'q1')!;
        expect(queue.startMinutes).toBeNull();
        expect(queue.timeLabel).toBe('Queue');
        expect(queue.statusLabel).toBe('Waitlist');
        expect(queue.statusGroup).toBe('attention');

        const ghost = items.find((i) => i.recordId === 'u1')!;
        expect(ghost.startMinutes).toBe(570);
        expect(ghost.statusGroup).toBe('cancelled');
        expect(ghost.statusLabel).toBe('No-show');
        expect(ghost.guestName).toBe('Unknown Guest');
    });

    it('parses AM/PM laundry slot ranges and defaults end time sensibly', () => {
        const items = buildTimelineItems({
            selectedDate: DAY,
            laundryRecords: [
                { id: 'a', guestId: 'g1', time: '8:30 AM - 9:45 AM', laundryType: 'offsite', status: 'transported', date: `${DAY}T16:30:00Z` },
                { id: 'b', guestId: 'g1', time: '9:00', laundryType: 'onsite', status: 'picked_up', date: `${DAY}T17:00:00Z` },
            ],
        });
        expect(items[0].startMinutes).toBe(510);
        expect(items[0].endMinutes).toBe(585);
        expect(items[0].statusGroup).toBe('active');
        expect(items[0].detail).toContain('Off-site laundry');
        expect(items[1].endMinutes).toBe(600); // +60 min default
        expect(items[1].statusGroup).toBe('completed');
    });

    it('includes bike completion time in detail when finished', () => {
        const items = buildTimelineItems({
            selectedDate: DAY,
            bicycleRecords: [
                { id: 'b1', date: `${DAY}T17:00:00.000Z`, doneAt: `${DAY}T18:15:00.000Z`, status: 'done', repairType: 'Brakes' },
            ],
        });
        expect(items[0].startMinutes).toBe(540); // 9 AM PST
        expect(items[0].detail).toBe('Brakes · Done 10:15 AM');
        expect(items[0].statusGroup).toBe('completed');
    });
});

describe('filtering, summaries, domain, lane packing, and histogram', () => {
    const baseItems = buildTimelineItems({
        selectedDate: DAY,
        guests: [{ id: 'g1', name: 'Alex' }],
        showerRecords: [
            { id: 's1', guestId: 'g1', time: '08:00', status: 'done', date: `${DAY}T08:00:00-08:00`, dateKey: DAY },
            { id: 's2', guestId: 'g1', time: '08:30', status: 'booked', date: `${DAY}T08:30:00-08:00`, dateKey: DAY },
            { id: 's3', guestId: 'g1', time: '08:30', status: 'cancelled', date: `${DAY}T08:30:00-08:00`, dateKey: DAY },
        ],
        laundryRecords: [
            { id: 'l1', guestId: 'g1', time: '08:15 - 09:15', laundryType: 'onsite', status: 'dryer', date: `${DAY}T08:15:00-08:00`, dateKey: DAY },
        ],
    });

    it('filters by service and cancelled visibility', () => {
        expect(filterTimelineItems(baseItems, 'all', false)).toHaveLength(3);
        expect(filterTimelineItems(baseItems, 'all', true)).toHaveLength(4);
        expect(filterTimelineItems(baseItems, 'shower', true)).toHaveLength(3);
        expect(filterTimelineItems(baseItems, 'laundry', false)).toHaveLength(1);
    });

    it('summarizes counts and computes completion rate over non-cancelled items', () => {
        const stats = summarizeTimelineItems(filterTimelineItems(baseItems, 'all', true));
        expect(stats.total).toBe(4);
        expect(stats.completed).toBe(1);
        expect(stats.active).toBe(1);
        expect(stats.scheduled).toBe(1);
        expect(stats.cancelled).toBe(1);
        expect(stats.nonCancelled).toBe(3);
        expect(stats.completionRate).toBe(33);
    });

    it('uses default 7 AM–2 PM domain and expands in whole hours for outlying non-cancelled items', () => {
        expect(computeTimeDomain(filterTimelineItems(baseItems, 'all', false))).toEqual([DEFAULT_DOMAIN_START, DEFAULT_DOMAIN_END]);

        const earlyLate = [
            ...baseItems,
            { ...baseItems[0], startMinutes: 6 * 60 + 40, endMinutes: 6 * 60 + 55 },
            { ...baseItems[0], startMinutes: 15 * 60 + 10, endMinutes: 15 * 60 + 40 },
        ];
        expect(computeTimeDomain(earlyLate)).toEqual([6 * 60, 16 * 60]);

        const cancelledLate = [{ ...baseItems[0], startMinutes: 22 * 60, endMinutes: 22 * 60 + 30, statusGroup: 'cancelled' as const }];
        expect(computeTimeDomain(cancelledLate)).toEqual([DEFAULT_DOMAIN_START, DEFAULT_DOMAIN_END]);
    });

    it('packs overlapping items into separate sub-rows and reuses non-overlapping rows', () => {
        const { positioned, rowCount } = packSubRows(filterTimelineItems(baseItems, 'all', false).filter((i) => i.startMinutes !== null));
        // Timed non-cancelled: l1 8:15–9:15, s1 8:00–8:30, s2 8:30–9:00
        // s1 (8:00–8:30) and l1 (8:15–9:15) overlap -> 2 sub-rows; s2 (8:30–9:00) overlaps l1 -> 2 sub-rows
        expect(rowCount).toBe(2);
        // Consecutive non-overlapping s1 (8:00–8:30) and s2 (8:30–9:00) can share a sub-row
        const s1 = positioned.find((p) => p.item.recordId === 's1')!;
        const s2 = positioned.find((p) => p.item.recordId === 's2')!;
        expect(s1.subRow).toBe(s2.subRow);

        // Verify no two items in the same subRow overlap in time
        const byRow = new Map<number, TimelineItem[]>();
        for (const p of positioned) {
            const arr = byRow.get(p.subRow) || [];
            arr.push(p.item);
            byRow.set(p.subRow, arr);
        }
        for (const arr of byRow.values()) {
            for (let i = 0; i < arr.length; i++) {
                for (let j = i + 1; j < arr.length; j++) {
                    const overlap = arr[i].startMinutes! < arr[j].endMinutes! && arr[j].startMinutes! < arr[i].endMinutes!;
                    expect(overlap).toBe(false);
                }
            }
        }
    });

    it('builds exact 30-minute D3 histogram bins and finds the peak bin', () => {
        const visible = filterTimelineItems(baseItems, 'all', true);
        const domain = computeTimeDomain(visible);
        const bins = buildServiceHistogram(visible, domain);
        expect(bins).toHaveLength((domain[1] - domain[0]) / 30);
        expect(bins[0].start).toBe(domain[0]);
        expect(bins[0].end).toBe(domain[0] + 30);
        for (const b of bins) {
            expect(b.total).toBe(b.byService.shower + b.byService.laundry + b.byService.haircut + b.byService.bicycle);
        }
        // 8:00–8:30 bin contains s1 (shower, 8:00) and l1 (laundry, 8:15) = 2; cancelled s3 excluded
        const eightAmBin = bins.find((b) => b.start === 8 * 60)!;
        expect(eightAmBin.total).toBe(2);
        expect(eightAmBin.byService.shower).toBe(1);
        expect(eightAmBin.byService.laundry).toBe(1);
        expect(findPeakBin(bins)?.start).toBe(8 * 60);
        expect(findPeakBin([])).toBeNull();
    });
});