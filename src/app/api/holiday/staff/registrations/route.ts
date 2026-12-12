import { NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { STAFF_REGISTRATION_SELECT, staffRegistration } from '@/lib/holiday/staffRegistration';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const supabase = getHolidayServiceClient();

        const { data: regRows, error: regError } = await supabase
            .from('holiday_registrations')
            .select(STAFF_REGISTRATION_SELECT)
            .eq('event_year', HOLIDAY_EVENT_YEAR)
            .order('ticket_number', { ascending: true });

        if (regError) {
            console.error('[holiday-staff-registrations] Error fetching registrations:', regError);
            return NextResponse.json({ error: 'Failed to fetch registrations' }, { status: 500 });
        }

        const registrations = (regRows || []).map(staffRegistration);
        return NextResponse.json({ registrations });
    } catch (error) {
        console.error('[holiday-staff-registrations] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
