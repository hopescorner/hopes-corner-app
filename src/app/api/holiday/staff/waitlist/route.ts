import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { HolidayRegistrationInput } from '@/types/holiday';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { holidayRegistrationValidationError } from '@/lib/holiday/validation';
import { resolveHolidayChildAge, resolveHolidayChildAgeGroup } from '@/lib/holiday/ageGroups';
import { generateHolidayShopperToken } from '@/lib/holiday/shopperToken';
import {
    createWaitlistRegistrationCompatibility,
    shouldUseWaitlistCompatibility,
} from '@/lib/holiday/waitlistCompatibility';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;

        const body: HolidayRegistrationInput = await req.json();
        const validationError = holidayRegistrationValidationError(body, {
            requireBirthdate: true,
            requireSchool: true,
        });
        if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

        const supabase = getHolidayServiceClient();

        const rpcResult = await supabase.rpc('create_holiday_waitlist_family', {
            p_parent_name: body.parentName.trim(),
            p_phone: body.phone.trim(),
            p_city: body.city.trim(),
            p_housing_status: body.housingStatus || 'house_apartment',
            p_income_range: body.incomeRange || '0_40k',
            p_language: body.language || 'en',
            p_children: body.children.map((c) => {
                const birthdate = c.birthdate?.trim() || null;
                return {
                    name: c.name.trim(),
                    birthdate,
                    age: resolveHolidayChildAge({ age: c.age, birthdate }),
                    school: c.school?.trim() || null,
                    gender: c.gender?.trim() || null,
                };
            }),
        });

        let data = rpcResult.data;
        if (rpcResult.error) {
            console.error('[holiday-staff-waitlist] Error in create_holiday_waitlist_family RPC:', {
                code: rpcResult.error.code,
                message: rpcResult.error.message,
                details: rpcResult.error.details,
                hint: rpcResult.error.hint,
            });
            if (!shouldUseWaitlistCompatibility(rpcResult.error)) {
                return NextResponse.json(
                    { error: rpcResult.error.message || 'Failed to create waitlist record' },
                    { status: 500 }
                );
            }

            console.warn('[holiday-staff-waitlist] Using compatibility insert:', rpcResult.error.code);
            data = await createWaitlistRegistrationCompatibility(supabase, body);
        }

        const shopperToken = generateHolidayShopperToken({
            ticketNumber: data.ticketNumber,
            timeSlot: data.timeSlot,
            children: (data.children || []).map((c: any) => ({
                id: c.id,
                age: resolveHolidayChildAge(c),
                ageGroup: resolveHolidayChildAgeGroup(c),
                gender: c.gender,
            })),
        });

        return NextResponse.json({
            registration: {
                ...data,
                eventYear: data.eventYear || HOLIDAY_EVENT_YEAR,
                shopperToken,
            },
        });
    } catch (error) {
        console.error('[holiday-staff-waitlist] Unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
