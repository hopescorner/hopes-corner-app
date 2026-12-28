import { describe, it, expect } from 'vitest';
import {
    isHalloweenSeason,
    isTurkeySeason,
    getLastThursdayOfNovember,
    getTurkeySeasonEnd,
    getAnniversaryDetails,
    getAnniversaryForYear,
    getOrdinalSuffix,
    isAnniversarySeason,
    getYearInReviewClickedStorageKey,
    getYearInReviewDetails,
    isYearInReviewSeason,
} from '@/lib/seasonal';

describe('isHalloweenSeason', () => {
    it('returns true during October', () => {
        expect(isHalloweenSeason(new Date(2026, 9, 16))).toBe(true);
        expect(isHalloweenSeason(new Date(2026, 9, 31))).toBe(true);
        expect(isHalloweenSeason(new Date(2026, 9, 1))).toBe(true);
    });

    it('reverts to false on Nov 1st', () => {
        expect(isHalloweenSeason(new Date(2026, 10, 1))).toBe(false);
        expect(isHalloweenSeason(new Date(2026, 10, 15))).toBe(false);
    });

    it('returns false outside October', () => {
        expect(isHalloweenSeason(new Date(2026, 0, 15))).toBe(false);
        expect(isHalloweenSeason(new Date(2026, 6, 4))).toBe(false);
        expect(isHalloweenSeason(new Date(2026, 11, 25))).toBe(false);
    });

    it('repeats every year (year-over-year, no year check)', () => {
        for (const year of [2024, 2025, 2026, 2027, 2030]) {
            expect(isHalloweenSeason(new Date(year, 9, 20))).toBe(true);
            expect(isHalloweenSeason(new Date(year, 10, 1))).toBe(false);
        }
    });
});

// Nov 2026: Nov 1 is a Sunday, so Thursdays are 5, 12, 19, 26 and the
// last Thursday is the 26th. Nov 15 (Sunday) through Thu Nov 26 is active.
describe('getLastThursdayOfNovember', () => {
    it('returns 26 for 2026', () => {
        expect(getLastThursdayOfNovember(2026)).toBe(26);
        // Verify the returned day really is a Thursday (getDay 4).
        expect(new Date(2026, 10, 26).getDay()).toBe(4);
    });

    it('always returns a Thursday between the 24th and 30th', () => {
        for (let year = 2024; year <= 2035; year++) {
            const last = getLastThursdayOfNovember(year);
            expect(last).toBeGreaterThanOrEqual(24);
            expect(last).toBeLessThanOrEqual(30);
            expect(new Date(year, 10, last).getDay()).toBe(4);
            // Adding 7 days must leave November.
            expect(last + 7).toBeGreaterThan(30);
        }
    });

    it('getTurkeySeasonEnd matches the last Thursday', () => {
        expect(getTurkeySeasonEnd(2026)).toBe(26);
    });
});

describe('isTurkeySeason', () => {
    it('is inactive before November 15th', () => {
        expect(isTurkeySeason(new Date(2026, 10, 14))).toBe(false);
        expect(isTurkeySeason(new Date(2026, 10, 1))).toBe(false);
        expect(isTurkeySeason(new Date(2026, 10, 10))).toBe(false);
    });

    it('is active from November 15th through the last Thursday (Nov 26, 2026)', () => {
        expect(isTurkeySeason(new Date(2026, 10, 15))).toBe(true);
        expect(isTurkeySeason(new Date(2026, 10, 20))).toBe(true);
        expect(isTurkeySeason(new Date(2026, 10, 26))).toBe(true);
    });

    it('disappears after the last Thursday', () => {
        expect(isTurkeySeason(new Date(2026, 10, 27))).toBe(false);
        expect(isTurkeySeason(new Date(2026, 10, 30))).toBe(false);
    });

    it('is inactive outside November', () => {
        expect(isTurkeySeason(new Date(2026, 9, 20))).toBe(false);
        expect(isTurkeySeason(new Date(2026, 11, 1))).toBe(false);
        expect(isTurkeySeason(new Date(2026, 0, 15))).toBe(false);
    });

    it('repeats every year with the computed last Thursday (year-over-year)', () => {
        for (let year = 2024; year <= 2032; year++) {
            const end = getLastThursdayOfNovember(year);
            expect(isTurkeySeason(new Date(year, 10, 14))).toBe(false);
            expect(isTurkeySeason(new Date(year, 10, 15))).toBe(true);
            expect(isTurkeySeason(new Date(year, 10, end))).toBe(true);
            if (end < 30) {
                expect(isTurkeySeason(new Date(year, 10, end + 1))).toBe(false);
            }
            expect(isTurkeySeason(new Date(year, 11, 1))).toBe(false);
        }
    });
});

describe('isAnniversarySeason', () => {
    it('is active from Jan 19 through Jan 28 inclusive every year starting 2027', () => {
        for (let year = 2027; year <= 2045; year++) {
            expect(isAnniversarySeason(`${year}-01-18`)).toBe(false);
            expect(isAnniversarySeason(`${year}-01-19`)).toBe(true);
            expect(isAnniversarySeason(`${year}-01-21`)).toBe(true);
            expect(isAnniversarySeason(`${year}-01-28`)).toBe(true);
            expect(isAnniversarySeason(`${year}-01-29`)).toBe(false);
            expect(isAnniversarySeason(`${year}-07-04`)).toBe(false);
        }
    });

    it('is inactive before the first anniversary and for invalid dates', () => {
        expect(isAnniversarySeason('2026-01-21')).toBe(false);
        expect(isAnniversarySeason('2026-12-27')).toBe(false);
        expect(isAnniversarySeason('')).toBe(false);
        expect(isAnniversarySeason('not-a-date')).toBe(false);
    });
});

