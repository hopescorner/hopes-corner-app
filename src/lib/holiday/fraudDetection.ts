import {
    isFutureHolidayBirthdate,
    isValidHolidayBirthdate,
    resolveHolidayChildAge,
} from '@/lib/holiday/ageGroups';
import { normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import {
    analyzeHolidayChildrenSuspicion,
    formatHolidayBirthdateMDY,
} from '@/lib/holiday/suspiciousEntries';
import type { HolidayFraudFlag, HolidayReviewStatus } from '@/types/holiday';

const MS_PER_DAY = 86_400_000;
const MIN_BIOLOGICAL_SIBLING_GAP_DAYS = 270;

export interface HistoricalHolidayChild {
    name: string;
    birthdate?: string | null;
    age?: number | null;
    school?: string | null;
}

export interface HistoricalHolidayRegistration {
    id?: string;
    eventYear: number;
    ticketNumber: number;
    parentName: string;
    phone: string;
    status: string;
    reviewStatus?: string | null;
    children: HistoricalHolidayChild[];
}

export interface EvaluateHolidayFraudParams {
    currentYear: number;
    parentName: string;
    phone: string;
    children: Array<{
        name: string;
        birthdate?: string;
        age: number;
        school?: string;
    }>;
    existingRegistrations: ReadonlyArray<HistoricalHolidayRegistration>;
    referenceDate?: string;
}

export interface HolidayFraudEvaluationResult {
    reviewStatus: HolidayReviewStatus;
    flags: HolidayFraudFlag[];
}

function normalizePersonKey(value: string | null | undefined): string {
    if (!value) return '';
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeBirthdate(value: string | null | undefined): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed && isValidHolidayBirthdate(trimmed) ? trimmed : null;
}

function toUtcDays(isoDate: string): number {
    const [year, month, day] = isoDate.split('-').map((n) => parseInt(n, 10));
    return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function parseReferenceDateObject(referenceDate?: string): Date | undefined {
    if (!referenceDate || !isValidHolidayBirthdate(referenceDate)) return undefined;
    const [year, month, day] = referenceDate.split('-').map((n) => parseInt(n, 10));
    return new Date(year, month - 1, day, 12, 0, 0);
}

function formatDayGap(daysApart: number): string {
    if (daysApart < 30) {
        return `${daysApart} ${daysApart === 1 ? 'day' : 'days'}`;
    }
    const months = Math.max(1, Math.round(daysApart / 30.4375));
    return `${months} ${months === 1 ? 'month' : 'months'}`;
}

export function findSameYearPhoneMatch(
    phone: string,
    existingRegistrations: ReadonlyArray<HistoricalHolidayRegistration>,
    currentYear: number
): HistoricalHolidayRegistration | null {
    const targetPhone = normalizeHolidayPhoneDigits(phone);
    if (targetPhone.length !== 10) return null;
    for (const reg of existingRegistrations) {
        if (reg.eventYear !== currentYear || reg.status === 'cancelled') continue;
        if (normalizeHolidayPhoneDigits(reg.phone) === targetPhone) {
            return reg;
        }
    }
    return null;
}

export function buildDuplicatePhoneFlag(match: HistoricalHolidayRegistration): HolidayFraudFlag {
    return {
        code: 'duplicate_same_year_phone',
        severity: 'high',
        relatedTicketNumber: match.ticketNumber,
        message: `Phone number is already registered for this year under Ticket #${match.ticketNumber}.`,
    };
}

export function hasSameYearPhoneDuplicate(
    phone: string,
    existingRegistrations: ReadonlyArray<HistoricalHolidayRegistration>,
    currentYear: number
): boolean {
    return findSameYearPhoneMatch(phone, existingRegistrations, currentYear) !== null;
}

export function evaluateHolidayRegistrationFraud({
    currentYear,
    parentName,
    phone,
    children,
    existingRegistrations,
    referenceDate,
}: EvaluateHolidayFraudParams): HolidayFraudEvaluationResult {
    const flags: HolidayFraudFlag[] = [];
    const sameYear: HistoricalHolidayRegistration[] = [];
    const priorYear: HistoricalHolidayRegistration[] = [];

    for (const reg of existingRegistrations) {
        if (reg.status === 'cancelled') continue;
        if (reg.eventYear === currentYear) {
            sameYear.push(reg);
        } else if (reg.eventYear < currentYear) {
            priorYear.push(reg);
        }
    }

    const parentKey = normalizePersonKey(parentName);
    const phoneKey = normalizeHolidayPhoneDigits(phone);
    const submittedChildNameKeys = new Set<string>();
    for (const child of children) {
        const key = normalizePersonKey(child.name);
        if (key) submittedChildNameKeys.add(key);
    }

    let maxPriorYear = -Infinity;
    const matchedPriorRegs: HistoricalHolidayRegistration[] = [];
    for (const reg of priorYear) {
        const phoneMatch = phoneKey.length === 10 && normalizeHolidayPhoneDigits(reg.phone) === phoneKey;
        const nameAndChildMatch =
            parentKey !== '' &&
            normalizePersonKey(reg.parentName) === parentKey &&
            reg.children.some((c) => submittedChildNameKeys.has(normalizePersonKey(c.name)));
        if (!phoneMatch && !nameAndChildMatch) continue;
        if (reg.eventYear > maxPriorYear) {
            maxPriorYear = reg.eventYear;
            matchedPriorRegs.length = 0;
            matchedPriorRegs.push(reg);
        } else if (reg.eventYear === maxPriorYear) {
            matchedPriorRegs.push(reg);
        }
    }

    if (matchedPriorRegs.length > 0) {
        const priorByName = new Map<string, Array<{ name: string; birthdate: string | null }>>();
        const priorBirthdates = new Set<string>();

        for (const reg of matchedPriorRegs) {
            for (const child of reg.children) {
                const nameKey = normalizePersonKey(child.name);
                const dob = normalizeBirthdate(child.birthdate);
                if (dob) priorBirthdates.add(dob);
                if (!nameKey) continue;
                const entry = { name: child.name.trim(), birthdate: dob };
                const list = priorByName.get(nameKey);
                if (list) list.push(entry);
                else priorByName.set(nameKey, [entry]);
            }
        }

        const newChildren: Array<{ name: string; birthdate?: string; age: number }> = [];
        for (const child of children) {
            const nameKey = normalizePersonKey(child.name);
            const submittedDob = normalizeBirthdate(child.birthdate);
            const priorMatches = nameKey ? priorByName.get(nameKey) : undefined;

            if (priorMatches && priorMatches.length > 0) {
                const priorWithDob = priorMatches.filter((m) => m.birthdate !== null);
                if (
                    submittedDob &&
                    priorWithDob.length > 0 &&
                    !priorWithDob.some((m) => m.birthdate === submittedDob)
                ) {
                    const expectedDob = priorWithDob[0].birthdate as string;
                    flags.push({
                        code: 'prior_year_birthdate_mismatch',
                        severity: 'high',
                        priorYear: maxPriorYear,
                        message: `${child.name} birthdate (${formatHolidayBirthdateMDY(submittedDob)}) does not match ${maxPriorYear} record (${formatHolidayBirthdateMDY(expectedDob)}).`,
                    });
                }
            } else if (submittedDob && priorBirthdates.has(submittedDob)) {
                continue;
            } else {
                newChildren.push(child);
            }
        }

        if (newChildren.length > 1) {
            const names = newChildren.map((c) => c.name.trim() || 'Unnamed child').join(', ');
            flags.push({
                code: 'prior_year_too_many_new_children',
                severity: 'high',
                priorYear: maxPriorYear,
                message: `Added ${newChildren.length} children not on ${maxPriorYear} record (${names}). Only 1 newborn/infant may be added.`,
            });
        }

        for (const child of newChildren) {
            const resolvedAge = resolveHolidayChildAge(
                { age: child.age, birthdate: child.birthdate ?? null },
                referenceDate
            );
            if (resolvedAge >= 2) {
                flags.push({
                    code: 'prior_year_older_unlisted_child',
                    severity: 'high',
                    priorYear: maxPriorYear,
                    message: `${child.name} (age ${resolvedAge}) was not on ${maxPriorYear} record. Only a newborn/infant (age 0–1) may be added.`,
                });
            }
        }
    }

    const sameYearChildMap = new Map<string, number>();
    for (const reg of sameYear) {
        for (const child of reg.children) {
            const nameKey = normalizePersonKey(child.name);
            const dob = normalizeBirthdate(child.birthdate);
            if (!nameKey || !dob) continue;
            const key = `${nameKey}|${dob}`;
            if (!sameYearChildMap.has(key)) {
                sameYearChildMap.set(key, reg.ticketNumber);
            }
        }
    }

    for (const child of children) {
        const nameKey = normalizePersonKey(child.name);
        const submittedDob = normalizeBirthdate(child.birthdate);
        if (!nameKey || !submittedDob) continue;
        const relatedTicketNumber = sameYearChildMap.get(`${nameKey}|${submittedDob}`);
        if (relatedTicketNumber !== undefined) {
            flags.push({
                code: 'shared_child_across_families',
                severity: 'high',
                relatedTicketNumber,
                message: `${child.name} (${formatHolidayBirthdateMDY(submittedDob)}) is already registered under Ticket #${relatedTicketNumber}.`,
            });
        }
    }

    const refDateObj = parseReferenceDateObject(referenceDate);
    const parsedEntries: Array<{
        index: number;
        name: string;
        formatted: string;
        utcDays: number;
    }> = [];
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const dob = normalizeBirthdate(child.birthdate);
        if (!dob || isFutureHolidayBirthdate(dob, refDateObj)) continue;
        parsedEntries.push({
            index: i,
            name: child.name.trim() || `Child #${i + 1}`,
            formatted: formatHolidayBirthdateMDY(dob),
            utcDays: toUtcDays(dob),
        });
    }

    const impossiblePairKeys = new Set<string>();
    for (let i = 0; i < parsedEntries.length; i++) {
        for (let j = i + 1; j < parsedEntries.length; j++) {
            const first = parsedEntries[i];
            const second = parsedEntries[j];
            const diffDays = Math.abs(first.utcDays - second.utcDays);
            if (diffDays > 0 && diffDays < MIN_BIOLOGICAL_SIBLING_GAP_DAYS) {
                impossiblePairKeys.add(`${first.index}|${second.index}`);
                flags.push({
                    code: 'impossible_sibling_gap',
                    severity: 'high',
                    message: `${first.name} (${first.formatted}) and ${second.name} (${second.formatted}) are only ${formatDayGap(diffDays)} apart.`,
                });
            }
        }
    }

    const suspicion = analyzeHolidayChildrenSuspicion(children, refDateObj);
    for (const reason of suspicion.reasons) {
        if (reason.code === 'birthdates_within_year' && reason.childIndices.length === 2) {
            const [a, b] = reason.childIndices;
            const pairKey = a < b ? `${a}|${b}` : `${b}|${a}`;
            if (impossiblePairKeys.has(pairKey)) continue;
        }
        flags.push({
            code: reason.code,
            severity: 'medium',
            message: reason.message,
        });
    }

    return {
        reviewStatus: flags.length > 0 ? 'needs_review' : 'none',
        flags,
    };
}
