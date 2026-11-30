import { NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import {
    getHolidayAgeGroup,
    isTeen14Plus,
    resolveHolidayChildAge,
} from '@/lib/holiday/ageGroups';
import { generateHolidayShopperToken } from '@/lib/holiday/shopperToken';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const supabase = getHolidayServiceClient();

        const { data: regRows, error: regError } = await supabase
            .from('holiday_registrations')
            .select('*')
            .eq('event_year', HOLIDAY_EVENT_YEAR)
            .order('ticket_number', { ascending: true });

        if (regError) {
            console.error('[holiday-staff-registrations] Error fetching registrations:', regError);
            return NextResponse.json({ error: 'Failed to fetch registrations' }, { status: 500 });
        }

        const regIds = (regRows || []).map((r) => r.id);
        let childrenRows: any[] = [];

        if (regIds.length > 0) {
            const { data: cData, error: cError } = await supabase
                .from('holiday_children')
                .select('*')
                .in('registration_id', regIds);

            if (cError) {
                console.error('[holiday-staff-registrations] Error fetching children:', cError);
            } else {
                childrenRows = cData || [];
            }
        }

        const childrenByReg: Record<string, any[]> = {};
        const teenCountByReg: Record<string, number> = {};
        for (const child of childrenRows) {
            if (!childrenByReg[child.registration_id]) {
                childrenByReg[child.registration_id] = [];
            }
            const resolvedAge = resolveHolidayChildAge({
                age: child.age,
                birthdate: child.birthdate,
            });
            const resolvedAgeGroup = getHolidayAgeGroup(resolvedAge);
            if (isTeen14Plus(resolvedAge)) {
                teenCountByReg[child.registration_id] = (teenCountByReg[child.registration_id] || 0) + 1;
            }
            childrenByReg[child.registration_id].push({
                id: child.id,
                registrationId: child.registration_id,
                name: child.name,
                birthdate: child.birthdate,
                age: resolvedAge,
                school: child.school,
                gender: child.gender,
                ageGroup: resolvedAgeGroup,
                createdAt: child.created_at,
            });
        }

        const registrations = (regRows || []).map((row) => {
            const children = childrenByReg[row.id] || [];
            const recommendedTeenCards = teenCountByReg[row.id] || 0;
            const teenCards =
                row.status === 'checked_in'
                    ? row.teen_cards
                    : Math.max(row.teen_cards ?? 0, recommendedTeenCards);
            const shopperToken = generateHolidayShopperToken({
                ticketNumber: row.ticket_number,
                timeSlot: row.time_slot,
                children: children.map((c: any) => ({
                    id: c.id,
                    age: c.age,
                    ageGroup: c.ageGroup,
                    gender: c.gender,
                })),
            });

            return {
                id: row.id,
                ticketNumber: row.ticket_number,
                eventYear: row.event_year,
                parentName: row.parent_name,
                phone: row.phone,
                city: row.city,
                housingStatus: row.housing_status,
                incomeRange: row.income_range,
                timeSlot: row.time_slot,
                language: row.language,
                status: row.status,
                groceryCards: row.grocery_cards,
                teenCards,
                notes: row.notes,
                checkedInAt: row.checked_in_at,
                checkedInBy: row.checked_in_by,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                children,
                shopperToken,
            };
        });

        return NextResponse.json({ registrations });
    } catch (error) {
        console.error('[holiday-staff-registrations] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
