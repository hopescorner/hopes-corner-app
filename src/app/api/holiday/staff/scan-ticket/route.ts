import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { STAFF_REGISTRATION_SELECT, staffRegistration } from '@/lib/holiday/staffRegistration';
import { NextRequest, NextResponse } from 'next/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { verifyHolidayTicketToken } from '@/lib/holiday/ticketToken';
import { getHolidayServiceClient } from '@/lib/holiday/server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const body = await req.json();
        const { token } = body;

        if (!token || typeof token !== 'string') {
            return NextResponse.json({ error: 'Missing or invalid ticket QR token' }, { status: 400 });
        }

        const verification = verifyHolidayTicketToken(token);
        if (!verification.valid) {
            return NextResponse.json({
                error: verification.error || 'Tampered or invalid ticket QR code',
                tampered: true,
            }, { status: 400 });
        }

        const { payload } = verification;
        const supabase = getHolidayServiceClient();

        const { data: regData, error: regError } = await supabase
            .from('holiday_registrations')
            .select(STAFF_REGISTRATION_SELECT)
            .eq('id', payload.id)
            .single();

        if (regError && regError.code !== 'PGRST116') {
            return NextResponse.json({ error: 'Could not load this ticket. Scan again.' }, { status: 503 });
        }
        if (!regData) {
            return NextResponse.json({
                error: `Ticket #${payload.ticketNumber} is validly signed but record was not found in database.`,
                payload,
            }, { status: 404 });
        }

        if (regData.event_year !== HOLIDAY_EVENT_YEAR || payload.eventYear !== regData.event_year ||
            payload.ticketNumber !== regData.ticket_number ||
            !['registered', 'waitlisted', 'checked_in'].includes(regData.status)) {
            return NextResponse.json({ error: 'Ticket is not active for this event. Check the roster.' }, { status: 409 });
        }

        if (!regData.holiday_children?.length) {
            return NextResponse.json({ error: 'Could not load the children for this ticket. Scan again.' }, { status: 503 });
        }

        const registration = staffRegistration(regData);
        return NextResponse.json({
            success: true,
            verified: true,
            payload,
            registration,
        });
    } catch (error) {
        console.error('[holiday-scan-ticket] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
