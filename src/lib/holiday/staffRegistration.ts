import type { HolidayChild, HolidayRegistration } from '@/types/holiday';
import { getHolidayAgeGroup, isTeen14Plus, resolveHolidayChildAge } from './ageGroups';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { generateHolidayShopperToken } from './shopperToken';

// Fetch one snapshot so a concurrent family edit can't mix two versions of a
// registration. Nesting also avoids a long URL containing every registration ID.
export const STAFF_REGISTRATION_SELECT = '*, holiday_children(*), holiday_gift_cards(kind)';

interface ChildRow {
    id: string;
    name: string;
    birthdate: string | null;
    age: number;
    school: string | null;
    gender: string | null;
    created_at: string;
}

export function staffRegistration(row: Record<string, any>): HolidayRegistration {
    const allocationDate = row.status === 'checked_in' && row.checked_in_at
        ? pacificDateStringFrom(row.checked_in_at) : undefined;
    const rows: ChildRow[] = row.holiday_children;
    const children: HolidayChild[] = rows.map((child) => {
        const age = resolveHolidayChildAge(child, allocationDate);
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
    const teenCards = row.status === 'checked_in'
        ? row.teen_cards
        : Math.max(row.teen_cards ?? 0, children.filter((child) => isTeen14Plus(child.age)).length);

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
        recordedCardCount: row.holiday_gift_cards?.length ?? 0,
        groceryCards: row.grocery_cards,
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
