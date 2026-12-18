import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const body = await req.json();
        const { id, expectedUpdatedAt } = body;

        if (!id || typeof id !== 'string') {
            return NextResponse.json({ error: 'Registration ID is required' }, { status: 400 });
        }
        if (
            expectedUpdatedAt !== undefined &&
            expectedUpdatedAt !== null &&
            (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt)))
        ) {
            return NextResponse.json({ error: 'Invalid registration timestamp' }, { status: 400 });
        }

        const { data, error } = await getHolidayServiceClient().rpc('undo_holiday_check_in', {
            p_id: id,
            p_year: HOLIDAY_EVENT_YEAR,
            p_expected: expectedUpdatedAt ?? null,
        });

        if (error) {
            console.error('[holiday-staff-undo] Error undoing check-in:', error.code);
            return NextResponse.json({ error: 'Failed to undo check-in' }, { status: 500 });
        }
        if (!data) {
            return NextResponse.json(
                { error: 'This family is no longer checked in or changed. Refresh the roster and try again.' },
                { status: 409 }
            );
        }

        return NextResponse.json({
            success: true,
            updatedAt: data.updated_at,
            registration: data,
        });
    } catch {
        console.error('[holiday-staff-undo] Unexpected error');
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
