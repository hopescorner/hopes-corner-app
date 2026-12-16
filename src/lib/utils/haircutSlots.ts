import { pacificDateStringFrom, todayPacificDateString } from './date';

export const HAIRCUT_STYLISTS = ['Stylist 1', 'Stylist 2', 'Stylist 3', 'Stylist 4'] as const;

export const HAIRCUT_STATUS = {
    ASSIGNED: 'assigned',
    WAITING: 'waiting',
    DONE: 'done',
    CANCELLED: 'cancelled',
    NO_SHOW: 'no_show',
} as const;

export type HaircutStatus = (typeof HAIRCUT_STATUS)[keyof typeof HAIRCUT_STATUS];

export const HAIRCUT_SLOT_OCCUPYING_STATUSES = new Set<string>([
    HAIRCUT_STATUS.ASSIGNED,
    HAIRCUT_STATUS.WAITING,
    HAIRCUT_STATUS.DONE,
]);

export const HAIRCUT_VOID_STATUSES = new Set<string>([
    HAIRCUT_STATUS.CANCELLED,
    HAIRCUT_STATUS.NO_SHOW,
]);

export const HAIRCUT_PHOTO_WAIVER_VERSION = 'v1';

export const HAIRCUT_PHOTO_WAIVER_TEXT =
    "I voluntarily authorize Hope's Corner and its volunteers/stylists to take before-and-after photographs of my haircut today. I understand participation is completely optional and does not affect my access to haircuts or any other Hope's Corner services. I grant permission for these photos to be stored securely and used for program documentation and outreach/storytelling purposes, and I may revoke this permission at any time by asking staff to delete my photos.";

export interface NextAvailableHaircutSlot {
    slotTime: string;
    stylistName: string;
    label: string;
}

export function generateHaircutSlots(): string[] {
    const slots: string[] = [];
    const startMinutes = 8 * 60;
    const endMinutes = 10 * 60;

    for (let current = startMinutes; current <= endMinutes; current += 15) {
        const hours = Math.floor(current / 60);
        const minutes = current % 60;
        slots.push(`${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`);
    }

    return slots;
}

export function normalizeHaircutSlotTime(slotTime?: string | null): string | undefined {
    const trimmed = slotTime?.trim();
    if (!trimmed) return undefined;
    const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return trimmed;
    const hours = match[1].padStart(2, '0');
    const minutes = match[2];
    return `${hours}:${minutes}`;
}

export function displayHaircutSlotTime(slotTime?: string | null): string {
    const normalized = normalizeHaircutSlotTime(slotTime);
    if (!normalized) return '';
    const [hoursRaw, minutesRaw] = normalized.split(':');
    const hours = Number(hoursRaw);
    const minutes = Number(minutesRaw);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return normalized;
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${minutes.toString().padStart(2, '0')} ${period}`;
}

export function isHaircutActiveStatus(status?: string | null): boolean {
    if (!status) return true;
    return !HAIRCUT_VOID_STATUSES.has(status);
}

export function isHaircutCompletedForReports(status?: string | null): boolean {
    return !status || status === HAIRCUT_STATUS.DONE;
}

export function findNextAvailableHaircutSlot(
    haircutRecords: Array<{
        serviceDate?: string;
        dateKey?: string;
        date?: string;
        slotTime?: string;
        stylistName?: string;
        status?: string;
    }> = [],
    targetDate: string,
): NextAvailableHaircutSlot | null {
    const slots = generateHaircutSlots();
    const occupied = new Set<string>();

    for (const record of haircutRecords) {
        if (!record) continue;
        if (!isHaircutActiveStatus(record.status)) continue;
        const recordDate = record.serviceDate || record.dateKey || (record.date ? pacificDateStringFrom(record.date) : '');
        if (recordDate !== targetDate) continue;
        const slot = normalizeHaircutSlotTime(record.slotTime);
        if (slot && record.stylistName) {
            occupied.add(`${slot}|${record.stylistName}`);
        }
    }

    for (const slotTime of slots) {
        for (const stylistName of HAIRCUT_STYLISTS) {
            if (!occupied.has(`${slotTime}|${stylistName}`)) {
                return {
                    slotTime,
                    stylistName,
                    label: `${displayHaircutSlotTime(slotTime)} · ${stylistName}`,
                };
            }
        }
    }

    return null;
}

export function buildHaircutPhotoFilename(
    guestName: string,
    serviceDate: string | undefined | null,
    stage: 'before' | 'after',
    mimeOrDataUrl?: string | null,
): string {
    const safeName =
        (guestName || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 64) || 'guest';

    const trimmedDate = serviceDate?.trim();
    let safeDate: string;
    if (trimmedDate && /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
        safeDate = trimmedDate;
    } else if (trimmedDate) {
        safeDate = pacificDateStringFrom(trimmedDate);
    } else {
        safeDate = todayPacificDateString();
    }

    const mimeSample = (mimeOrDataUrl || '').toLowerCase();
    let ext = 'jpg';
    if (mimeSample.includes('image/png')) {
        ext = 'png';
    } else if (mimeSample.includes('image/webp')) {
        ext = 'webp';
    }

    return `${safeName}-${safeDate}-${stage}.${ext}`;
}
