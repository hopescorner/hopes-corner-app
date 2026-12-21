import type {
    HolidayCardBrand,
    HolidayCardKind,
    HolidayChild,
    HolidayFraudFlag,
    HolidayGiftCardSummary,
    HolidayRegistration,
    HolidayReviewStatus,
} from '@/types/holiday';
import { getHolidayAgeGroup, getTeenCardCountForAge, resolveHolidayChildAge } from './ageGroups';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { HOLIDAY_CARD_OPTIONS } from './giftCardBrands';
import { generateHolidayShopperToken } from './shopperToken';

export const STAFF_REGISTRATION_SELECT = '*, holiday_children(*), holiday_gift_cards(kind, position, brand, brand_name, amount)';

interface ChildRow {
    id: string;
    name: string;
    birthdate: string | null;
    age: number;
    school: string | null;
    gender: string | null;
    created_at: string;
}

interface GiftCardRow {
    kind: HolidayCardKind;
    position?: number | null;
    brand?: HolidayCardBrand | null;
    brand_name?: string | null;
    amount?: number | null;
}

function mapGiftCardSummaries(rows: GiftCardRow[] | undefined): HolidayGiftCardSummary[] {
    if (!rows?.length) return [];
    const sorted = [...rows].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'grocery' ? -1 : 1;
        return (a.position ?? 0) - (b.position ?? 0);
    });
    return sorted.map((card) => {
        const brand = card.brand ?? null;
        const defaultAmount = HOLIDAY_CARD_OPTIONS[card.kind]?.amount ?? 0;
        const amount = brand === 'custom' && typeof card.amount === 'number' ? card.amount : defaultAmount;
        return {
            kind: card.kind,
            brand,
            ...(brand === 'custom' && card.brand_name ? { brandName: card.brand_name } : {}),
            amount,
        };
    });
}

export function staffRegistration(row: Record<string, any>): HolidayRegistration {
    const allocationDate = row.status === 'checked_in' && row.checked_in_at
        ? pacificDateStringFrom(row.checked_in_at) : undefined;
    const rows: ChildRow[] = row.holiday_children;
    let recommendedTeenCards = 0;
    const children: HolidayChild[] = rows.map((child) => {
        const age = resolveHolidayChildAge(child, allocationDate);
        recommendedTeenCards += getTeenCardCountForAge(age);
        return {
            id: child.id,
            registrationId: row.id,
            name: child.name,
            birthdate: child.birthdate ?? undefined,
            age,
            school: child.school ?? undefined,
            gender: child.gender ?? undefined,
            ageGroup: getHolidayAgeGroup(age),
            createdAt: child.created_at,
        };
    });
    const giftCards = mapGiftCardSummaries(row.holiday_gift_cards);
    let recordedGrocery = 0;
    let recordedTeen = 0;
    for (const card of giftCards) {
        if (card.kind === 'grocery') recordedGrocery += 1;
        else if (card.kind === 'teen') recordedTeen += 1;
    }
    const isWaitlisted = row.status === 'waitlisted';
    const isCheckedIn = row.status === 'checked_in';
    const groceryCards = isWaitlisted ? 0 : isCheckedIn ? recordedGrocery : (row.grocery_cards ?? 0);
    const teenCards = isWaitlisted
        ? 0
        : isCheckedIn
            ? recordedTeen
            : Math.max(row.teen_cards ?? 0, recommendedTeenCards);

    const reviewStatus: HolidayReviewStatus =
        row.review_status === 'needs_review' ||
        row.review_status === 'approved' ||
        row.review_status === 'rejected'
            ? row.review_status
            : 'none';
    const fraudFlags: HolidayFraudFlag[] = Array.isArray(row.fraud_flags)
        ? row.fraud_flags.filter(
            (flag): flag is HolidayFraudFlag =>
                Boolean(flag) &&
                typeof flag === 'object' &&
                typeof (flag as HolidayFraudFlag).code === 'string' &&
                typeof (flag as HolidayFraudFlag).message === 'string'
        )
        : [];

    return {
        id: row.id,
        ticketNumber: row.ticket_number,
        eventYear: row.event_year,
        parentName: row.parent_name,
        phone: row.phone,
        city: row.city,
        housingStatus: row.housing_status,
        incomeRange: row.income_range,
        timeSlot: row.time_slot,
        language: row.language,
        status: row.status,
        recordedCardCount: giftCards.length,
        cardsCompleted: Boolean(row.cards_completed),
        reviewStatus,
        fraudFlags,
        reviewedAt: row.reviewed_at ?? undefined,
        reviewedBy: row.reviewed_by ?? undefined,
        giftCards,
        groceryCards,
        teenCards,
        notes: row.notes,
        checkedInAt: row.checked_in_at,
        checkedInBy: row.checked_in_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        children,
        shopperToken: children.length ? generateHolidayShopperToken({
            ticketNumber: row.ticket_number,
            timeSlot: row.time_slot,
            children,
        }) : undefined,
    };
}

export function deidentifiedHolidayRegistration(row: Record<string, any>): HolidayRegistration {
    const reg = staffRegistration(row);
    return {
        ...reg,
        ticketNumber: 0,
        parentName: '',
        phone: '',
        notes: undefined,
        checkedInBy: undefined,
        reviewStatus: undefined,
        fraudFlags: undefined,
        reviewedAt: undefined,
        reviewedBy: undefined,
        shopperToken: undefined,
        children: (reg.children ?? []).map((child) => ({
            id: child.id,
            name: '',
            age: child.age,
            ageGroup: child.ageGroup,
            gender: child.gender,
        })),
    };
}
