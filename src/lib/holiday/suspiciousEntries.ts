import { HOLIDAY_NO_SCHOOL_VALUE } from '@/lib/holiday/constants';
import {
    calculateAge,
    isFutureHolidayBirthdate,
    isValidHolidayBirthdate,
} from '@/lib/holiday/ageGroups';
import { todayPacificDateString } from '@/lib/utils/date';

export type HolidaySuspicionCode =
    | 'same_birthdate'
    | 'birthdates_within_year'
    | 'infant_with_school'
    | 'duplicate_child_name';

export interface HolidaySuspicionChildInput {
    name?: string | null;
    birthdate?: string | null;
    age?: number | '' | null;
    school?: string | null;
}

export interface HolidaySuspicionReason {
    code: HolidaySuspicionCode;
    message: string;
    childIndices: number[];
}

export interface HolidaySuspicionReport {
    isSuspicious: boolean;
    reasons: HolidaySuspicionReason[];
    flaggedChildIndices: Set<number>;
}

interface ParsedBirthdateEntry {
    index: number;
    name: string;
    iso: string;
    formatted: string;
    year: number;
    utcDays: number;
}

const MS_PER_DAY = 86_400_000;

function getReferenceYear(referenceDate?: Date): number {
    if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
        return referenceDate.getFullYear();
    }
    return parseInt(todayPacificDateString().slice(0, 4), 10);
}

export function formatHolidayBirthdateMDY(isoDate: string): string {
    const [year, month, day] = isoDate.trim().split('-');
    if (!year || !month || !day) return isoDate;
    return `${month}/${day}/${year}`;
}

function formatChildDisplayName(name: string | null | undefined, index: number): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    return trimmed || `Child #${index + 1}`;
}

function formatDayGap(daysApart: number): string {
    if (daysApart < 30) {
        return `${daysApart} ${daysApart === 1 ? 'day' : 'days'}`;
    }
    const months = Math.max(1, Math.round(daysApart / 30.4375));
    return `${months} ${months === 1 ? 'month' : 'months'}`;
}

/**
 * Non-blocking heuristic detector that flags holiday child entries that likely
 * contain a birthdate/year typo (e.g. two children given current-year 2026
 * birthdates a few months apart, or an age-0 infant listed with an elementary/
 * high school) and explains why each entry looks suspicious.
 */
