import { HolidayAgeGroup } from '@/types/holiday';

export const MAX_HOLIDAY_CHILD_AGE = 18;

export function calculateAge(birthdateStr?: string, referenceDate: Date = new Date(), maxAge: number = MAX_HOLIDAY_CHILD_AGE): number {
    if (!isValidHolidayBirthdate(birthdateStr)) return 0;
    const parts = (birthdateStr as string).trim().split('-');
    const birthYear = parseInt(parts[0], 10);
    const birthMonth = parseInt(parts[1], 10);
    const birthDay = parseInt(parts[2], 10);

    const currentYear = referenceDate.getFullYear();
    const currentMonth = referenceDate.getMonth() + 1;
    const currentDay = referenceDate.getDate();

    let age = currentYear - birthYear;
    if (currentMonth < birthMonth || (currentMonth === birthMonth && currentDay < birthDay)) {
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
    if (!birthdateStr || typeof birthdateStr !== 'string') return false;
    const trimmed = birthdateStr.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
    const parts = trimmed.split('-').map((part) => parseInt(part, 10));
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (isNaN(year) || isNaN(month) || isNaN(day)) return false;
    const probe = new Date(Date.UTC(year, month - 1, day));
    return (
        probe.getUTCFullYear() === year &&
        probe.getUTCMonth() === month - 1 &&
        probe.getUTCDate() === day
    );
}

export interface HolidayChildAgeSource {
    age?: number | null;
    birthdate?: string | null;
}

/**
 * Resolve the age to display for a holiday child. The stored age is
 * authoritative when it is a valid whole number, but a stored 0 (or a missing
 * value) must never hide an older child when a real birthdate is available:
 * age is recomputed from birthdate. Both the desktop and mobile views must
 * call this so they render the same value.
 */
export function resolveHolidayChildAge(
    child: HolidayChildAgeSource | null | undefined,
    referenceDate: Date = new Date()
): number {
    if (!child) return 0;

    const hasValidBirthdate = isValidHolidayBirthdate(child.birthdate);
    const computedFromBirthdate = hasValidBirthdate
        ? calculateAge(child.birthdate as string, referenceDate, Number.MAX_SAFE_INTEGER)
        : null;

    const stored = child.age;
    const hasValidStoredAge =
        typeof stored === 'number' && Number.isFinite(stored) && Number.isInteger(stored) && stored >= 0;

    let age: number;
    if (hasValidStoredAge && (stored as number) > 0) {
        age = stored as number;
    } else if (computedFromBirthdate !== null && computedFromBirthdate > 0) {
        age = computedFromBirthdate;
    } else if (hasValidStoredAge) {
        age = stored as number;
    } else {
        age = computedFromBirthdate !== null ? computedFromBirthdate : 0;
    }

    if (!Number.isFinite(age)) return 0;
    return Math.max(0, Math.min(MAX_HOLIDAY_CHILD_AGE, Math.floor(age)));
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

export function calculateRecommendedCards(children: Array<{ age: number }>): {
    groceryCards: number;
    teenCards: number;
} {
    const teenCards = children.filter((c) => isTeen14Plus(c.age)).length;
    return {
        groceryCards: children.length > 0 ? 1 : 0,
        teenCards,
    };
}

export function formatAgeGroupLabel(group: HolidayAgeGroup): string {
    switch (group) {
        case 'infant':
            return 'Infant (0-1)';
        case 'toddler':
            return 'Toddler (1-4)';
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
