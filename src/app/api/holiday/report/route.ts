import { NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayReportAccess } from '@/lib/holiday/staffAuth';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { STAFF_REGISTRATION_SELECT, deidentifiedHolidayRegistration } from '@/lib/holiday/staffRegistration';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const authorization = await requireHolidayReportAccess();
        if (!authorization.authorized) return authorization.response;

        const supabase = getHolidayServiceClient();
        const { data: regRows, error: regError } = await supabase
            .from('holiday_registrations')
            .select(STAFF_REGISTRATION_SELECT)
            .eq('event_year', HOLIDAY_EVENT_YEAR)
            .order('ticket_number', { ascending: true });

        if (regError) {
            console.error('[holiday-report] Error fetching registrations:', regError);
            return NextResponse.json({ error: 'Failed to fetch holiday report' }, { status: 500 });
        }

        const registrations = (regRows || []).map(deidentifiedHolidayRegistration);
        return NextResponse.json({ registrations });
    } catch (error) {
        console.error('[holiday-report] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