export function analyzeHolidayChildrenSuspicion(
    children: ReadonlyArray<HolidaySuspicionChildInput> | null | undefined,
    referenceDate?: Date
): HolidaySuspicionReport {
    const reasons: HolidaySuspicionReason[] = [];
    const flaggedChildIndices = new Set<number>();

    if (!children || children.length === 0) {
        return { isSuspicious: false, reasons, flaggedChildIndices };
    }

    const refYear = getReferenceYear(referenceDate);
    const parsedBirthdates: ParsedBirthdateEntry[] = [];

    children.forEach((child, index) => {
        if (!child) return;
        const rawBirthdate = typeof child.birthdate === 'string' ? child.birthdate.trim() : '';
        if (
            rawBirthdate &&
            isValidHolidayBirthdate(rawBirthdate) &&
            !isFutureHolidayBirthdate(rawBirthdate, referenceDate)
        ) {
            const [year, month, day] = rawBirthdate.split('-').map((n) => parseInt(n, 10));
            const utcDays = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
            parsedBirthdates.push({
                index,
                name: formatChildDisplayName(child.name, index),
                iso: rawBirthdate,
                formatted: formatHolidayBirthdateMDY(rawBirthdate),
                year,
                utcDays,
            });
        }
    });

    // 1. Cluster children whose birthdates fall within 365 days of each other or in the same calendar year
    if (parsedBirthdates.length >= 2) {
        const chronological = [...parsedBirthdates].sort(
            (a, b) => a.utcDays - b.utcDays || a.index - b.index
        );

        const clusters: ParsedBirthdateEntry[][] = [];
        let currentCluster: ParsedBirthdateEntry[] = [chronological[0]];

        for (let i = 1; i < chronological.length; i++) {
            const prev = currentCluster[currentCluster.length - 1];
            const curr = chronological[i];
            const daysApart = curr.utcDays - prev.utcDays;

            if (daysApart < 365 || curr.year === prev.year) {
                currentCluster.push(curr);
            } else {
                if (currentCluster.length >= 2) clusters.push(currentCluster);
                currentCluster = [curr];
            }
        }
        if (currentCluster.length >= 2) {
            clusters.push(currentCluster);
        }

        for (const cluster of clusters) {
            const byFormOrder = [...cluster].sort((a, b) => a.index - b.index);
            const indices = byFormOrder.map((entry) => entry.index);
            indices.forEach((idx) => flaggedChildIndices.add(idx));

            const spanDays = cluster[cluster.length - 1].utcDays - cluster[0].utcDays;
            const allCurrentYear = cluster.every((entry) => entry.year === refYear);

            if (cluster.length === 2) {
                const [first, second] = byFormOrder;
                if (spanDays === 0) {
                    const suffix = allCurrentYear
                        ? `verify twins or ${refYear} birth-year typo`
                        : 'confirm twins or duplicate entry';
                    reasons.push({
                        code: 'same_birthdate',
                        message: `${first.name} & ${second.name} share the same birthdate (${first.formatted}) — ${suffix}`,
                        childIndices: indices,
                    });
                } else {
                    const gap = formatDayGap(spanDays);
                    let detail: string;
                    if (allCurrentYear) {
                        detail = `have birthdates ${gap} apart in ${refYear} — likely current-year typo`;
                    } else if (spanDays < 270) {
                        detail = `have birthdates ${gap} apart — less than 9 months apart`;
                    } else {
                        detail = `have birthdates ${gap} apart — within the same year`;
                    }
                    reasons.push({
                        code: 'birthdates_within_year',
                        message: `${first.name} (${first.formatted}) & ${second.name} (${second.formatted}) ${detail}`,
                        childIndices: indices,
                    });
                }
            } else {
                const labels = byFormOrder.map((e) => `${e.name} (${e.formatted})`).join(', ');
                if (spanDays === 0) {
                    reasons.push({
                        code: 'same_birthdate',
                        message: `${cluster.length} children share the same birthdate: ${labels} — confirm multiples or birth-year typo`,
                        childIndices: indices,
                    });
                } else if (allCurrentYear) {
                    reasons.push({
                        code: 'birthdates_within_year',
                        message: `${cluster.length} children have birthdates in ${refYear}: ${labels} — likely current-year typo`,
                        childIndices: indices,
                    });
                } else {
                    reasons.push({
                        code: 'birthdates_within_year',
                        message: `${cluster.length} children have birthdates within ${formatDayGap(spanDays)}: ${labels} — verify birth years`,
                        childIndices: indices,
                    });
                }
            }
        }
    }

    // 2. Flag infants (age 0–1) who also have a real school name listed (catches single-child 2026 year typos)
    children.forEach((child, index) => {
        if (!child) return;
        const school = typeof child.school === 'string' ? child.school.trim() : '';
        if (!school || school === HOLIDAY_NO_SCHOOL_VALUE) return;

        const rawBirthdate = typeof child.birthdate === 'string' ? child.birthdate.trim() : '';
        const hasUsableBirthdate =
            Boolean(rawBirthdate) &&
            isValidHolidayBirthdate(rawBirthdate) &&
            !isFutureHolidayBirthdate(rawBirthdate, referenceDate);

        const resolvedAge = hasUsableBirthdate
            ? calculateAge(rawBirthdate, referenceDate)
            : typeof child.age === 'number' && Number.isFinite(child.age)
                ? Math.floor(child.age)
                : null;

        if (resolvedAge !== null && resolvedAge >= 0 && resolvedAge <= 1) {
            flaggedChildIndices.add(index);
            const displayName = formatChildDisplayName(child.name, index);
            const datePart = hasUsableBirthdate ? ` (${formatHolidayBirthdateMDY(rawBirthdate)})` : '';
            reasons.push({
                code: 'infant_with_school',
                message: `${displayName} is age ${resolvedAge}${datePart} with school "${school}" — check birth year`,
                childIndices: [index],
            });
        }
    });

    // 3. Flag duplicate child names within the same family registration
    const indicesByNormalizedName = new Map<string, { displayName: string; indices: number[] }>();
    children.forEach((child, index) => {
        const trimmed = typeof child?.name === 'string' ? child.name.trim() : '';
        if (!trimmed) return;
        const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
        const existing = indicesByNormalizedName.get(key);
        if (existing) {
            existing.indices.push(index);
        } else {
            indicesByNormalizedName.set(key, { displayName: trimmed, indices: [index] });
        }
    });

    for (const { displayName, indices } of indicesByNormalizedName.values()) {
        if (indices.length >= 2) {
            indices.forEach((idx) => flaggedChildIndices.add(idx));
            reasons.push({
                code: 'duplicate_child_name',
                message: `"${displayName}" is listed ${indices.length} times on this registration — check for duplicate child entry`,
                childIndices: indices,
            });
        }
    }

    return {
        isSuspicious: reasons.length > 0,
        reasons,
        flaggedChildIndices,
    };
}
