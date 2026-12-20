import type { HolidayLanguage, HolidayRegistration } from '@/types/holiday';
import {
    HOLIDAY_TIME_SLOTS,
    HOLIDAY_WAITLIST_TIME_SLOT,
    MAX_PARENTS_PER_HOLIDAY_SLOT,
} from './constants';
import { holidayCardOverAllocation } from './distribution';

export interface HolidayArrivalOutlier {
    ticketNumber?: number;
    parentName?: string;
    timeSlot: string;
    checkedInLabel: string;
    deltaFromStartMins: number;
    deltaFromEndMins: number;
}

export interface HolidayDurationOutlier {
    ticketNumber?: number;
    parentName?: string;
    timeSlot: string;
    childrenCount: number;
    cardCount: number;
    durationMins: number;
    likelyPostEdit: boolean;
}

export interface HolidayEventInsight {
    title: string;
    detail: string;
    tone: 'emerald' | 'sky' | 'amber' | 'rose';
}

export interface HolidayCountBucket {
    label: string;
    count: number;
    color: string;
}

export interface HolidayFamilySizeDuration {
    label: string;
    count: number;
    avgMins: number;
    medianMins: number;
}

export interface HolidayWaveBucket {
    label: string;
    startMinutes: number;
    actualCheckIns: number;
    slotCapacity: number;
}

export interface HolidaySlotAttendance {
    slotId: string;
    label: string;
    booked: number;
    checkedIn: number;
    noShows: number;
    attendanceRate: number;
}

export interface HolidayLanguageStat {
    code: HolidayLanguage;
    label: string;
    count: number;
    pct: number;
}

export interface HolidayEventAnalytics {
    checkedInCount: number;
    totalActiveRegistrations: number;
    arrival: {
        sampleCount: number;
        earlyCount: number;
        onTimeCount: number;
        lateCount: number;
        earlyPct: number;
        onTimePct: number;
        latePct: number;
        avgDeltaFromStartMins: number | null;
        medianDeltaFromStartMins: number | null;
        p90DeltaFromStartMins: number | null;
        avgEarlyMins: number | null;
        avgLateMins: number | null;
        buckets: HolidayCountBucket[];
        earliestOutliers: HolidayArrivalOutlier[];
        latestOutliers: HolidayArrivalOutlier[];
    };
    duration: {
        sampleCount: number;
        typicalCount: number;
        postEditCount: number;
        medianMins: number | null;
        p90Mins: number | null;
        typicalAvgMins: number | null;
        overallAvgMins: number | null;
        minMins: number | null;
        maxMins: number | null;
        buckets: HolidayCountBucket[];
        byFamilySize: HolidayFamilySizeDuration[];
        fastestOutliers: HolidayDurationOutlier[];
        longestOutliers: HolidayDurationOutlier[];
    };
    waves: HolidayWaveBucket[];
    peakWave: { label: string; count: number } | null;
    peakConcurrency: { peakFamilies: number; peakTimeLabel: string | null };
    attendance: {
        totalScheduledBooked: number;
        totalScheduledCheckedIn: number;
        totalNoShows: number;
        overallAttendanceRate: number;
        morningNoShows: number;
        afternoonNoShows: number;
        slots: HolidaySlotAttendance[];
    };
    waitlist: {
        total: number;
        checkedIn: number;
        remaining: number;
    };
    languages: HolidayLanguageStat[];
    overLimit: {
        families: number;
        extraCards: number;
    };
    insights: HolidayEventInsight[];
}

const SLOT_RANGE_PATTERN = /^(\d{1,2}):(\d{2})\s*(AM|PM)\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)$/i;
const LANGUAGE_LABELS: Record<HolidayLanguage, string> = {
    en: 'English',
    es: 'Spanish',
    zh: 'Chinese',
};

let pacificPartsFormatter: Intl.DateTimeFormat | null = null;
function getPacificPartsFormatter(): Intl.DateTimeFormat {
    if (!pacificPartsFormatter) {
        pacificPartsFormatter = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Los_Angeles',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
    }
    return pacificPartsFormatter;
}

