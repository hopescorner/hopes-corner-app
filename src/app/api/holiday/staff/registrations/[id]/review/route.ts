import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const { id } = await context.params;
        if (!id || !UUID_PATTERN.test(id)) {
            return NextResponse.json({ error: 'Valid registration ID is required' }, { status: 400 });
        }

        const body = await req.json().catch(() => null);
        const action = body?.action;
        if (action !== 'approve' && action !== 'cancel') {
            return NextResponse.json({ error: 'Action must be "approve" or "cancel"' }, { status: 400 });
        }

        const staffName =
            authorization.session.user.name ||
            authorization.session.user.email ||
            'staff';

        const supabase = getHolidayServiceClient();
        const { data, error } = await supabase.rpc('review_holiday_registration', {
            p_id: id,
            p_year: HOLIDAY_EVENT_YEAR,
            p_action: action,
            p_staff: staffName,
        });

        if (error) {
            console.error('[holiday-staff-review] Error reviewing registration:', error);
            return NextResponse.json({ error: 'Failed to review registration' }, { status: 500 });
        }

        if (!data) {
            return NextResponse.json(
                {
                    error:
                        action === 'cancel'
                            ? 'Registration cannot be cancelled (may already be checked in or missing).'
                            : 'Registration not found.',
                },
                { status: 409 }
            );
        }

        return NextResponse.json({ registration: data });
    } catch (error) {
        console.error('[holiday-staff-review] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
