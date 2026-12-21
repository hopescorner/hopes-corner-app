import { todayPacificDateString } from '@/lib/utils/date';

export const WALMART_SHOWER_GC_AMOUNT = 25;
export const WALMART_SHOWER_GC_BRAND = 'walmart' as const;
export const WALMART_SHOWER_GC_STAFF = ['Araceli', 'Isabelle', 'Priscilla'] as const;
export const WALMART_SHOWER_GC_DEFAULT_STAFF = 'Isabelle' as const;

export type WalmartShowerGCStaff = (typeof WALMART_SHOWER_GC_STAFF)[number];

export interface ShowerWalmartGiftCard {
    id: string;
    guestId: string;
    showerReservationId: string | null;
    season: string;
    brand: 'walmart';
    amount: number;
    last4: string;
    handedOutBy: WalmartShowerGCStaff;
    issuedAt: string;
}

function parseYearMonth(dateStr?: string): { year: number; month: number } | null {
    const resolved = dateStr ?? todayPacificDateString();
    const match = /^(\d{4})-(\d{2})-\d{2}/.exec(resolved.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        return null;
    }
    return { year, month };
}

export function isWalmartShowerGiftCardSeason(dateStr?: string): boolean {
    const ym = parseYearMonth(dateStr);
    if (!ym) return false;
    return ym.month === 12 || ym.month === 1;
}

export function getWalmartShowerGiftCardSeason(dateStr?: string): string | null {
    const ym = parseYearMonth(dateStr);
    if (!ym) return null;
    if (ym.month === 12) return `${ym.year}-${ym.year + 1}`;
    if (ym.month === 1) return `${ym.year - 1}-${ym.year}`;
    return null;
}

export function normalizeWalmartGiftCardSerial(raw: string): string {
    return raw.trim();
}

export function validateWalmartGiftCardSerial(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = normalizeWalmartGiftCardSerial(raw);
    if (trimmed.length < 4) return 'Enter at least 4 characters from the QR code or card.';
    if (trimmed.length > 120) return 'Card code is too long (max 120 characters).';
    if (/\s/.test(trimmed)) return 'Card code cannot contain spaces.';
    return null;
}

export function getSerialLast4(serial: string): string {
    const clean = serial.trim().replaceAll('-', '');
    return clean.slice(-4);
}

export function normalizeWalmartStaffName(raw: unknown): WalmartShowerGCStaff | null {
    if (raw === undefined || raw === null || raw === '') return WALMART_SHOWER_GC_DEFAULT_STAFF;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    const match = WALMART_SHOWER_GC_STAFF.find((name) => name === trimmed);
    return match ?? null;
}