function toMinutesOfDay(hour: number, minute: number, meridiem: string): number {
    let h = hour % 12;
    if (meridiem.toUpperCase() === 'PM') h += 12;
    return h * 60 + minute;
}

export function parseHolidayTimeSlotRange(
    slot: string
): { startMinutes: number; endMinutes: number } | null {
    const match = slot.trim().match(SLOT_RANGE_PATTERN);
    if (!match) return null;
    const startMinutes = toMinutesOfDay(Number(match[1]), Number(match[2]), match[3]);
    const endMinutes = toMinutesOfDay(Number(match[4]), Number(match[5]), match[6]);
    if (endMinutes <= startMinutes) return null;
    return { startMinutes, endMinutes };
}

export function pacificClockMinutes(iso?: string | null): { date: string; minutes: number } | null {
    if (!iso) return null;
    const dateObj = new Date(iso);
    if (Number.isNaN(dateObj.getTime())) return null;
    const parts = getPacificPartsFormatter().formatToParts(dateObj);
    let year = '';
    let month = '';
    let day = '';
    let hour = 0;
    let minute = 0;
    let second = 0;
    for (const part of parts) {
        if (part.type === 'year') year = part.value;
        else if (part.type === 'month') month = part.value;
        else if (part.type === 'day') day = part.value;
        else if (part.type === 'hour') hour = Number(part.value);
        else if (part.type === 'minute') minute = Number(part.value);
        else if (part.type === 'second') second = Number(part.value);
    }
    if (hour === 24) hour = 0;
    return {
        date: `${year}-${month}-${day}`,
        minutes: hour * 60 + minute + second / 60,
    };
}

export function formatClockMinutes(minutes: number): string {
    const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
    const hour24 = Math.floor(normalized / 60);
    const min = normalized % 60;
    const meridiem = hour24 >= 12 ? 'PM' : 'AM';
    const hour12 = hour24 % 12 || 12;
    return `${hour12}:${String(min).padStart(2, '0')} ${meridiem}`;
}

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

function average(values: number[]): number | null {
    if (values.length === 0) return null;
    let sum = 0;
    for (const v of values) sum += v;
    return round1(sum / values.length);
}

function percentile(sorted: number[], p: number): number | null {
    if (sorted.length === 0) return null;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return round1(sorted[idx]);
}

function percent(count: number, total: number): number {
    if (total <= 0) return 0;
    return Math.round((count / total) * 100);
}

const SCHEDULED_SLOT_STARTS = new Set<number>(
    HOLIDAY_TIME_SLOTS.map((slot) => parseHolidayTimeSlotRange(slot.id)?.startMinutes)
        .filter((value): value is number => value !== undefined)
);

function slotShortLabel(slot: string): string {
    const parsed = parseHolidayTimeSlotRange(slot);
    if (!parsed) return slot;
    return formatClockMinutes(parsed.startMinutes);
}

