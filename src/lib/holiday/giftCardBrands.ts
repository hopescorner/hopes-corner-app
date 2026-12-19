import type { HolidayCardBrand, HolidayCardKind } from '@/types/holiday';

// Keep in step with the holiday_gift_cards brand check in supabase/migrations.
export const HOLIDAY_CARD_OPTIONS: Record<HolidayCardKind, { amount: number; brands: HolidayCardBrand[] }> = {
    grocery: { amount: 50, brands: ['walmart', 'target', 'safeway'] },
    teen: { amount: 25, brands: ['target', 'walmart'] },
};

export const HOLIDAY_CARD_BRAND_NAMES: Record<HolidayCardBrand, string> = {
    walmart: 'Walmart',
    target: 'Target',
    safeway: 'Safeway',
};
