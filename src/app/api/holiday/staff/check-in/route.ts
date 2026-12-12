import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { isValidHolidayCardCount, isValidHolidayNotes } from '@/lib/holiday/validation';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
    return saveCheckIn(req, false);
}

export function PATCH(req: NextRequest) {
    return saveCheckIn(req, true);
}

async function saveCheckIn(req: NextRequest, editing: boolean) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;
        const { session } = authorization;

        const body = await req.json();
        const { id, groceryCards, teenCards, notes, expectedUpdatedAt } = body;

        if (!id) {
            return NextResponse.json({ error: 'Registration ID is required' }, { status: 400 });
        }
        if (editing && (!expectedUpdatedAt || groceryCards === undefined || teenCards === undefined || notes === undefined)) {
            return NextResponse.json({ error: 'Reopen the check-in to edit cards and notes.' }, { status: 400 });
        }
        if (expectedUpdatedAt !== undefined && (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt)))) {
            return NextResponse.json({ error: 'Invalid registration timestamp' }, { status: 400 });
        }
        if (groceryCards !== undefined && !isValidHolidayCardCount(groceryCards)) {
            return NextResponse.json({ error: 'Grocery card count must be a whole number from 0 to 100' }, { status: 400 });
        }
        if (teenCards !== undefined && !isValidHolidayCardCount(teenCards)) {
            return NextResponse.json({ error: 'Teen card count must be a whole number from 0 to 100' }, { status: 400 });
        }
        if (!isValidHolidayNotes(notes)) {
            return NextResponse.json({ error: 'Notes are too long' }, { status: 400 });
        }

        const supabase = getHolidayServiceClient();
        const staffIdentifier = session.user.name || session.user.email || 'Staff';

        // Editing cards must never change who checked the family in or when.
        const query = supabase
            .from('holiday_registrations')
            .update({
                grocery_cards: groceryCards ?? 1,
                teen_cards: teenCards ?? 0,
                notes: notes ?? null,
                ...(!editing && {
                    status: 'checked_in',
                    checked_in_at: new Date().toISOString(),
                    checked_in_by: staffIdentifier,
                }),
            })
            .eq('id', id)
            .in('status', editing ? ['checked_in'] : ['registered', 'waitlisted']);
        if (expectedUpdatedAt) query.eq('updated_at', expectedUpdatedAt);
        const { data, error } = await query.select().maybeSingle();

        if (error) {
            console.error('[holiday-staff-checkin] Error checking in:', error);
            return NextResponse.json({ error: 'Failed to complete check-in' }, { status: 500 });
        }
        if (!data) {
            return NextResponse.json({ error: 'This registration changed. Reopen the ticket to review it.' }, { status: 409 });
        }

        return NextResponse.json({ success: true, registration: data });
    } catch (error) {
        console.error('[holiday-staff-checkin] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
