import { pacificDateStringFrom } from '@/lib/utils/date';

/** How long after a slot starts staff can still book it from check-in. */
export const SLOT_BOOKING_GRACE_MINUTES = 10;

const PACIFIC_CLOCK = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

const pacificMinutesOfDay = (nowMs: number) => {
    const parts = PACIFIC_CLOCK.formatToParts(new Date(nowMs));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    return read('hour') * 60 + read('minute');
};

/**
 * Minutes until a slot starts on the Pacific service day (negative once it has
 * started). Accepts "08:30" and "08:30 - 09:45".
 */
export function minutesUntilSlot(slot: string, serviceDate: string, nowMs: number = Date.now()): number {
    const [hours, minutes] = slot.split(' - ')[0].trim().split(':').map(Number);
    const today = pacificDateStringFrom(nowMs);
    if (serviceDate < today) return Number.NEGATIVE_INFINITY;
    if (serviceDate > today) return Number.POSITIVE_INFINITY;
    return hours * 60 + minutes - pacificMinutesOfDay(nowMs);
}

/** True once the slot started at least SLOT_BOOKING_GRACE_MINUTES ago. */
export function hasSlotPassed(slot: string, serviceDate: string, nowMs: number = Date.now()): boolean {
    return minutesUntilSlot(slot, serviceDate, nowMs) <= -SLOT_BOOKING_GRACE_MINUTES;
}
