import { describe, expect, it } from 'vitest';
import {
    computeHolidayEventAnalytics,
    formatClockMinutes,
    pacificClockMinutes,
    parseHolidayTimeSlotRange,
} from '../eventAnalytics';
import type { HolidayRegistration } from '@/types/holiday';

function makeReg(overrides: Partial<HolidayRegistration> = {}): HolidayRegistration {
    return {
        id: 'reg-1',
        ticketNumber: 10,
        eventYear: 2026,
        parentName: 'Private Family',
        phone: '(650) 555-0100',
        city: 'Mountain View',
        housingStatus: 'house_apartment',
        incomeRange: '0_40k',
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'en',
        status: 'checked_in',
        groceryCards: 1,
        teenCards: 0,
        recordedCardCount: 1,
        checkedInAt: '2026-12-20T16:50:00Z',
        updatedAt: '2026-12-20T17:02:00Z',
        children: [{ id: 'c1', name: 'Kid', age: 7, ageGroup: 'child' }],
        createdAt: '2026-12-01T12:00:00Z',
        ...overrides,
    };
}

describe('eventAnalytics helpers', () => {
    it('parses valid time slot ranges and rejects non-range slots', () => {
        expect(parseHolidayTimeSlotRange('09:00 AM - 09:20 AM')).toEqual({ startMinutes: 540, endMinutes: 560 });
        expect(parseHolidayTimeSlotRange('12:40 PM - 01:00 PM')).toEqual({ startMinutes: 760, endMinutes: 780 });
        expect(parseHolidayTimeSlotRange('Waitlist')).toBeNull();
        expect(parseHolidayTimeSlotRange('bad')).toBeNull();
    });

    it('converts UTC timestamps to Pacific clock minutes and formats them', () => {
        const parsed = pacificClockMinutes('2026-12-20T17:39:00Z');
        expect(parsed?.date).toBe('2026-12-20');
        expect(parsed?.minutes).toBe(579);
        expect(formatClockMinutes(579)).toBe('9:39 AM');
        expect(formatClockMinutes(780)).toBe('1:00 PM');
        expect(pacificClockMinutes(null)).toBeNull();
    });
});