export function computeHolidayEventAnalytics(
    registrations: ReadonlyArray<HolidayRegistration>,
    options: { includeIdentifiers?: boolean; referenceDate?: string } = {}
): HolidayEventAnalytics {
    const includeIdentifiers = Boolean(options.includeIdentifiers);
    const referenceDate = options.referenceDate;

    let checkedInCount = 0;
    let totalActiveRegistrations = 0;

    const arrivalEntries: HolidayArrivalOutlier[] = [];
    const arrivalDeltas: number[] = [];
    const earlyOffsets: number[] = [];
    const lateOffsets: number[] = [];
    let earlyCount = 0;
    let onTimeCount = 0;
    let lateCount = 0;
    const arrivalBucketCounts = [0, 0, 0, 0, 0, 0];

    const durationEntries: HolidayDurationOutlier[] = [];
    const allDurations: number[] = [];
    const typicalDurations: number[] = [];
    let postEditCount = 0;
    const durationBucketCounts = [0, 0, 0, 0, 0, 0];
    const sizeDurations: number[][] = [[], [], [], []];

    const waveCounts = new Map<number, number>();
    const concurrencyEvents: Array<[number, number]> = [];

    const slotStatsMap = new Map<string, { booked: number; checkedIn: number; noShows: number }>();
    for (const slot of HOLIDAY_TIME_SLOTS) {
        slotStatsMap.set(slot.id, { booked: 0, checkedIn: 0, noShows: 0 });
    }

    let waitlistTotal = 0;
    let waitlistCheckedIn = 0;
    const languageCounts: Record<HolidayLanguage, number> = { en: 0, es: 0, zh: 0 };
    let overLimitFamilies = 0;
    let overLimitExtraCards = 0;

    for (const reg of registrations) {
        if (reg.status === 'cancelled') continue;
        totalActiveRegistrations++;

        const lang: HolidayLanguage = reg.language in languageCounts ? reg.language : 'en';
        languageCounts[lang]++;

        const isWaitlist = reg.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT || reg.status === 'waitlisted';
        const isCheckedIn = reg.status === 'checked_in';

        if (isWaitlist) {
            waitlistTotal++;
            if (isCheckedIn) waitlistCheckedIn++;
        } else {
            const slotStat = slotStatsMap.get(reg.timeSlot);
            if (slotStat) {
                slotStat.booked++;
                if (isCheckedIn) slotStat.checkedIn++;
                else slotStat.noShows++;
            }
        }

        if (!isCheckedIn) continue;
        checkedInCount++;

        const audit = holidayCardOverAllocation(reg, referenceDate);
        if (audit.isOverLimit) {
            overLimitFamilies++;
            overLimitExtraCards += audit.totalOver;
        }

        const checkedInClock = pacificClockMinutes(reg.checkedInAt);
        if (checkedInClock) {
            const waveStart = Math.floor(checkedInClock.minutes / 20) * 20;
            waveCounts.set(waveStart, (waveCounts.get(waveStart) ?? 0) + 1);

            const slotRange = parseHolidayTimeSlotRange(reg.timeSlot);
            if (slotRange) {
                const deltaFromStartMins = round1(checkedInClock.minutes - slotRange.startMinutes);
                const deltaFromEndMins = round1(checkedInClock.minutes - slotRange.endMinutes);
                arrivalDeltas.push(deltaFromStartMins);

                if (deltaFromStartMins < 0) {
                    earlyCount++;
                    earlyOffsets.push(Math.abs(deltaFromStartMins));
                    if (deltaFromStartMins < -15) arrivalBucketCounts[0]++;
                    else if (deltaFromStartMins < -5) arrivalBucketCounts[1]++;
                    else arrivalBucketCounts[2]++;
                } else if (deltaFromEndMins <= 0) {
                    onTimeCount++;
                    arrivalBucketCounts[3]++;
                } else {
                    lateCount++;
                    lateOffsets.push(deltaFromEndMins);
                    if (deltaFromEndMins <= 15) arrivalBucketCounts[4]++;
                    else arrivalBucketCounts[5]++;
                }

                arrivalEntries.push({
                    ...(includeIdentifiers ? { ticketNumber: reg.ticketNumber, parentName: reg.parentName } : {}),
                    timeSlot: reg.timeSlot,
                    checkedInLabel: formatClockMinutes(checkedInClock.minutes),
                    deltaFromStartMins,
                    deltaFromEndMins,
                });
            }
        }

        const cardCount = reg.recordedCardCount ?? (Array.isArray(reg.giftCards) ? reg.giftCards.length : 0);
        if (reg.checkedInAt && reg.updatedAt && cardCount > 0) {
            const startMs = Date.parse(reg.checkedInAt);
            const endMs = Date.parse(reg.updatedAt);
            if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
                const durationMins = round1((endMs - startMs) / 60_000);
                allDurations.push(durationMins);
                const likelyPostEdit = durationMins > 30;
                if (likelyPostEdit) postEditCount++;

                if (durationMins < 5) durationBucketCounts[0]++;
                else if (durationMins < 10) durationBucketCounts[1]++;
                else if (durationMins < 15) durationBucketCounts[2]++;
                else if (durationMins < 20) durationBucketCounts[3]++;
                else if (durationMins < 30) durationBucketCounts[4]++;
                else durationBucketCounts[5]++;

                const childrenCount = reg.children?.length ?? 0;
                if (durationMins <= 45) {
                    typicalDurations.push(durationMins);
                    if (childrenCount >= 1) {
                        const bucketIdx = Math.min(3, childrenCount - 1);
                        sizeDurations[bucketIdx].push(durationMins);
                    }
                    if (durationMins >= 0.5) {
                        concurrencyEvents.push([startMs, 1], [endMs, -1]);
                    }
                }

                durationEntries.push({
                    ...(includeIdentifiers ? { ticketNumber: reg.ticketNumber, parentName: reg.parentName } : {}),
                    timeSlot: reg.timeSlot,
                    childrenCount,
                    cardCount,
                    durationMins,
                    likelyPostEdit,
                });
            }
        }
    }

    arrivalDeltas.sort((a, b) => a - b);
    allDurations.sort((a, b) => a - b);

    const earliestOutliers = arrivalEntries
        .filter((entry) => entry.deltaFromStartMins <= -10)
        .sort((a, b) => a.deltaFromStartMins - b.deltaFromStartMins)
        .slice(0, 5);
    const latestOutliers = arrivalEntries
        .filter((entry) => entry.deltaFromEndMins > 0)
        .sort((a, b) => b.deltaFromEndMins - a.deltaFromEndMins)
        .slice(0, 5);

    const nonZeroDurations = durationEntries.filter((entry) => entry.durationMins > 0);
    const fastestOutliers = [...nonZeroDurations]
        .sort((a, b) => a.durationMins - b.durationMins)
        .slice(0, 5);
    const over20Durations = durationEntries.filter((entry) => entry.durationMins > 20);
    const longestOutliers = [...(over20Durations.length > 0 ? over20Durations : durationEntries)]
        .sort((a, b) => b.durationMins - a.durationMins)
        .slice(0, 5);

    const sizeLabels = ['1 child', '2 children', '3 children', '4+ children'];
    const byFamilySize: HolidayFamilySizeDuration[] = sizeDurations
        .map((values, idx) => {
            if (values.length === 0) return null;
            const sorted = [...values].sort((a, b) => a - b);
            return {
                label: sizeLabels[idx],
                count: sorted.length,
                avgMins: average(sorted) ?? 0,
                medianMins: percentile(sorted, 0.5) ?? 0,
            };
        })
        .filter((item): item is HolidayFamilySizeDuration => item !== null);

    const waves: HolidayWaveBucket[] = Array.from(waveCounts.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([startMinutes, actualCheckIns]) => ({
            label: formatClockMinutes(startMinutes),
            startMinutes,
            actualCheckIns,
            slotCapacity: SCHEDULED_SLOT_STARTS.has(startMinutes) ? MAX_PARENTS_PER_HOLIDAY_SLOT : 0,
        }));

    let peakWave: { label: string; count: number } | null = null;
    for (const wave of waves) {
        if (!peakWave || wave.actualCheckIns > peakWave.count) {
            peakWave = { label: wave.label, count: wave.actualCheckIns };
        }
    }

    concurrencyEvents.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let currentLoad = 0;
    let peakFamilies = 0;
    let peakTs: number | null = null;
    for (const [ts, delta] of concurrencyEvents) {
        currentLoad += delta;
        if (currentLoad > peakFamilies) {
            peakFamilies = currentLoad;
            peakTs = ts;
        }
    }
    const peakClock = peakTs !== null ? pacificClockMinutes(new Date(peakTs).toISOString()) : null;

    let totalScheduledBooked = 0;
    let totalScheduledCheckedIn = 0;
    let totalNoShows = 0;
    let morningNoShows = 0;
    let afternoonNoShows = 0;

    const slots: HolidaySlotAttendance[] = HOLIDAY_TIME_SLOTS.map((slot) => {
        const stats = slotStatsMap.get(slot.id) ?? { booked: 0, checkedIn: 0, noShows: 0 };
        totalScheduledBooked += stats.booked;
        totalScheduledCheckedIn += stats.checkedIn;
        totalNoShows += stats.noShows;
        const parsed = parseHolidayTimeSlotRange(slot.id);
        if (parsed && parsed.startMinutes < 680) morningNoShows += stats.noShows;
        else afternoonNoShows += stats.noShows;
        return {
            slotId: slot.id,
            label: slotShortLabel(slot.id),
            booked: stats.booked,
            checkedIn: stats.checkedIn,
            noShows: stats.noShows,
            attendanceRate: percent(stats.checkedIn, stats.booked),
        };
    });

    const languages: HolidayLanguageStat[] = (['en', 'es', 'zh'] as const).map((code) => ({
        code,
        label: LANGUAGE_LABELS[code],
        count: languageCounts[code],
        pct: percent(languageCounts[code], totalActiveRegistrations),
    }));

    const arrivalSample = arrivalDeltas.length;
    const earlyPct = percent(earlyCount, arrivalSample);
    const onTimePct = percent(onTimeCount, arrivalSample);
    const latePct = percent(lateCount, arrivalSample);
    const medianDuration = percentile(allDurations, 0.5);
    const p90Duration = percentile(allDurations, 0.9);
    const typicalAvgMins = average(typicalDurations);

    const insights: HolidayEventInsight[] = [];
    if (arrivalSample > 0 && earlyPct >= 50) {
        insights.push({
            title: `${earlyPct}% arrived before their slot started`,
            detail: `Median arrival was ${Math.abs(percentile(arrivalDeltas, 0.5) ?? 0)} min ${
                (percentile(arrivalDeltas, 0.5) ?? 0) < 0 ? 'early' : 'after start'
            }. Open check-in desks 15 minutes before the first wave and expect overflow before peak windows.`,
            tone: 'sky',
        });
    }
    if (medianDuration !== null) {
        const firstSize = byFamilySize[0];
        const largestSize = byFamilySize[byFamilySize.length - 1];
        const scalingNote =
            firstSize && largestSize && firstSize.label !== largestSize.label
                ? ` Larger families (${largestSize.label}) averaged ${largestSize.avgMins} min vs ${firstSize.avgMins} min for ${firstSize.label}.`
                : '';
        insights.push({
            title: `Median check-in to gift card time: ${medianDuration} min`,
            detail: `90th percentile was ${p90Duration ?? medianDuration} min across ${allDurations.length} families.${scalingNote}`,
            tone: 'emerald',
        });
    }
    if (peakFamilies > 0 && peakClock) {
        insights.push({
            title: `Peak floor load: ${peakFamilies} families shopping at once`,
            detail: `Occurred around ${formatClockMinutes(peakClock.minutes)}. Use this number to size volunteer shoppers and gift card checkout staff for the next event.`,
            tone: 'amber',
        });
    }
    if (totalNoShows > 0) {
        const periodSummary =
            afternoonNoShows > morningNoShows
                ? `${afternoonNoShows} of ${totalNoShows} no-shows were in later slots (11:20 AM onward)`
                : morningNoShows > afternoonNoShows
                    ? `${morningNoShows} of ${totalNoShows} no-shows were in earlier slots (before 11:20 AM)`
                    : `No-shows were split evenly (${morningNoShows} morning, ${afternoonNoShows} afternoon)`;
        const waitlistNote = waitlistCheckedIn > 0 ? ` Waitlist backfilled ${waitlistCheckedIn} families.` : '';
        insights.push({
            title: `${percent(totalScheduledCheckedIn, totalScheduledBooked)}% scheduled attendance (${totalNoShows} no-shows)`,
            detail: `${periodSummary}.${waitlistNote}`,
            tone: totalNoShows > 0 ? 'amber' : 'emerald',
        });
    }
    const nonEnglishCount = languageCounts.es + languageCounts.zh;
    if (totalActiveRegistrations > 0 && nonEnglishCount > 0) {
        insights.push({
            title: `${percent(nonEnglishCount, totalActiveRegistrations)}% non-English registrations`,
            detail: `${languageCounts.es} Spanish (${percent(languageCounts.es, totalActiveRegistrations)}%) and ${languageCounts.zh} Chinese (${percent(languageCounts.zh, totalActiveRegistrations)}%) families — staff bilingual greeters and shoppers accordingly.`,
            tone: 'sky',
        });
    }
    if (overLimitFamilies > 0) {
        insights.push({
            title: `${overLimitFamilies} ${overLimitFamilies === 1 ? 'family' : 'families'} exceeded gift card eligibility`,
            detail: `+${overLimitExtraCards} extra card${overLimitExtraCards === 1 ? '' : 's'} distributed above normal age-based counts.`,
            tone: 'rose',
        });
    }

    return {
        checkedInCount,
        totalActiveRegistrations,
        arrival: {
            sampleCount: arrivalSample,
            earlyCount,
            onTimeCount,
            lateCount,
            earlyPct,
            onTimePct,
            latePct,
            avgDeltaFromStartMins: average(arrivalDeltas),
            medianDeltaFromStartMins: percentile(arrivalDeltas, 0.5),
            p90DeltaFromStartMins: percentile(arrivalDeltas, 0.9),
            avgEarlyMins: average(earlyOffsets),
            avgLateMins: average(lateOffsets),
            buckets: [
                { label: '>15m early', count: arrivalBucketCounts[0], color: '#0284C7' },
                { label: '5–15m early', count: arrivalBucketCounts[1], color: '#0EA5E9' },
                { label: '0–5m early', count: arrivalBucketCounts[2], color: '#38BDF8' },
                { label: 'In window', count: arrivalBucketCounts[3], color: '#10B981' },
                { label: '1–15m late', count: arrivalBucketCounts[4], color: '#F59E0B' },
                { label: '>15m late', count: arrivalBucketCounts[5], color: '#E11D48' },
            ],
            earliestOutliers,
            latestOutliers,
        },
        duration: {
            sampleCount: allDurations.length,
            typicalCount: typicalDurations.length,
            postEditCount,
            medianMins: medianDuration,
            p90Mins: p90Duration,
            typicalAvgMins,
            overallAvgMins: average(allDurations),
            minMins: allDurations.length > 0 ? allDurations[0] : null,
            maxMins: allDurations.length > 0 ? allDurations[allDurations.length - 1] : null,
            buckets: [
                { label: '<5m', count: durationBucketCounts[0], color: '#10B981' },
                { label: '5–10m', count: durationBucketCounts[1], color: '#059669' },
                { label: '10–15m', count: durationBucketCounts[2], color: '#0EA5E9' },
                { label: '15–20m', count: durationBucketCounts[3], color: '#6366F1' },
                { label: '20–30m', count: durationBucketCounts[4], color: '#F59E0B' },
                { label: '>30m', count: durationBucketCounts[5], color: '#E11D48' },
            ],
            byFamilySize,
            fastestOutliers,
            longestOutliers,
        },
        waves,
        peakWave,
        peakConcurrency: {
            peakFamilies,
            peakTimeLabel: peakClock ? formatClockMinutes(peakClock.minutes) : null,
        },
        attendance: {
            totalScheduledBooked,
            totalScheduledCheckedIn,
            totalNoShows,
            overallAttendanceRate: percent(totalScheduledCheckedIn, totalScheduledBooked),
            morningNoShows,
            afternoonNoShows,
            slots,
        },
        waitlist: {
            total: waitlistTotal,
            checkedIn: waitlistCheckedIn,
            remaining: waitlistTotal - waitlistCheckedIn,
        },
        languages,
        overLimit: {
            families: overLimitFamilies,
            extraCards: overLimitExtraCards,
        },
        insights,
    };
}
