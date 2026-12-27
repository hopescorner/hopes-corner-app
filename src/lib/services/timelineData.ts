import { bin, max, range } from 'd3-array';
import { pacificDateStringFrom } from '@/lib/utils/date';

export type TimelineService = 'shower' | 'laundry' | 'haircut' | 'bicycle';
export type TimelineFilter = 'all' | TimelineService;
export type TimelineStatusGroup = 'completed' | 'active' | 'scheduled' | 'attention' | 'cancelled';

export const TIMELINE_SERVICES: readonly TimelineService[] = ['shower', 'laundry', 'haircut', 'bicycle'];

export const TIMELINE_SERVICE_META: Record<TimelineService, {
    id: TimelineService;
    label: string;
    singular: string;
    color: string;
    iconBgClass: string;
}> = {
    shower: { id: 'shower', label: 'Showers', singular: 'Shower', color: '#0284c7', iconBgClass: 'bg-sky-100 text-sky-700' },
    laundry: { id: 'laundry', label: 'Laundry', singular: 'Laundry', color: '#7c3aed', iconBgClass: 'bg-violet-100 text-violet-700' },
    haircut: { id: 'haircut', label: 'Haircuts', singular: 'Haircut', color: '#059669', iconBgClass: 'bg-emerald-100 text-emerald-700' },
    bicycle: { id: 'bicycle', label: 'Bicycles', singular: 'Bicycle', color: '#d97706', iconBgClass: 'bg-amber-100 text-amber-700' },
};

export interface TimelineItem {
    id: string;
    recordId: string;
    service: TimelineService;
    guestId: string;
    guestName: string;
    /** Minutes after midnight in Pacific time, or null for items without a slot time (e.g. shower queue). */
    startMinutes: number | null;
    endMinutes: number | null;
    timeLabel: string;
    rangeLabel: string;
    status: string;
    statusLabel: string;
    statusGroup: TimelineStatusGroup;
    detail: string;
    sortTimestamp: number;
}

export interface TimelineGuestLike {
    id: string;
    name?: string;
    preferredName?: string;
    firstName?: string;
    lastName?: string;
}

export interface BuildTimelineInput {
    selectedDate: string;
    guests?: TimelineGuestLike[];
    showerRecords?: Array<Record<string, any>>;
    laundryRecords?: Array<Record<string, any>>;
    haircutRecords?: Array<Record<string, any>>;
    bicycleRecords?: Array<Record<string, any>>;
}

const PACIFIC_HOUR_MINUTE = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

/** Parse "8:30", "08:30:00", or "8:30 AM" into minutes after midnight. */
export function parseClockMinutes(raw: string | null | undefined): number | null {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (!match) return null;
    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const period = match[4]?.toUpperCase();
    if (minutes < 0 || minutes > 59) return null;
    if (period) {
        if (hours < 1 || hours > 12) return null;
        if (period === 'AM' && hours === 12) hours = 0;
        if (period === 'PM' && hours !== 12) hours += 12;
    } else if (hours > 23) {
        return null;
    }
    return hours * 60 + minutes;
}

/** Get Pacific minutes after midnight from an ISO timestamp. */
export function pacificMinutesFromTimestamp(value: string | null | undefined): number | null {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const parts = PACIFIC_HOUR_MINUTE.formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value);
    if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
    return (hour % 24) * 60 + minute;
}

