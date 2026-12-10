import type { SupabaseClient } from '@supabase/supabase-js';
import {
    HOLIDAY_EVENT_YEAR,
    HOLIDAY_WAITLIST_TICKET_START,
    HOLIDAY_WAITLIST_TIME_SLOT,
} from '@/lib/holiday/constants';
import { resolveHolidayChildAge, resolveHolidayChildAgeGroup } from '@/lib/holiday/ageGroups';
import type { HolidayRegistration, HolidayRegistrationInput } from '@/types/holiday';

type SupabaseError = {
    code?: string;
    message?: string;
};

function isTicketConflict(error: SupabaseError | null): boolean {
    return error?.code === '23505' && /ticket|unique/i.test(error.message || '');
}

export function shouldUseWaitlistCompatibility(error: SupabaseError | null): boolean {
    const message = error?.message || '';
    return (
        error?.code === 'PGRST202' ||
        error?.code === '42883' ||
        /create_holiday_waitlist_family.*(does not exist|not found|schema cache)/i.test(message) ||
        /Could not find the function.*create_holiday_waitlist_family/i.test(message) ||
        isTicketConflict(error)
    );
}

export function shouldUseWaitlistEditCompatibility(
    error: SupabaseError | null,
    status: string | undefined
): boolean {
    return status === 'waitlisted' && (
        error?.code === 'PGRST202' ||
        error?.code === '42883' ||
        /ALREADY_CHECKED_IN/.test(error?.message || '')
    );
}

function childRows(
    registrationId: string,
    input: HolidayRegistrationInput
) {
    return input.children.map((child) => {
        const birthdate = child.birthdate?.trim() || null;
        const age = resolveHolidayChildAge({ age: child.age, birthdate });
        return {
            registration_id: registrationId,
            name: child.name.trim(),
            birthdate,
            age,
            school: child.school?.trim() || null,
            gender: child.gender?.trim() || null,
            age_group: resolveHolidayChildAgeGroup({ age, birthdate }),
        };
    });
}

export async function createWaitlistRegistrationCompatibility(
    supabase: SupabaseClient,
    input: HolidayRegistrationInput
): Promise<HolidayRegistration> {
    const { data: latest, error: latestError } = await supabase
        .from('holiday_registrations')
        .select('ticket_number')
        .order('ticket_number', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (latestError) throw latestError;

    let lastError: SupabaseError | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const ticketNumber = Math.max(
            HOLIDAY_WAITLIST_TICKET_START,
            (latest?.ticket_number ?? 0) + 1 + attempt
        );
        const { data: registration, error: registrationError } = await supabase
            .from('holiday_registrations')
            .insert({
                ticket_number: ticketNumber,
                event_year: HOLIDAY_EVENT_YEAR,
                parent_name: input.parentName.trim(),
                phone: input.phone.trim(),
                city: input.city.trim(),
                housing_status: input.housingStatus || 'house_apartment',
                income_range: input.incomeRange || '0_40k',
                time_slot: HOLIDAY_WAITLIST_TIME_SLOT,
                language: input.language || 'en',
                status: 'waitlisted',
                grocery_cards: 1,
                teen_cards: input.children.filter((child) => {
                    const age = resolveHolidayChildAge(child);
                    return age >= 14 && age <= 18;
                }).length,
            })
            .select()
            .single();

        if (registrationError) {
            lastError = registrationError;
            if (isTicketConflict(registrationError)) continue;
            throw registrationError;
        }

        const children = childRows(registration.id, input);
        const { data: insertedChildren, error: childrenError } = await supabase
            .from('holiday_children')
            .insert(children)
            .select();

        if (childrenError) {
            await supabase.from('holiday_registrations').delete().eq('id', registration.id);
            throw childrenError;
        }

        return mapWaitlistRegistration(registration, insertedChildren || []);
    }

    throw lastError || new Error('Failed to allocate a waitlist ticket');
}

export async function updateWaitlistRegistrationCompatibility(
    supabase: SupabaseClient,
    id: string,
    input: HolidayRegistrationInput
): Promise<HolidayRegistration | null> {
    const { data: existing, error: existingError } = await supabase
        .from('holiday_registrations')
        .select('*')
        .eq('id', id)
        .single();
    if (existingError) throw existingError;
    if (existing.status !== 'waitlisted') return null;

    const { data: oldChildren, error: oldChildrenError } = await supabase
        .from('holiday_children')
        .select('id')
        .eq('registration_id', id);
    if (oldChildrenError) throw oldChildrenError;

    const rows = childRows(id, input);
    const { data: newChildren, error: childrenError } = await supabase
        .from('holiday_children')
        .insert(rows)
        .select();
    if (childrenError) throw childrenError;

    const newChildIds = (newChildren || []).map((child) => child.id);
    const cleanupNewChildren = async () => {
        if (newChildIds.length > 0) {
            await supabase.from('holiday_children').delete().in('id', newChildIds);
        }
    };

    const { data: updated, error: updateError } = await supabase
        .from('holiday_registrations')
        .update({
            parent_name: input.parentName.trim(),
            phone: input.phone.trim(),
            city: input.city.trim(),
            housing_status: input.housingStatus || 'house_apartment',
            income_range: input.incomeRange || '0_40k',
            language: input.language || 'en',
            grocery_cards: 1,
            teen_cards: rows.filter((child) => child.age >= 14 && child.age <= 18).length,
            updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('status', 'waitlisted')
        .select()
        .maybeSingle();

    if (updateError || !updated) {
        await cleanupNewChildren();
        throw updateError || new Error('Waitlist registration is no longer editable');
    }

    const oldChildIds = (oldChildren || []).map((child) => child.id);
    if (oldChildIds.length > 0) {
        const { error: deleteError } = await supabase
            .from('holiday_children')
            .delete()
            .in('id', oldChildIds);
        if (deleteError) throw deleteError;
    }

    return mapWaitlistRegistration(updated, newChildren || []);
}

function mapWaitlistRegistration(row: any, children: any[]): HolidayRegistration {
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
        teenCards: row.teen_cards,
        notes: row.notes || undefined,
        checkedInAt: row.checked_in_at || undefined,
        checkedInBy: row.checked_in_by || undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        children: children.map((child) => ({
            id: child.id,
            registrationId: child.registration_id,
            name: child.name,
            birthdate: child.birthdate || undefined,
            age: child.age,
            school: child.school || undefined,
            gender: child.gender || undefined,
            ageGroup: child.age_group,
            createdAt: child.created_at,
        })),
    };
}
