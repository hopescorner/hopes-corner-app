import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { requireHolidayStaff } from '@/lib/holiday/staffAuth';
import { isValidHolidayCardCount, isValidHolidayNotes } from '@/lib/holiday/validation';
import { cardNumberError } from '@/lib/holiday/distribution';
import { fillMissingHolidayCardBrands } from '@/lib/holiday/giftCardBrands';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
    return saveCheckIn(req, false);
}

export function PATCH(req: NextRequest) {
    return saveCheckIn(req, true);
}

async function saveCheckIn(req: NextRequest, editing: boolean) {
    try {
        const authorization = await requireHolidayStaff();
        if (!authorization.authorized) return authorization.response;
        const { session } = authorization;

        const body = await req.json();
        const { id, groceryCards, teenCards, notes, expectedUpdatedAt, cardsCompleted, cardNumbers } = body;

        if (!id) {
            return NextResponse.json({ error: 'Registration ID is required' }, { status: 400 });
        }
        if (cardsCompleted !== undefined && typeof cardsCompleted !== 'boolean') {
            return NextResponse.json({ error: 'Invalid completion status' }, { status: 400 });
        }
        if (expectedUpdatedAt !== undefined && (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt)))) {
            return NextResponse.json({ error: 'Invalid registration timestamp' }, { status: 400 });
        }
        if (
            editing &&
            typeof cardsCompleted === 'boolean' &&
            groceryCards === undefined &&
            teenCards === undefined &&
            notes === undefined &&
            cardNumbers === undefined
        ) {
            if (!expectedUpdatedAt) {
                return NextResponse.json({ error: 'Reopen the check-in to edit cards and notes.' }, { status: 400 });
            }
            const { data, error } = await getHolidayServiceClient().rpc('set_holiday_cards_completed', {
                p_id: id,
                p_year: HOLIDAY_EVENT_YEAR,
                p_expected: expectedUpdatedAt,
                p_completed: cardsCompleted,
            });
            if (error) {
                console.error('[holiday-staff-checkin] Completion toggle failed', error.code);
                return NextResponse.json({ error: 'Failed to update completion status' }, { status: 500 });
            }
            if (!data) {
                return NextResponse.json({ error: 'This registration changed. Reopen the ticket to review it.' }, { status: 409 });
            }
            return NextResponse.json({ success: true, registration: data });
        }
        if (editing && (!expectedUpdatedAt || groceryCards === undefined || teenCards === undefined || notes === undefined)) {
            return NextResponse.json({ error: 'Reopen the check-in to edit cards and notes.' }, { status: 400 });
        }
        if (groceryCards !== undefined && !isValidHolidayCardCount(groceryCards)) {
            return NextResponse.json({ error: 'Grocery card count must be a whole number from 0 to 100' }, { status: 400 });
        }
        if (teenCards !== undefined && !isValidHolidayCardCount(teenCards)) {
            return NextResponse.json({ error: 'Teen card count must be a whole number from 0 to 100' }, { status: 400 });
        }
        if (!isValidHolidayNotes(notes)) {
            return NextResponse.json({ error: 'Notes are too long' }, { status: 400 });
        }

        if (cardNumbers !== undefined) {
            const error = cardNumberError(cardNumbers, groceryCards ?? 0, teenCards ?? 0);
            if (error) return NextResponse.json({ error }, { status: 400 });
        }

        const resolvedCardNumbers = cardNumbers !== undefined
            ? fillMissingHolidayCardBrands(cardNumbers)
            : undefined;

        const { data, error } = await getHolidayServiceClient().rpc('save_holiday_check_in', {
            p_id: id,
            p_year: HOLIDAY_EVENT_YEAR,
            p_editing: editing,
            p_expected: expectedUpdatedAt ?? null,
            p_staff: session.user.name || session.user.email || 'Staff',
            p_notes: notes ?? null,
            p_grocery: groceryCards ?? null,
            p_teen: teenCards ?? null,
            p_grocery_numbers: resolvedCardNumbers?.grocery ?? null,
            p_teen_numbers: resolvedCardNumbers?.teen ?? null,
            p_grocery_brands: resolvedCardNumbers?.brands?.grocery ?? null,
            p_teen_brands: resolvedCardNumbers?.brands?.teen ?? null,
            p_grocery_custom: resolvedCardNumbers?.custom?.grocery ?? null,
            p_teen_custom: resolvedCardNumbers?.custom?.teen ?? null,
            p_cards_completed: cardsCompleted ?? null,
        });

        if (error?.code === '23505') {
            return NextResponse.json({ error: 'A card is already assigned to another family. Check the numbers.', duplicateCard: true }, { status: 409 });
        }
        if (error?.code === '40001') {
            return NextResponse.json({ error: 'Reopen this ticket to review its cards.' }, { status: 409 });
        }
        if (error?.message?.includes('REGISTRATION_NEEDS_REVIEW')) {
            return NextResponse.json(
                { error: 'Approve or cancel this registration before checking in.' },
                { status: 409 }
            );
        }
        if (error) {
            // Database error details can contain the full serial.
            console.error('[holiday-staff-checkin] Save failed', error.code);
            return NextResponse.json({ error: 'Failed to complete check-in' }, { status: 500 });
        }
        if (!data) {
            return NextResponse.json({ error: 'This registration changed. Reopen the ticket to review it.' }, { status: 409 });
        }

        return NextResponse.json({ success: true, registration: data });
    } catch {
        console.error('[holiday-staff-checkin] Unexpected error');
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
