import { NextRequest, NextResponse } from 'next/server';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { calculateRecommendedCards } from '@/lib/holiday/ageGroups';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { pacificDateStringFrom } from '@/lib/utils/date';
import type { HolidayAgeGroup, HolidayCardBrand, HolidayCardRecord } from '@/types/holiday';

// Keep full numbers out of the roster, shared store, shopper tokens and general CSV.
export async function GET(request: NextRequest) {
    const authorization = await requireHolidayStaff();
    if (!authorization.authorized) return authorization.response;

    const id = request.nextUrl.searchParams.get('id');
    const query = getHolidayServiceClient().from('holiday_registrations')
        .select('id, ticket_number, parent_name, updated_at, checked_in_at, grocery_cards, teen_cards, holiday_children(age, birthdate, age_group), holiday_gift_cards(kind, serial, position, brand, brand_name, amount)')
        .eq('event_year', HOLIDAY_EVENT_YEAR)
        .eq('status', 'checked_in')
        .order('ticket_number');
    if (id !== null) query.eq('id', id);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: 'Could not load gift cards.' }, { status: 500 });

    const records: HolidayCardRecord[] = data.map((row) => {
        const cards = row.holiday_gift_cards.sort((a, b) => a.position - b.position);
        const grocery = cards.filter(c => c.kind === 'grocery');
        const teen = cards.filter(c => c.kind === 'teen');
        const brands = (list: typeof cards) => list.map(c => (c.brand ?? null) as HolidayCardBrand | null);
        const custom = (list: typeof cards) => list.map(c =>
            c.brand === 'custom' ? { name: c.brand_name as string, amount: c.amount as number } : null);
        const rawChildren = (row as {
            holiday_children?: Array<{ age?: number | null; birthdate?: string | null; age_group?: HolidayAgeGroup | null }>;
            checked_in_at?: string | null;
        }).holiday_children;
        const checkedInAt = (row as { checked_in_at?: string | null }).checked_in_at;
        const eligible = Array.isArray(rawChildren)
            ? calculateRecommendedCards(
                rawChildren.map((child) => ({
                    age: child.age,
                    birthdate: child.birthdate,
                    ageGroup: child.age_group,
                })),
                checkedInAt ? pacificDateStringFrom(checkedInAt) : undefined
            )
            : null;
        return {
            id: row.id,
            ticketNumber: row.ticket_number,
            parentName: row.parent_name,
            updatedAt: row.updated_at,
            groceryCards: row.grocery_cards,
            teenCards: row.teen_cards,
            ...(eligible ? { eligibleGrocery: eligible.groceryCards, eligibleTeen: eligible.teenCards } : {}),
            cardNumbers: {
                grocery: grocery.map(c => c.serial),
                teen: teen.map(c => c.serial),
                ...(cards.some(c => c.brand) ? { brands: { grocery: brands(grocery), teen: brands(teen) } } : {}),
                ...(cards.some(c => c.brand === 'custom') ? { custom: { grocery: custom(grocery), teen: custom(teen) } } : {}),
            },
        };
    });
    return NextResponse.json({ records }, { headers: { 'Cache-Control': 'private, no-store' } });
}
