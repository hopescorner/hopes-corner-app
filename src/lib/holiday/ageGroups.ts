import { todayPacificDateString } from '@/lib/utils/date';
import { HolidayAgeGroup } from '@/types/holiday';

export const MAX_HOLIDAY_CHILD_AGE = 18;

let cachedRefDateStr = '';
let cachedRefParts: { year: number; month: number; day: number } = { year: 0, month: 0, day: 0 };

function getReferenceParts(referenceDate?: Date | string): { year: number; month: number; day: number } {
    if (typeof referenceDate === 'string') {
        const parsed = parseHolidayBirthdateParts(referenceDate);
        if (parsed) return parsed;
    }
    if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
        return {
            year: referenceDate.getFullYear(),
            month: referenceDate.getMonth() + 1,
            day: referenceDate.getDate(),
        };
    }
    const todayStr = todayPacificDateString();
    if (todayStr === cachedRefDateStr) {
        return cachedRefParts;
    }
    cachedRefDateStr = todayStr;
    cachedRefParts = {
        year: parseInt(todayStr.slice(0, 4), 10),
        month: parseInt(todayStr.slice(5, 7), 10),
        day: parseInt(todayStr.slice(8, 10), 10),
    };
    return cachedRefParts;
}

function daysInCalendarMonth(year: number, month: number): number {
    switch (month) {
        case 2:
            return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
        case 4:
        case 6:
        case 9:
        case 11:
            return 30;
        default:
            return 31;
    }
}

function parseHolidayBirthdateParts(
    birthdateStr?: string | null
): { year: number; month: number; day: number } | null {
    if (!birthdateStr || typeof birthdateStr !== 'string') return null;
    const trimmed = birthdateStr.trim();
    if (trimmed.length !== 10 || trimmed[4] !== '-' || trimmed[7] !== '-') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    const year = parseInt(trimmed.slice(0, 4), 10);
    const month = parseInt(trimmed.slice(5, 7), 10);
    const day = parseInt(trimmed.slice(8, 10), 10);
    if (month < 1 || month > 12 || day < 1 || day > daysInCalendarMonth(year, month)) {
        return null;
    }
    return { year, month, day };
}

function isBirthAfterReference(
    birth: { year: number; month: number; day: number },
    ref: { year: number; month: number; day: number }
): boolean {
    return (
        birth.year > ref.year ||
        (birth.year === ref.year &&
            (birth.month > ref.month || (birth.month === ref.month && birth.day > ref.day)))
    );
}

function computeClampedAgeFromParts(
    birth: { year: number; month: number; day: number },
    ref: { year: number; month: number; day: number },
    maxAge: number
): number {
    let age = ref.year - birth.year;
    if (ref.month < birth.month || (ref.month === birth.month && ref.day < birth.day)) {
        age--;
    }
    return Math.max(0, Math.min(maxAge, age));
}

/**
 * A birthdate is only usable for age math when it is a real YYYY-MM-DD
 * calendar date. Anything else (empty, partial, MM/DD/YYYY, timestamps with
 * extra components, impossible dates like Feb 30) must not silently coerce a
 * child's age to 0.
 */
export function isValidHolidayBirthdate(birthdateStr?: string | null): boolean {
    return parseHolidayBirthdateParts(birthdateStr) !== null;
}

export function isFutureHolidayBirthdate(
    birthdateStr?: string | null,
    referenceDate?: Date | string
): boolean {
    const birth = parseHolidayBirthdateParts(birthdateStr);
    if (!birth) return false;
    const ref = getReferenceParts(referenceDate);
    return isBirthAfterReference(birth, ref);
}

export function calculateAge(
    birthdateStr?: string,
    referenceDate?: Date | string,
    maxAge: number = MAX_HOLIDAY_CHILD_AGE
): number {
    const birth = parseHolidayBirthdateParts(birthdateStr);
    if (!birth) return 0;

    const ref = getReferenceParts(referenceDate);
    return computeClampedAgeFromParts(birth, ref, maxAge);
}

