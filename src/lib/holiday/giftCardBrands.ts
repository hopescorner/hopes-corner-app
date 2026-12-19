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