describe('computeHolidayEventAnalytics', () => {
    const sample: HolidayRegistration[] = [
        makeReg({
            id: 'r-early',
            ticketNumber: 17,
            parentName: 'Early Parent',
            timeSlot: '09:20 AM - 09:40 AM',
            checkedInAt: '2026-12-20T17:05:00Z',
            updatedAt: '2026-12-20T17:15:00Z',
            language: 'es',
            children: [{ id: 'c1', name: 'A', age: 8, ageGroup: 'child' }],
        }),
        makeReg({
            id: 'r-ontime',
            ticketNumber: 20,
            parentName: 'OnTime Parent',
            timeSlot: '09:20 AM - 09:40 AM',
            checkedInAt: '2026-12-20T17:25:00Z',
            updatedAt: '2026-12-20T17:40:00Z',
            language: 'en',
            children: [
                { id: 'c2', name: 'B', age: 8, ageGroup: 'child' },
                { id: 'c3', name: 'C', age: 6, ageGroup: 'child' },
                { id: 'c4', name: 'D', age: 4, ageGroup: 'toddler' },
                { id: 'c5', name: 'E', age: 2, ageGroup: 'toddler' },
            ],
        }),
        makeReg({
            id: 'r-late-edit',
            ticketNumber: 46,
            parentName: 'Late PostEdit Parent',
            timeSlot: '09:40 AM - 10:00 AM',
            checkedInAt: '2026-12-20T18:20:00Z',
            updatedAt: '2026-12-20T19:00:00Z',
            language: 'zh',
            groceryCards: 2,
            recordedCardCount: 2,
            children: [{ id: 'c6', name: 'F', age: 9, ageGroup: 'child' }],
        }),
        makeReg({
            id: 'r-waitlist',
            ticketNumber: 241,
            parentName: 'Waitlist Family',
            timeSlot: 'Waitlist',
            checkedInAt: '2026-12-20T17:30:00Z',
            updatedAt: '2026-12-20T17:38:00Z',
        }),
        makeReg({
            id: 'r-noshow',
            ticketNumber: 250,
            parentName: 'NoShow Afternoon',
            timeSlot: '01:00 PM - 01:20 PM',
            status: 'registered',
            checkedInAt: undefined,
            updatedAt: '2026-12-01T12:00:00Z',
        }),
        makeReg({
            id: 'r-negative-dur',
            ticketNumber: 260,
            parentName: 'Clock Skew Parent',
            timeSlot: '09:20 AM - 09:40 AM',
            checkedInAt: '2026-12-20T17:28:00Z',
            updatedAt: '2026-12-20T17:00:00Z',
        }),
    ];

    it('computes punctuality, durations, concurrency, waves, attendance, languages, and strips identifiers by default', () => {
        const result = computeHolidayEventAnalytics(sample, { referenceDate: '2026-12-20' });

        expect(result.checkedInCount).toBe(5);
        expect(result.totalActiveRegistrations).toBe(6);

        expect(result.arrival.sampleCount).toBe(4);
        expect(result.arrival.earlyCount).toBe(1);
        expect(result.arrival.onTimeCount).toBe(2);
        expect(result.arrival.lateCount).toBe(1);
        expect(result.arrival.earliestOutliers[0]).toEqual({
            timeSlot: '09:20 AM - 09:40 AM',
            checkedInLabel: '9:05 AM',
            deltaFromStartMins: -15,
            deltaFromEndMins: -35,
        });
        expect('parentName' in result.arrival.earliestOutliers[0]).toBe(false);
        expect('ticketNumber' in result.arrival.earliestOutliers[0]).toBe(false);

        expect(result.arrival.latestOutliers[0]).toEqual({
            timeSlot: '09:40 AM - 10:00 AM',
            checkedInLabel: '10:20 AM',
            deltaFromStartMins: 40,
            deltaFromEndMins: 20,
        });

        expect(result.duration.sampleCount).toBe(4);
        expect(result.duration.postEditCount).toBe(1);
        expect(result.duration.minMins).toBe(8);
        expect(result.duration.maxMins).toBe(40);
        expect(result.duration.longestOutliers[0]).toMatchObject({
            durationMins: 40,
            likelyPostEdit: true,
        });
        expect('parentName' in result.duration.longestOutliers[0]).toBe(false);
        expect('ticketNumber' in result.duration.longestOutliers[0]).toBe(false);

        expect(result.duration.byFamilySize.map((b) => b.label)).toEqual(['1 child', '4+ children']);
        expect(result.peakConcurrency.peakFamilies).toBe(2);
        expect(result.waves.some((w) => w.label === '9:20 AM' && w.actualCheckIns === 3)).toBe(true);

        expect(result.attendance.totalScheduledBooked).toBe(5);
        expect(result.attendance.totalScheduledCheckedIn).toBe(4);
        expect(result.attendance.totalNoShows).toBe(1);
        expect(result.attendance.morningNoShows).toBe(0);
        expect(result.attendance.afternoonNoShows).toBe(1);
        expect(result.waitlist).toEqual({ total: 1, checkedIn: 1, remaining: 0 });
        expect(result.overLimit).toEqual({ families: 1, extraCards: 1 });
        expect(result.languages.find((l) => l.code === 'es')?.count).toBe(1);
        expect(result.languages.find((l) => l.code === 'zh')?.count).toBe(1);
        expect(result.insights.length).toBeGreaterThanOrEqual(4);
    });

    it('includes ticket numbers and parent names only when includeIdentifiers is true', () => {
        const result = computeHolidayEventAnalytics(sample, {
            includeIdentifiers: true,
            referenceDate: '2026-12-20',
        });
        expect(result.arrival.earliestOutliers[0]).toMatchObject({
            ticketNumber: 17,
            parentName: 'Early Parent',
        });
        expect(result.arrival.latestOutliers[0]).toMatchObject({
            ticketNumber: 46,
            parentName: 'Late PostEdit Parent',
        });
        expect(result.duration.longestOutliers[0]).toMatchObject({
            ticketNumber: 46,
            parentName: 'Late PostEdit Parent',
        });
    });
});
