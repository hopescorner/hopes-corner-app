import { describe, it, expect } from 'vitest';
import {
    calculateAge,
    getHolidayAgeGroup,
    getToysForAgeGroup,
    isTeen14Plus,
    getTeenCardCountForAge,
    calculateRecommendedCards,
    formatAgeGroupLabel,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
    isValidHolidayBirthdate,
} from '../ageGroups';

describe('Holiday ageGroups utilities', () => {
    describe('calculateAge', () => {
        it('returns 0 for empty or invalid birthdate', () => {
            expect(calculateAge('')).toBe(0);
            expect(calculateAge(undefined)).toBe(0);
            expect(calculateAge('invalid-date')).toBe(0);
        });

        it('calculates calendar age without UTC midnight date shift in Pacific Time', () => {
            // Reference: 2026-08-31
            const refDate = new Date(2026, 7, 31); // Month is 0-indexed (7 = August)
            
            // Birthday is tomorrow (2012-09-01) -> child is still 13 years old today, turns 14 tomorrow
            expect(calculateAge('2012-09-01', refDate)).toBe(13);
            
            // Birthday is today (2012-08-31) -> child turns 14 today
            expect(calculateAge('2012-08-31', refDate)).toBe(14);
            
            // Birthday was yesterday (2012-08-30) -> child is 14
            expect(calculateAge('2012-08-30', refDate)).toBe(14);
        });

        it('clamps age between 0 and 18', () => {
            expect(calculateAge('2050-01-01')).toBe(0);
            expect(calculateAge('1990-01-01')).toBe(18);
        });

        it('supports an explicit cap for over-age detection', () => {
            expect(calculateAge('1990-01-01', new Date(), 120)).toBeGreaterThanOrEqual(18);
        });

    });

    describe('getHolidayAgeGroup', () => {
        it('assigns 0 and 1 to infant', () => {
            expect(getHolidayAgeGroup(0)).toBe('infant');
            expect(getHolidayAgeGroup(1)).toBe('infant');
        });

        it('assigns 2 through 4 to toddler', () => {
            expect(getHolidayAgeGroup(2)).toBe('toddler');
            expect(getHolidayAgeGroup(3)).toBe('toddler');
            expect(getHolidayAgeGroup(4)).toBe('toddler');
        });

        it('assigns 5 through 12 to child', () => {
            expect(getHolidayAgeGroup(5)).toBe('child');
            expect(getHolidayAgeGroup(8)).toBe('child');
            expect(getHolidayAgeGroup(12)).toBe('child');
        });

        it('assigns 13 to teen_13', () => {
            expect(getHolidayAgeGroup(13)).toBe('teen_13');
        });

        it('assigns 14 to teen_14', () => {
            expect(getHolidayAgeGroup(14)).toBe('teen_14');
        });

        it('assigns 15 to teen_15', () => {
            expect(getHolidayAgeGroup(15)).toBe('teen_15');
        });

        it('assigns ages 16 through 18 to teen_16_18', () => {
            expect(getHolidayAgeGroup(16)).toBe('teen_16_18');
            expect(getHolidayAgeGroup(17)).toBe('teen_16_18');
            expect(getHolidayAgeGroup(18)).toBe('teen_16_18');
        });
    });

    describe('isTeen14Plus', () => {
        it('returns true for ages 14 through 18', () => {
            expect(isTeen14Plus(14)).toBe(true);
            expect(isTeen14Plus(15)).toBe(true);
            expect(isTeen14Plus(16)).toBe(true);
            expect(isTeen14Plus(17)).toBe(true);
            expect(isTeen14Plus(18)).toBe(true);
        });

        it('returns false for ages under 14 or above 18', () => {
            expect(isTeen14Plus(0)).toBe(false);
            expect(isTeen14Plus(13)).toBe(false);
            expect(isTeen14Plus(19)).toBe(false);
        });
    });

    describe('getTeenCardCountForAge', () => {
        it('returns 0 for ages 0-12, 1 for ages 13-14, 2 for ages 15-18, and 0 above 18', () => {
            for (const age of [0, 5, 12, 19]) {
                expect(getTeenCardCountForAge(age)).toBe(0);
            }
            expect(getTeenCardCountForAge(13)).toBe(1);
            expect(getTeenCardCountForAge(14)).toBe(1);
            expect(getTeenCardCountForAge(15)).toBe(2);
            expect(getTeenCardCountForAge(16)).toBe(2);
            expect(getTeenCardCountForAge(17)).toBe(2);
            expect(getTeenCardCountForAge(18)).toBe(2);
        });
    });

    describe('calculateRecommendedCards', () => {
        it('returns 0 cards if no children', () => {
            expect(calculateRecommendedCards([])).toEqual({ groceryCards: 0, teenCards: 0 });
        });

        it('allocates 1 grocery card and 0 teen cards when no children are 13+', () => {
            const children = [{ age: 1 }, { age: 6 }, { age: 12 }];
            expect(calculateRecommendedCards(children)).toEqual({ groceryCards: 1, teenCards: 0 });
        });

        it('allocates 1 grocery card, 1 teen card for ages 13-14, and 2 teen cards for ages 15-18', () => {
            const ref = new Date(2026, 11, 20);
            const children = [
                { age: 3 },
                { age: 13 },
                { age: 14 },
                { age: 0, birthdate: '2011-03-15' },
                { age: 17 },
                { age: 18 },
            ];
            expect(calculateRecommendedCards(children, ref)).toEqual({ groceryCards: 1, teenCards: 8 });
        });
    });

    describe('formatAgeGroupLabel', () => {
        it('formats all age group keys nicely', () => {
            expect(formatAgeGroupLabel('infant')).toBe('Infant (0-1)');
            expect(formatAgeGroupLabel('toddler')).toBe('Toddler (2-4)');
            expect(formatAgeGroupLabel('child')).toBe('Child (5-12)');
            expect(formatAgeGroupLabel('teen_13')).toBe('Teen (13)');
            expect(formatAgeGroupLabel('teen_14')).toBe('Teen (14)');
            expect(formatAgeGroupLabel('teen_15')).toBe('Teen (15)');
            expect(formatAgeGroupLabel('teen_16_18')).toBe('Teen (16-18)');
        });
    });

    describe('resolveHolidayChildAge', () => {
        const ref = new Date(2026, 11, 20); // 2026-12-20 event reference

        it('returns the stored age when it is a valid whole number', () => {
            expect(resolveHolidayChildAge({ age: 7, birthdate: '2019-01-01' }, ref)).toBe(7);
            expect(resolveHolidayChildAge({ age: 14 }, ref)).toBe(14);
            expect(resolveHolidayChildAge({ age: 18, birthdate: '2008-01-01' }, ref)).toBe(18);
        });

        it('does NOT show 0y for an older child when stored age is 0 but birthdate is older', () => {
            // a stored 0 (or missing age) must not hide an older child when a real birthdate is available
            expect(resolveHolidayChildAge({ age: 0, birthdate: '2010-05-04' }, ref)).toBe(16);
            expect(resolveHolidayChildAge({ age: null, birthdate: '2012-01-01' }, ref)).toBe(14);
            expect(resolveHolidayChildAge({ birthdate: '2015-12-19' }, ref)).toBe(11);
        });

        it('renders a genuine infant as 0, not an error', () => {
            expect(resolveHolidayChildAge({ age: 0, birthdate: '2026-12-01' }, ref)).toBe(0);
            expect(resolveHolidayChildAge({ age: 0 }, ref)).toBe(0);
        });

        it('prefers a real non-future birthdate even when stored age is stale or mistyped', () => {
            expect(resolveHolidayChildAge({ age: 3, birthdate: '2011-03-15' }, ref)).toBe(15);
            expect(resolveHolidayChildAge({ age: 5, birthdate: '2026-12-01' }, ref)).toBe(0);
        });

        it('falls back to stored age when birthdate is missing, invalid, or in the future', () => {
            expect(resolveHolidayChildAge({ age: 9, birthdate: '' }, ref)).toBe(9);
            expect(resolveHolidayChildAge({ age: 9, birthdate: null }, ref)).toBe(9);
            expect(resolveHolidayChildAge({ age: 9, birthdate: '12/01/2026' }, ref)).toBe(9);
            expect(resolveHolidayChildAge({ age: 9, birthdate: 'not-a-date' }, ref)).toBe(9);
            expect(resolveHolidayChildAge({ age: 9, birthdate: '2050-01-01' }, ref)).toBe(9);
        });

        it('resolves ageGroup from the resolved age so stored infant group does not stick to older children', () => {
            expect(
                resolveHolidayChildAgeGroup({ age: 0, birthdate: '2011-03-15', ageGroup: 'infant' }, ref)
            ).toBe('teen_15');
            expect(
                resolveHolidayChildAgeGroup({ age: 0, birthdate: '2013-05-14', ageGroup: 'infant' }, ref)
            ).toBe('teen_13');
            expect(
                resolveHolidayChildAgeGroup({ age: 0, birthdate: '2017-12-19', ageGroup: 'infant' }, ref)
            ).toBe('child');
        });

        it('returns 0 for a null/empty child', () => {
            expect(resolveHolidayChildAge(null, ref)).toBe(0);
            expect(resolveHolidayChildAge(undefined, ref)).toBe(0);
            expect(resolveHolidayChildAge({}, ref)).toBe(0);
        });

        it('clamps to the holiday age range and floors fractional values', () => {
            expect(resolveHolidayChildAge({ age: 99 }, ref)).toBe(18);
            expect(resolveHolidayChildAge({ age: -3 }, ref)).toBe(0);
            expect(resolveHolidayChildAge({ age: NaN as unknown as number }, ref)).toBe(0);
        });
    });

    describe('getToysForAgeGroup', () => {
        it('returns 2 toys for infants (0-1)', () => {
            expect(getToysForAgeGroup('infant')).toBe(2);
        });

        it('returns 4 toys for toddlers (2-4)', () => {
            expect(getToysForAgeGroup('toddler')).toBe(4);
        });

        it('returns 4 toys for children (5-12)', () => {
            expect(getToysForAgeGroup('child')).toBe(4);
        });

        it('returns 3 toys for teen_13', () => {
            expect(getToysForAgeGroup('teen_13')).toBe(3);
        });

        it('returns 3 toys for teens 14-18', () => {
            expect(getToysForAgeGroup('teen_14')).toBe(3);
            expect(getToysForAgeGroup('teen_15')).toBe(3);
            expect(getToysForAgeGroup('teen_16_18')).toBe(3);
        });
    });

    describe('isValidHolidayBirthdate', () => {
        it('accepts real YYYY-MM-DD calendar dates', () => {
            expect(isValidHolidayBirthdate('2010-05-04')).toBe(true);
            expect(isValidHolidayBirthdate('2026-02-28')).toBe(true);
            expect(isValidHolidayBirthdate('2024-02-29')).toBe(true); // leap day
        });

        it('rejects empty, partial, wrong-format, and impossible dates', () => {
            expect(isValidHolidayBirthdate('')).toBe(false);
            expect(isValidHolidayBirthdate(null)).toBe(false);
            expect(isValidHolidayBirthdate(undefined)).toBe(false);
            expect(isValidHolidayBirthdate('2010-5-4')).toBe(false);
            expect(isValidHolidayBirthdate('05/04/2010')).toBe(false);
            expect(isValidHolidayBirthdate('2010-05-04T00:00:00Z')).toBe(false);
            expect(isValidHolidayBirthdate('2010-02-30')).toBe(false);
            expect(isValidHolidayBirthdate('2010-13-01')).toBe(false);
            expect(isValidHolidayBirthdate('2025-02-29')).toBe(false); // not a leap year
        });
    });

    describe('Holiday Constants and Slot Capacity Logic', () => {
        it('defines 15 20-minute time slots between 9am and 2pm', async () => {
            const { HOLIDAY_TIME_SLOTS } = await import('../constants');
            expect(HOLIDAY_TIME_SLOTS).toHaveLength(15);
            expect(HOLIDAY_TIME_SLOTS[0].id).toBe('09:00 AM - 09:20 AM');
            expect(HOLIDAY_TIME_SLOTS[14].id).toBe('01:40 PM - 02:00 PM');
        });

        it('getNextAvailableHolidaySlot finds the first slot under 16 parents', async () => {
            const { getNextAvailableHolidaySlot, HOLIDAY_TIME_SLOTS } = await import('../constants');
            
            // Empty
            expect(getNextAvailableHolidaySlot({})).toBe('09:00 AM - 09:20 AM');

            // Slot 1 full with 16
            const counts: Record<string, number> = {
                '09:00 AM - 09:20 AM': 16,
            };
            expect(getNextAvailableHolidaySlot(counts)).toBe('09:20 AM - 09:40 AM');

            // All slots full
            for (const slot of HOLIDAY_TIME_SLOTS) {
                counts[slot.id] = 16;
            }
            expect(getNextAvailableHolidaySlot(counts)).toBeNull();
        });
    });
});
