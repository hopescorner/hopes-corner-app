import type { HolidayCardNumbers, HolidayRegistration } from '@/types/holiday';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { HOLIDAY_CARD_OPTIONS, MAX_CUSTOM_CARD_AMOUNT, MAX_CUSTOM_CARD_NAME_LENGTH } from './giftCardBrands';
import { HOLIDAY_WAITLIST_TIME_SLOT } from './constants';
import { calculateRecommendedCards, getToysForAgeGroup, resolveHolidayChildAgeGroup } from './ageGroups';

// Birthdays after check-in must not change the shopper list or reported age groups.
export function holidayAllocationDate(reg: HolidayRegistration, referenceDate?: string | Date) {
    return reg.status === 'checked_in' && reg.checkedInAt
        ? pacificDateStringFrom(reg.checkedInAt) : referenceDate;
}

// Completed is a roster filter only. The registration remains checked in.
export function holidayRosterProgress(reg: HolidayRegistration, referenceDate?: string) {
    if (reg.status !== 'checked_in') return { status: reg.status, recorded: 0, total: 0 };

    // Checked-in counts reflect saved serials. Compare each kind separately so
    // an extra grocery card cannot cover a missing teen card (or vice versa).
    const eligible = reg.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT
        ? { groceryCards: 0, teenCards: 0 }
        : calculateRecommendedCards(reg.children ?? [], holidayAllocationDate(reg, referenceDate));
    const recorded = reg.recordedCardCount ?? 0;
    const total = Math.max(eligible.groceryCards, reg.groceryCards) + Math.max(eligible.teenCards, reg.teenCards);
    const complete = recorded > 0 && recorded === total && recorded === reg.groceryCards + reg.teenCards;
    return { status: complete ? 'completed' : 'checked_in', recorded, total } as const;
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
    if (cards.custom !== undefined && (!Array.isArray(cards.custom?.grocery) || !Array.isArray(cards.custom?.teen))) {
        return 'Invalid card list.';
    }
    for (const kind of ['grocery', 'teen'] as const) {
        const details = cards.custom?.[kind] ?? [];
        if (details.length > cards[kind].length) return 'Invalid card list.';
        for (let index = 0; index < cards[kind].length; index++) {
            const detail = details[index] ?? null;
            if (cards.brands?.[kind]?.[index] !== 'custom') {
                if (detail !== null) return 'Invalid card list.';
                continue;
            }
            if (typeof detail?.name !== 'string' || detail.name !== detail.name.trim() ||
                !detail.name || detail.name.length > MAX_CUSTOM_CARD_NAME_LENGTH) {
                return 'Enter the store name for each Other card.';
            }
            if (!Number.isInteger(detail.amount) || detail.amount < 1 || detail.amount > MAX_CUSTOM_CARD_AMOUNT) {
                return `Enter a whole dollar amount from 1 to ${MAX_CUSTOM_CARD_AMOUNT} for each Other card.`;
            }
        }
    }
    return null;
}
