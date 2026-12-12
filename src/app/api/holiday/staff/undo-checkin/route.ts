import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { HOLIDAY_WAITLIST_TIME_SLOT } from '@/lib/holiday/constants';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const body = await req.json();
        const { id, expectedUpdatedAt } = body;

        if (!id) {
            return NextResponse.json({ error: 'Registration ID is required' }, { status: 400 });
        }

        const supabase = getHolidayServiceClient();

        const { data: existing, error: existingError } = await supabase
            .from('holiday_registrations')
            .select('time_slot')
            .eq('id', id)
            .single();

        if (existingError || !existing) {
            console.error('[holiday-staff-undo] Error loading registration for undo:', existingError);
            return NextResponse.json({ error: 'Registration not found' }, { status: 404 });
        }

        const query = supabase
            .from('holiday_registrations')
            .update({
                status: existing.time_slot === HOLIDAY_WAITLIST_TIME_SLOT ? 'waitlisted' : 'registered',
                checked_in_at: null,
                checked_in_by: null,
            })
            .eq('id', id)
            .eq('status', 'checked_in');
        if (expectedUpdatedAt) query.eq('updated_at', expectedUpdatedAt);
        const { data, error } = await query.select('id, updated_at')
            .maybeSingle();

        if (error) {
            console.error('[holiday-staff-undo] Error undoing check-in:', error);
            return NextResponse.json({ error: 'Failed to undo check-in' }, { status: 500 });
        }
        if (!data) {
            return NextResponse.json({ error: 'This family is no longer checked in' }, { status: 409 });
        }

        return NextResponse.json({ success: true, updatedAt: data.updated_at });
    } catch (error) {
        console.error('[holiday-staff-undo] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