/** Format minutes after midnight as a clock label, e.g. "8:30 AM". */
export function formatMinutesClock(minutes: number): string {
    const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
    const h24 = Math.floor(total / 60);
    const m = total % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatClockParts(minutes: number): { hourMin: string; period: string } {
    const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
    const h24 = Math.floor(total / 60);
    const m = total % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return { hourMin: m === 0 ? String(h12) : `${h12}:${String(m).padStart(2, '0')}`, period };
}

/** Compact slot range label, e.g. "8:30 – 9:00 AM" or "11:30 AM – 12:00 PM". */
export function formatMinutesRange(start: number, end: number): string {
    const a = formatClockParts(start);
    const b = formatClockParts(end);
    if (a.period === b.period) return `${a.hourMin} – ${b.hourMin} ${b.period}`;
    return `${a.hourMin} ${a.period} – ${b.hourMin} ${b.period}`;
}

const SHOWER_LABELS: Record<string, string> = {
    booked: 'Booked', awaiting: 'Booked', waitlisted: 'Waitlist', done: 'Done', cancelled: 'Cancelled', no_show: 'No-show',
};
const LAUNDRY_LABELS: Record<string, string> = {
    waiting: 'Waiting', washer: 'In washer', dryer: 'In dryer', done: 'Ready', picked_up: 'Picked up',
    pending: 'Pending', transported: 'In transit', returned: 'Returned', offsite_picked_up: 'Picked up',
    cancelled: 'Cancelled', no_show: 'No-show', waitlisted: 'Waitlist',
};
const HAIRCUT_LABELS: Record<string, string> = {
    assigned: 'Assigned', waiting: 'Waiting', done: 'Done', cancelled: 'Cancelled', no_show: 'No-show',
};
const BICYCLE_LABELS: Record<string, string> = {
    pending: 'Pending', in_progress: 'In progress', done: 'Done',
};

function groupStatus(status: string, labels: Record<string, string>): { statusLabel: string; statusGroup: TimelineStatusGroup } {
    const key = status || '';
    const statusLabel = labels[key] || key.replace(/_/g, ' ');
    if (key === 'cancelled' || key === 'no_show') return { statusLabel, statusGroup: 'cancelled' };
    if (key === 'done' || key === 'picked_up' || key === 'offsite_picked_up' || key === 'returned') return { statusLabel, statusGroup: 'completed' };
    if (key === 'washer' || key === 'dryer' || key === 'transported' || key === 'in_progress' || key === 'assigned') {
        return { statusLabel, statusGroup: 'active' };
    }
    if (key === 'waitlisted') return { statusLabel, statusGroup: 'attention' };
    return { statusLabel, statusGroup: 'scheduled' };
}

function guestDisplayName(guest: TimelineGuestLike | undefined): string {
    if (!guest) return 'Unknown Guest';
    const preferred = guest.preferredName?.trim();
    if (preferred) return preferred;
    if (guest.name?.trim()) return guest.name.trim();
    const full = [guest.firstName, guest.lastName].filter(Boolean).join(' ').trim();
    return full || 'Unknown Guest';
}

function toEpoch(value: unknown, fallback = 0): number {
    if (!value || typeof value !== 'string') return fallback;
    const ms = new Date(value).getTime();
    return Number.isNaN(ms) ? fallback : ms;
}

export function buildTimelineItems(input: BuildTimelineInput): TimelineItem[] {
    const { selectedDate, guests = [], showerRecords = [], laundryRecords = [], haircutRecords = [], bicycleRecords = [] } = input;
    const guestMap = new Map(guests.map((g) => [g.id, g]));
    const items: TimelineItem[] = [];

    for (const r of showerRecords) {
        const date = (r.dateKey as string | undefined) || pacificDateStringFrom(r.date as string);
        if (date !== selectedDate) continue;
        const status = String(r.status ?? 'booked');
        const rawTime = (r.time as string | null | undefined) ?? null;
        const parsed = rawTime ? parseClockMinutes(rawTime) : null;
        const start = rawTime ? (parsed ?? pacificMinutesFromTimestamp(r.date as string)) : null;
        const end = start !== null ? start + 30 : null;
        const { statusLabel, statusGroup } = groupStatus(status, SHOWER_LABELS);
        items.push({
            id: `shower-${r.id}`,
            recordId: String(r.id),
            service: 'shower',
            guestId: String(r.guestId ?? ''),
            guestName: guestDisplayName(r.guestId ? guestMap.get(String(r.guestId)) : undefined),
            startMinutes: start,
            endMinutes: end,
            timeLabel: start !== null ? formatMinutesClock(start) : 'Queue',
            rangeLabel: start !== null && end !== null ? formatMinutesRange(start, end) : 'No slot assigned',
            status,
            statusLabel,
            statusGroup,
            detail: end !== null ? `30 min slot · until ${formatMinutesClock(end)}` : 'Waiting for a shower time slot',
            sortTimestamp: toEpoch(r.createdAt, toEpoch(r.date)),
        });
    }

    for (const r of laundryRecords) {
        const date = (r.dateKey as string | undefined) || pacificDateStringFrom(r.date as string);
        if (date !== selectedDate) continue;
        const status = String(r.status ?? 'waiting');
        const rawSlot = (r.time as string | null | undefined) ?? null;
        let start: number | null = null;
        let end: number | null = null;
        if (rawSlot && rawSlot.includes(' - ')) {
            const [startPart, endPart] = rawSlot.split(' - ');
            start = parseClockMinutes(startPart);
            end = parseClockMinutes(endPart);
        } else if (rawSlot) {
            start = parseClockMinutes(rawSlot);
        }
        if (start === null) start = pacificMinutesFromTimestamp(r.date as string);
        if (start !== null && (end === null || end <= start)) end = start + 60;
        if (start === null) end = null;
        const { statusLabel, statusGroup } = groupStatus(status, LAUNDRY_LABELS);
        const kind = r.laundryType === 'offsite' ? 'Off-site' : 'On-site';
        const bag = r.bagNumber ? ` · Bag #${r.bagNumber}` : '';
        items.push({
            id: `laundry-${r.id}`,
            recordId: String(r.id),
            service: 'laundry',
            guestId: String(r.guestId ?? ''),
            guestName: guestDisplayName(r.guestId ? guestMap.get(String(r.guestId)) : undefined),
            startMinutes: start,
            endMinutes: end,
            timeLabel: start !== null ? formatMinutesClock(start) : 'Unscheduled',
            rangeLabel: start !== null && end !== null ? formatMinutesRange(start, end) : 'No slot assigned',
            status,
            statusLabel,
            statusGroup,
            detail: `${kind} laundry${bag}`,
            sortTimestamp: toEpoch(r.createdAt, toEpoch(r.date)),
        });
    }

    for (const r of haircutRecords) {
        const date = (r.serviceDate as string | undefined) || (r.dateKey as string | undefined) || pacificDateStringFrom(r.date as string);
        if (date !== selectedDate) continue;
        const status = String(r.status ?? 'assigned');
        const slot = (r.slotTime as string | undefined) ?? null;
        const start = (slot ? parseClockMinutes(slot) : null) ?? pacificMinutesFromTimestamp(r.date as string);
        const end = start !== null ? start + 15 : null;
        const { statusLabel, statusGroup } = groupStatus(status, HAIRCUT_LABELS);
        const stylist = (r.stylistName as string | undefined) || 'Unassigned chair';
        items.push({
            id: `haircut-${r.id}`,
            recordId: String(r.id),
            service: 'haircut',
            guestId: String(r.guestId ?? ''),
            guestName: guestDisplayName(r.guestId ? guestMap.get(String(r.guestId)) : undefined),
            startMinutes: start,
            endMinutes: end,
            timeLabel: start !== null ? formatMinutesClock(start) : 'Unscheduled',
            rangeLabel: start !== null && end !== null ? formatMinutesRange(start, end) : 'No slot assigned',
            status,
            statusLabel,
            statusGroup,
            detail: stylist,
            sortTimestamp: toEpoch(r.createdAt, toEpoch(r.date)),
        });
    }

    for (const r of bicycleRecords) {
        const date = pacificDateStringFrom(r.date as string);
        if (date !== selectedDate) continue;
        const status = String(r.status ?? 'pending');
        const start = pacificMinutesFromTimestamp(r.date as string);
        const end = start !== null ? start + 20 : null;
        const { statusLabel, statusGroup } = groupStatus(status, BICYCLE_LABELS);
        const repairTypes = Array.isArray(r.repairTypes) ? (r.repairTypes as string[]) : [];
        const single = r.repairType ? [String(r.repairType)] : [];
        const repairs = (repairTypes.length ? repairTypes : single).filter(Boolean).join(', ');
        const doneAt = r.doneAt as string | undefined;
        const doneMinutes = doneAt ? pacificMinutesFromTimestamp(doneAt) : null;
        const doneLabel = doneMinutes !== null ? ` · Done ${formatMinutesClock(doneMinutes)}` : '';
        items.push({
            id: `bicycle-${r.id}`,
            recordId: String(r.id),
            service: 'bicycle',
            guestId: String(r.guestId ?? ''),
            guestName: guestDisplayName(r.guestId ? guestMap.get(String(r.guestId)) : undefined),
            startMinutes: start,
            endMinutes: end,
            timeLabel: start !== null ? formatMinutesClock(start) : 'Today',
            rangeLabel: start !== null && end !== null ? formatMinutesRange(start, end) : 'Today',
            status,
            statusLabel,
            statusGroup,
            detail: `${repairs || 'Bicycle repair'}${doneLabel}`,
            sortTimestamp: toEpoch(r.date),
        });
    }

    // Sort chronologically by scheduled slot time (unscheduled items last), not record creation order.
    return items.sort((a, b) => {
        const aStart = a.startMinutes ?? Number.POSITIVE_INFINITY;
        const bStart = b.startMinutes ?? Number.POSITIVE_INFINITY;
        if (aStart !== bStart) return aStart - bStart;
        if (a.sortTimestamp !== b.sortTimestamp) return a.sortTimestamp - b.sortTimestamp;
        return a.id.localeCompare(b.id);
    });
}

export function filterTimelineItems(items: TimelineItem[], filter: TimelineFilter, showCancelled: boolean): TimelineItem[] {
    return items.filter((item) => {
        if (filter !== 'all' && item.service !== filter) return false;
        if (!showCancelled && item.statusGroup === 'cancelled') return false;
        return true;
    });
}

export function summarizeTimelineItems(items: TimelineItem[]) {
    let completed = 0;
    let active = 0;
    let scheduled = 0;
    let attention = 0;
    let cancelled = 0;
    let timedCount = 0;
    for (const item of items) {
        if (item.startMinutes !== null) timedCount++;
        if (item.statusGroup === 'completed') completed++;
        else if (item.statusGroup === 'active') active++;
        else if (item.statusGroup === 'scheduled') scheduled++;
        else if (item.statusGroup === 'attention') attention++;
        else cancelled++;
    }
    const nonCancelled = items.length - cancelled;
    const completionRate = nonCancelled > 0 ? Math.round((completed / nonCancelled) * 100) : 0;
    return {
        total: items.length,
        timedCount,
        unscheduledCount: items.length - timedCount,
        completed,
        active,
        scheduled,
        attention,
        cancelled,
        nonCancelled,
        completionRate,
    };
}

export const DEFAULT_DOMAIN_START = 7 * 60; // 7 AM
export const DEFAULT_DOMAIN_END = 14 * 60; // 2 PM

/** Whole-hour time domain that always covers the default service morning and any outlying timed items. */
export function computeTimeDomain(items: TimelineItem[]): [number, number] {
    let start = DEFAULT_DOMAIN_START;
    let end = DEFAULT_DOMAIN_END;
    for (const item of items) {
        if (item.startMinutes === null || item.statusGroup === 'cancelled') continue;
        const itemEnd = item.endMinutes ?? item.startMinutes;
        if (item.startMinutes < start) start = Math.floor(item.startMinutes / 60) * 60;
        if (itemEnd > end) end = Math.ceil(itemEnd / 60) * 60;
    }
    start = Math.max(0, start);
    end = Math.min(24 * 60, Math.max(start + 120, end));
    return [start, end];
}

export interface PackedItem {
    item: TimelineItem;
    subRow: number;
}

/** Assign overlapping items to sub-rows (interval partitioning) so no bars overlap visually. */
export function packSubRows(items: TimelineItem[]): { positioned: PackedItem[]; rowCount: number } {
    const timed = items
        .filter((item): item is TimelineItem & { startMinutes: number } => item.startMinutes !== null)
        .slice()
        .sort((a, b) => (a.startMinutes - b.startMinutes) || ((a.endMinutes ?? a.startMinutes) - (b.endMinutes ?? b.startMinutes)));

    const laneEnds: number[] = [];
    const positioned: PackedItem[] = [];
    for (const item of timed) {
        const end = item.endMinutes ?? item.startMinutes + 15;
        let lane = laneEnds.findIndex((laneEnd) => laneEnd <= item.startMinutes);
        if (lane === -1) {
            lane = laneEnds.length;
            laneEnds.push(end);
        } else {
            laneEnds[lane] = Math.max(laneEnds[lane], end);
        }
        positioned.push({ item, subRow: lane });
    }
    return { positioned, rowCount: Math.max(1, laneEnds.length) };
}

export interface ServiceHistogramBin {
    start: number;
    end: number;
    total: number;
    byService: Record<TimelineService, number>;
    items: TimelineItem[];
}

/** D3 histogram bins of non-cancelled timed items, with per-service breakdowns for stacked bars. */
export function buildServiceHistogram(items: TimelineItem[], domain: [number, number], stepMinutes = 30): ServiceHistogramBin[] {
    const timed = items.filter((item) => item.startMinutes !== null && item.statusGroup !== 'cancelled');
    const thresholds = range(domain[0] + stepMinutes, domain[1], stepMinutes);
    const bins = bin<TimelineItem, number>()
        .value((d) => d.startMinutes ?? domain[0])
        .domain([domain[0], domain[1]])
        .thresholds(thresholds)(timed);

    return bins.map((b) => {
        const byService: Record<TimelineService, number> = { shower: 0, laundry: 0, haircut: 0, bicycle: 0 };
        for (const item of b) byService[item.service]++;
        return {
            start: b.x0 ?? domain[0],
            end: b.x1 ?? domain[1],
            total: b.length,
            byService,
            items: b.slice(),
        };
    });
}

export function findPeakBin(bins: ServiceHistogramBin[]): ServiceHistogramBin | null {
    const peak = max(bins, (b) => b.total) ?? 0;
    if (peak <= 0) return null;
    return bins.find((b) => b.total === peak) ?? null;
}