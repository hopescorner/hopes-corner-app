import type { SupabaseClient } from '@supabase/supabase-js';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import {
    buildDuplicatePhoneFlag,
    evaluateHolidayRegistrationFraud,
    findSameYearPhoneMatch,
    type HistoricalHolidayRegistration,
} from '@/lib/holiday/fraudDetection';
import type { HolidayFraudFlag, HolidayReviewStatus } from '@/types/holiday';

export interface HolidayFraudChildInput {
    name: string;
    birthdate?: string;
    age: number;
    school?: string;
}

export interface StaffHolidayFraudEvaluation {
    flags: HolidayFraudFlag[];
    reviewStatus: HolidayReviewStatus;
    phoneMatch: HistoricalHolidayRegistration | null;
}

export async function loadHolidayFraudHistory(
    supabase: SupabaseClient
): Promise<HistoricalHolidayRegistration[]> {
    const { data, error } = await supabase
        .from('holiday_registrations')
        .select('id, event_year, ticket_number, parent_name, phone, status, review_status, holiday_children(name, birthdate, age, school)')
        .neq('status', 'cancelled');

    if (error) {
        throw new Error(error.message || 'Failed to load holiday registration history');
    }
    if (!Array.isArray(data)) return [];

    return data.map((row: Record<string, any>) => ({
        id: row.id,
        eventYear: row.event_year,
        ticketNumber: row.ticket_number,
        parentName: row.parent_name || '',
        phone: row.phone || '',
        status: row.status || 'registered',
        reviewStatus: row.review_status ?? null,
        children: Array.isArray(row.holiday_children) ? row.holiday_children : [],
    }));
}

export function evaluateStaffHolidayRegistrationFraud(params: {
    parentName: string;
    phone: string;
    children: HolidayFraudChildInput[];
    existingRegistrations: ReadonlyArray<HistoricalHolidayRegistration>;
}): StaffHolidayFraudEvaluation {
    const phoneMatch = findSameYearPhoneMatch(
        params.phone,
        params.existingRegistrations,
        HOLIDAY_EVENT_YEAR
    );
    const fraudResult = evaluateHolidayRegistrationFraud({
        currentYear: HOLIDAY_EVENT_YEAR,
        parentName: params.parentName,
        phone: params.phone,
        children: params.children,
        existingRegistrations: params.existingRegistrations,
    });
    const flags = [...fraudResult.flags];
    if (phoneMatch) {
        flags.push(buildDuplicatePhoneFlag(phoneMatch));
    }
    return {
        flags,
        reviewStatus: flags.length > 0 ? 'needs_review' : 'none',
        phoneMatch,
    };
}
