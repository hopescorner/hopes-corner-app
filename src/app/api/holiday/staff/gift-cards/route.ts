import { NextRequest, NextResponse } from 'next/server';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import type { HolidayCardRecord } from '@/types/holiday';

// Keep full numbers out of the roster, shared store, shopper tokens and general CSV.
export async function GET(request: NextRequest) {
    const authorization = await requireHolidayStaff();
    if (!authorization.authorized) return authorization.response;

    const id = request.nextUrl.searchParams.get('id');
    const query = getHolidayServiceClient().from('holiday_registrations')
        .select('id, ticket_number, parent_name, updated_at, grocery_cards, teen_cards, holiday_gift_cards(kind, serial, position)')
        .eq('event_year', HOLIDAY_EVENT_YEAR)
        .eq('status', 'checked_in')
        .order('ticket_number');
    if (id !== null) query.eq('id', id);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: 'Could not load gift cards.' }, { status: 500 });

    const records: HolidayCardRecord[] = data.map((row) => {
        const cards = row.holiday_gift_cards.sort((a, b) => a.position - b.position);
        return {
            id: row.id,
            ticketNumber: row.ticket_number,
            parentName: row.parent_name,
            updatedAt: row.updated_at,
            groceryCards: row.grocery_cards,
            teenCards: row.teen_cards,
            cardNumbers: {
                grocery: cards.filter(c => c.kind === 'grocery').map(c => c.serial),
                teen: cards.filter(c => c.kind === 'teen').map(c => c.serial),
            },
        };
    });
    return NextResponse.json({ records }, { headers: { 'Cache-Control': 'private, no-store' } });
}
