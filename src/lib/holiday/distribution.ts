import type { HolidayCardNumbers, HolidayRegistration } from '@/types/holiday';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { HOLIDAY_CARD_OPTIONS } from './giftCardBrands';
import { getToysForAgeGroup, resolveHolidayChildAgeGroup } from './ageGroups';

// Birthdays after check-in must not change the shopper list or reported age groups.
export function holidayAllocationDate(reg: HolidayRegistration, referenceDate?: string | Date) {
    return reg.status === 'checked_in' && reg.checkedInAt
        ? pacificDateStringFrom(reg.checkedInAt) : referenceDate;
}

export function holidayToyCount(reg: HolidayRegistration, referenceDate?: string | Date) {
    const date = holidayAllocationDate(reg, referenceDate);
    return (reg.children ?? []).reduce((sum, child) =>
        sum + (getToysForAgeGroup(resolveHolidayChildAgeGroup(child, date)) ?? 0), 0);
}

export function cardNumberError(cards: HolidayCardNumbers, grocery: number, teen: number): string | null {
    if (!Array.isArray(cards?.grocery) || !Array.isArray(cards?.teen)) return 'Invalid card list.';
    if (cards.grocery.length > grocery || cards.teen.length > teen) {
        return 'Clear extra card numbers before reducing the count.';
    }
    const seen = new Set<string>();
    for (const serial of [...cards.grocery, ...cards.teen]) {
        if (typeof serial !== 'string' || !/^[A-Za-z0-9-]{4,80}$/.test(serial)) {
            return 'Use 4–80 letters, digits or hyphens for each card number.';
        }
        const key = serial.replaceAll('-', '').toUpperCase();
        if (key.length < 4) return 'Enter at least four letters or digits per card.';
        if (seen.has(key)) return 'This card number appears twice. Check each card.';
        seen.add(key);
    }
    if (cards.brands !== undefined) {
        for (const kind of ['grocery', 'teen'] as const) {
            const brands = cards.brands?.[kind];
            if (!Array.isArray(brands) || brands.length > cards[kind].length ||
                brands.some(brand => brand !== null && !HOLIDAY_CARD_OPTIONS[kind].brands.includes(brand))) {
                return 'Choose a listed store for each card.';
            }
        }
    }
    return null;
}
