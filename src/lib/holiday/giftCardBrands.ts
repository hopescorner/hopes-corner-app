import type { HolidayCardBrand, HolidayCardKind, HolidayCardNumbers, HolidayGiftCardSummary } from '@/types/holiday';

export const HOLIDAY_CARD_OPTIONS: Record<HolidayCardKind, { amount: number; brands: HolidayCardBrand[] }> = {
    grocery: { amount: 50, brands: ['walmart', 'target', 'safeway', 'custom'] },
    teen: { amount: 25, brands: ['target', 'walmart', 'custom'] },
};

export const HOLIDAY_CARD_BRAND_NAMES: Record<HolidayCardBrand, string> = {
    walmart: 'Walmart',
    target: 'Target',
    safeway: 'Safeway',
    custom: 'Other',
};

export const MAX_CUSTOM_CARD_NAME_LENGTH = 40;
export const MAX_CUSTOM_CARD_AMOUNT = 1000;

const WALMART_SERIAL_PATTERN = /^(?:SC)?874586\d{10,}$/;
const TARGET_SERIAL_PATTERN = /^(?:04181[78]\d{22}|042000\d{20}|AT\d{9}|196742\d{5}605812\d{13})$/;
const SAFEWAY_SERIAL_PATTERN = /^799366968676394252\d{12}$/;

export function inferHolidayCardBrand(serial: string, kind: HolidayCardKind): HolidayCardBrand | null {
    const clean = serial.trim().replaceAll('-', '').toUpperCase();
    let inferred: HolidayCardBrand | null = null;
    if (WALMART_SERIAL_PATTERN.test(clean)) {
        inferred = 'walmart';
    } else if (TARGET_SERIAL_PATTERN.test(clean)) {
        inferred = 'target';
    } else if (SAFEWAY_SERIAL_PATTERN.test(clean)) {
        inferred = 'safeway';
    }
    if (!inferred || !HOLIDAY_CARD_OPTIONS[kind].brands.includes(inferred)) {
        return null;
    }
    return inferred;
}

export function fillMissingHolidayCardBrands(cards: HolidayCardNumbers): HolidayCardNumbers {
    const nextBrands: Record<HolidayCardKind, (HolidayCardBrand | null)[]> = {
        grocery: [],
        teen: [],
    };
    let changed = false;
    for (const kind of ['grocery', 'teen'] as const) {
        const serials = cards[kind];
        const existingBrands = cards.brands?.[kind];
        for (let i = 0; i < serials.length; i++) {
            const existing = existingBrands?.[i] ?? null;
            if (existing !== null) {
                nextBrands[kind].push(existing);
                continue;
            }
            const inferred = inferHolidayCardBrand(serials[i], kind);
            if (inferred !== null) changed = true;
            nextBrands[kind].push(inferred);
        }
    }
    if (!changed) return cards;
    return { ...cards, brands: nextBrands };
}

export function summarizeHolidayCardNumbers(cards?: HolidayCardNumbers): HolidayGiftCardSummary[] {
    if (!cards) return [];
    const summaries: HolidayGiftCardSummary[] = [];
    for (const kind of ['grocery', 'teen'] as const) {
        const serials = cards[kind] ?? [];
        const brands = cards.brands?.[kind];
        const custom = cards.custom?.[kind];
        const defaultAmount = HOLIDAY_CARD_OPTIONS[kind].amount;
        for (let i = 0; i < serials.length; i++) {
            const brand = brands?.[i] ?? null;
            const detail = brand === 'custom' ? custom?.[i] : null;
            summaries.push({
                kind,
                brand,
                ...(detail?.name ? { brandName: detail.name } : {}),
                amount: detail?.amount ?? defaultAmount,
            });
        }
    }
    return summaries;
}

export function formatHolidayGiftCardLabel(card: HolidayGiftCardSummary): string {
    if (card.brand === 'custom' && card.brandName) {
        return `${card.brandName} ($${card.amount})`;
    }
    if (card.brand && card.brand !== 'custom') {
        return `${HOLIDAY_CARD_BRAND_NAMES[card.brand]} ($${card.amount})`;
    }
    return `Store not specified ($${card.amount})`;
}