export interface HolidayChildAgeSource {
    age?: number | null;
    birthdate?: string | null;
    ageGroup?: HolidayAgeGroup | null;
}

/**
 * Resolve the age to display and use for business rules for a holiday child.
 * When a real non-future YYYY-MM-DD birthdate is available, it is always the
 * source of truth (matching public.holiday_child_age in Postgres), so a stored
 * 0 or stale/mistyped age can never hide the child's real age. Falls back to a
 * valid stored age when no usable birthdate is on file.
 */
export function resolveHolidayChildAge(
    child: HolidayChildAgeSource | null | undefined,
    referenceDate?: Date | string
): number {
    if (!child) return 0;

    const birth = parseHolidayBirthdateParts(child.birthdate);
    if (birth) {
        const ref = getReferenceParts(referenceDate);
        if (!isBirthAfterReference(birth, ref)) {
            return computeClampedAgeFromParts(birth, ref, MAX_HOLIDAY_CHILD_AGE);
        }
    }

    const stored = child.age;
    if (typeof stored === 'number' && Number.isFinite(stored)) {
        return Math.max(0, Math.min(MAX_HOLIDAY_CHILD_AGE, Math.floor(stored)));
    }

    return 0;
}

export function resolveHolidayChildAgeGroup(
    child: HolidayChildAgeSource | null | undefined,
    referenceDate?: Date | string
): HolidayAgeGroup {
    return getHolidayAgeGroup(resolveHolidayChildAge(child, referenceDate));
}

export function getHolidayAgeGroup(age: number): HolidayAgeGroup {
    const clampedAge = Math.max(0, Math.min(MAX_HOLIDAY_CHILD_AGE, Math.floor(age)));
    if (clampedAge <= 1) return 'infant';
    if (clampedAge <= 4) return 'toddler';
    if (clampedAge <= 12) return 'child';
    if (clampedAge === 13) return 'teen_13';
    if (clampedAge === 14) return 'teen_14';
    if (clampedAge === 15) return 'teen_15';
    return 'teen_16_18';
}

export function isTeen14Plus(age: number): boolean {
    return age >= 14 && age <= MAX_HOLIDAY_CHILD_AGE;
}

export function getTeenCardCountForAge(age: number): number {
    if (age >= 15 && age <= MAX_HOLIDAY_CHILD_AGE) return 2;
    if (age >= 13 && age <= 14) return 1;
    return 0;
}

export function calculateRecommendedCards(
    children: Array<HolidayChildAgeSource>,
    referenceDate?: Date | string
): {
    groceryCards: number;
    teenCards: number;
} {
    let teenCards = 0;
    for (const child of children) {
        teenCards += getTeenCardCountForAge(resolveHolidayChildAge(child, referenceDate));
    }
    return {
        groceryCards: children.length > 0 ? 1 : 0,
        teenCards,
    };
}

/**
 * Returns the number of toys a child in this age group should receive.
 *
 * Toy counts per age group:
 *   Infant  (0–1)  → 3 toys
 *   Toddler (2–4)  → 4 toys
 *   Child   (5–12) → 3 toys
 *   Teen 13–18     → 2 toys
 */
export function getToysForAgeGroup(group: HolidayAgeGroup): number | null {
    switch (group) {
        case 'infant':
            return 3;
        case 'toddler':
            return 4;
        case 'child':
            return 3;
        case 'teen_13':
        case 'teen_14':
        case 'teen_15':
        case 'teen_16_18':
            return 2;
        default:
            return null;
    }
}

export function formatAgeGroupLabel(group: HolidayAgeGroup): string {
    switch (group) {
        case 'infant':
            return 'Infant (0-1)';
        case 'toddler':
            return 'Toddler (2-4)';
        case 'child':
            return 'Child (5-12)';
        case 'teen_13':
            return 'Teen (13)';
        case 'teen_14':
            return 'Teen (14)';
        case 'teen_15':
            return 'Teen (15)';
        case 'teen_16_18':
            return 'Teen (16-18)';
        default:
            return group;
    }
}