describe('anniversary details', () => {
    it('formats ordinal suffixes including 11th/12th/13th exceptions', () => {
        const expected: Record<number, string> = {
            1: 'st', 2: 'nd', 3: 'rd', 4: 'th', 10: 'th',
            11: 'th', 12: 'th', 13: 'th', 21: 'st', 22: 'nd', 23: 'rd',
            101: 'st', 111: 'th', 112: 'th', 113: 'th',
        };
        for (const [value, suffix] of Object.entries(expected)) {
            expect(getOrdinalSuffix(Number(value))).toBe(suffix);
        }
    });

    it('builds dynamic text for the 1st, 2nd, 3rd, and later anniversaries', () => {
        const first = getAnniversaryForYear(2027)!;
        expect(first.years).toBe(1);
        expect(first.heading).toBe('We are celebrating turning one!');
        expect(first.badgeLabel).toBe('Jan 21 • 1st Anniversary');
        expect(first.turningLabel).toBe('Turning 1!');
        expect(first.yearsLabel).toBe('1 Year!');
        expect(first.message).toBe("Happy 1st Anniversary, Hope's Corner App! One year of meals, showers, laundry, bikes, and community.");
        expect(first.startDate).toBe('2027-01-19');
        expect(first.endDate).toBe('2027-01-28');

        for (const [year, years, ordinal] of [
            [2028, 2, '2nd'],
            [2029, 3, '3rd'],
            [2030, 4, '4th'],
            [2037, 11, '11th'],
            [2047, 21, '21st'],
        ] as const) {
            const details = getAnniversaryForYear(year)!;
            expect(details.years).toBe(years);
            expect(details.ordinal).toBe(ordinal);
            expect(details.heading).toBe(`We are celebrating turning ${years}!`);
            expect(details.badgeLabel).toBe(`Jan 21 • ${ordinal} Anniversary`);
            expect(details.turningLabel).toBe(`Turning ${years}!`);
            expect(details.yearsLabel).toBe(`${years} Years!`);
            expect(details.message).toBe(`Happy ${ordinal} Anniversary, Hope's Corner App! ${years} years of meals, showers, laundry, bikes, and community.`);
            expect(details.imageAlt).toBe(`Colorful ${ordinal} anniversary fiesta piñata`);
            expect(details.storageKey).toBe(`hopes-corner:anniversary-pinata:${year}`);
            expect(details.startDate).toBe(`${year}-01-19`);
            expect(details.endDate).toBe(`${year}-01-28`);
        }
    });

    it('gives each year its own storage key and returns null outside windows or before launch', () => {
        expect(getAnniversaryForYear(2026)).toBeNull();
        expect(getAnniversaryForYear(2025)).toBeNull();
        expect(getAnniversaryDetails('2027-01-21')?.storageKey).not.toBe(
            getAnniversaryDetails('2028-01-21')?.storageKey,
        );
        expect(getAnniversaryDetails('2028-01-20')?.years).toBe(2);
        expect(getAnniversaryDetails('2028-02-01')).toBeNull();
    });
});

describe('isYearInReviewSeason', () => {
    it('is active Dec 27 through Jan 5 inclusive every year', () => {
        for (const year of [2026, 2027, 2030]) {
            expect(isYearInReviewSeason(`${year}-12-26`)).toBe(false);
            expect(isYearInReviewSeason(`${year}-12-27`)).toBe(true);
            expect(isYearInReviewSeason(`${year}-12-31`)).toBe(true);
        }
        for (const year of [2027, 2028, 2031]) {
            expect(isYearInReviewSeason(`${year}-01-01`)).toBe(true);
            expect(isYearInReviewSeason(`${year}-01-05`)).toBe(true);
            expect(isYearInReviewSeason(`${year}-01-06`)).toBe(false);
        }
        // January 2026 would recap 2025, before the app launched.
        expect(isYearInReviewSeason('2026-01-03')).toBe(false);
    });

    it('returns previous-year details in January and current-year details in December', () => {
        expect(getYearInReviewDetails('2026-12-28')).toEqual({
            year: 2026,
            startDate: '2026-12-27',
            endDate: '2027-01-05',
        });
        expect(getYearInReviewDetails('2027-01-03')).toEqual({
            year: 2026,
            startDate: '2026-12-27',
            endDate: '2027-01-05',
        });
        expect(getYearInReviewDetails('2027-12-31')?.year).toBe(2027);
        expect(getYearInReviewDetails('2026-12-26')).toBeNull();
        expect(getYearInReviewDetails('2026-01-03')).toBeNull();
        expect(getYearInReviewDetails('2027-01-06')).toBeNull();
    });

    it('uses a per-year clicked storage key for the invite animation', () => {
        expect(getYearInReviewClickedStorageKey(2026)).toBe('hopes-corner:year-in-review-clicked:2026');
        expect(getYearInReviewClickedStorageKey(2027)).not.toBe(getYearInReviewClickedStorageKey(2026));
    });
});
