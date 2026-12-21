import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/config';

const HOLIDAY_STAFF_ROLES = new Set(['admin', 'staff']);
const HOLIDAY_REPORT_ROLES = new Set(['admin', 'staff', 'board']);

async function requireHolidayRoles(roles: Set<string>) {
    const session = await auth();

    if (!session?.user) {
        return {
            authorized: false as const,
            response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        };
    }

    if (!roles.has(session.user.role)) {
        return {
            authorized: false as const,
            response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
        };
    }

    return { authorized: true as const, session };
}

export async function requireHolidayStaff() {
    return requireHolidayRoles(HOLIDAY_STAFF_ROLES);
}

export async function requireHolidayReportAccess() {
    return requireHolidayRoles(HOLIDAY_REPORT_ROLES);
}
