import type { HolidayCardBrand, HolidayCardKind } from '@/types/holiday';

// Keep in step with the holiday_gift_cards brand check in supabase/migrations.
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
