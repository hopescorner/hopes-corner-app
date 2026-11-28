import { todayPacificDateString } from '@/lib/utils/date';
import { HolidayAgeGroup } from '@/types/holiday';

export const MAX_HOLIDAY_CHILD_AGE = 18;

function getReferenceParts(referenceDate?: Date): { year: number; month: number; day: number } {
    if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
        return {
            year: referenceDate.getFullYear(),
            month: referenceDate.getMonth() + 1,
            day: referenceDate.getDate(),
        };
    }
    const [year, month, day] = todayPacificDateString()
        .split('-')
        .map((part) => parseInt(part, 10));
    return { year, month, day };
}

function parseHolidayBirthdateParts(
    birthdateStr?: string | null
): { year: number; month: number; day: number } | null {
    if (!birthdateStr || typeof birthdateStr !== 'string') return null;
    const trimmed = birthdateStr.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    const parts = trimmed.split('-').map((part) => parseInt(part, 10));
    const [year, month, day] = parts;
    if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
        probe.getUTCFullYear() !== year ||
        probe.getUTCMonth() !== month - 1 ||
        probe.getUTCDate() !== day
    ) {
        return null;
    }
    return { year, month, day };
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
    referenceDate?: Date
): boolean {
    const birth = parseHolidayBirthdateParts(birthdateStr);
    if (!birth) return false;
    const ref = getReferenceParts(referenceDate);
    return (
        birth.year > ref.year ||
        (birth.year === ref.year &&
            (birth.month > ref.month || (birth.month === ref.month && birth.day > ref.day)))
    );
}

export function calculateAge(
    birthdateStr?: string,
    referenceDate?: Date,
    maxAge: number = MAX_HOLIDAY_CHILD_AGE
): number {
    const birth = parseHolidayBirthdateParts(birthdateStr);
    if (!birth) return 0;

    const ref = getReferenceParts(referenceDate);

    let age = ref.year - birth.year;
    if (ref.month < birth.month || (ref.month === birth.month && ref.day < birth.day)) {
        age--;
    }
    return Math.max(0, Math.min(maxAge, age));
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
    referenceDate?: Date
): number {
    if (!child) return 0;

    if (
        isValidHolidayBirthdate(child.birthdate) &&
        !isFutureHolidayBirthdate(child.birthdate, referenceDate)
    ) {
        return calculateAge(child.birthdate as string, referenceDate, MAX_HOLIDAY_CHILD_AGE);
    }

    const stored = child.age;
    if (typeof stored === 'number' && Number.isFinite(stored)) {
        return Math.max(0, Math.min(MAX_HOLIDAY_CHILD_AGE, Math.floor(stored)));
    }

    return 0;
}

export function resolveHolidayChildAgeGroup(
    child: HolidayChildAgeSource | null | undefined,
    referenceDate?: Date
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

export function calculateRecommendedCards(
    children: Array<HolidayChildAgeSource>,
    referenceDate?: Date
): {
    groceryCards: number;
    teenCards: number;
} {
    const teenCards = children.filter((c) =>
        isTeen14Plus(resolveHolidayChildAge(c, referenceDate))
    ).length;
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
