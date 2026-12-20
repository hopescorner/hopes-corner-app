import { NextRequest, NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { HolidayLanguage } from '@/types/holiday';
import { HOLIDAY_EVENT_YEAR, HOLIDAY_WAITLIST_TIME_SLOT } from '@/lib/holiday/constants';
import { normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import { HOLIDAY_TRANSLATIONS } from '@/lib/holiday/translations';
import { getHolidayClientIp, hashHolidayClientIp } from '@/lib/holiday/rateLimit';
import { generateHolidayTicketToken, generateTicketQRCodeDataUrl } from '@/lib/holiday/ticketToken';

export const dynamic = 'force-dynamic';

function resolveLanguage(value: unknown): HolidayLanguage {
    return value === 'es' || value === 'zh' || value === 'en' ? value : 'en';
}

/**
 * Public ticket lookup. Requires the phone number and parent name used at
 * registration and returns ticket metadata only — never child records.
 */
export async function POST(req: NextRequest) {
    let language: HolidayLanguage = 'en';

    try {
        const body = await req.json();
        language = resolveLanguage(body.language);
        const t = HOLIDAY_TRANSLATIONS[language];

        const phoneDigits = normalizeHolidayPhoneDigits(typeof body.phone === 'string' ? body.phone : '');
        const parentName = typeof body.parentName === 'string' ? body.parentName.trim() : '';

        if (phoneDigits.length !== 10 || !parentName) {
            return NextResponse.json({ error: t.findTicketMissingFields }, { status: 400 });
        }

        const supabase = getHolidayServiceClient();
        const { data: allowed, error: rateLimitError } = await supabase.rpc(
            'consume_holiday_registration_attempt',
            { p_client_hash: hashHolidayClientIp(getHolidayClientIp(req.headers), 'ticket-lookup') }
        );

        if (rateLimitError) {
            console.error('[holiday-lookup] Rate limiter error:', rateLimitError);
            return NextResponse.json({ error: t.errors.temporarilyUnavailable }, { status: 503 });
        }
        if (allowed !== true) {
            return NextResponse.json({ error: t.errors.rateLimited }, { status: 429 });
        }

        const { data: registrations, error } = await supabase
            .from('holiday_registrations')
            .select('id, event_year, ticket_number, parent_name, phone, city, time_slot, language, status, review_status')
            .eq('event_year', HOLIDAY_EVENT_YEAR)
            .order('ticket_number', { ascending: false });

        if (error) {
            console.error('[holiday-lookup] Error fetching registrations:', error);
            return NextResponse.json({ error: t.findTicketError }, { status: 500 });
        }

        const matches = (registrations || []).filter(
            (row) =>
                (row.status === 'registered' || row.status === 'checked_in' || row.status === 'waitlisted') &&
                normalizeHolidayPhoneDigits(row.phone) === phoneDigits &&
                String(row.parent_name || '').trim().toLowerCase() === parentName.toLowerCase()
        );
        const match = matches.find((row) => row.status !== 'waitlisted' && row.time_slot !== HOLIDAY_WAITLIST_TIME_SLOT);

        if (!match) {
            const waitlistEntry = matches[0];
            if (waitlistEntry) {
                if (waitlistEntry.review_status === 'needs_review') {
                    return NextResponse.json({ error: t.errors.seeStaffToComplete }, { status: 422 });
                }
                const checkedIn = waitlistEntry.status === 'checked_in';
                return NextResponse.json({
                    waitlistStatus: checkedIn ? 'checked_in' : 'waitlisted',
                    message: checkedIn ? t.findTicketWaitlistCheckedIn : t.findTicketWaitlisted,
                });
            }
            return NextResponse.json({ error: t.findTicketNotFound }, { status: 404 });
        }

        if (match.review_status === 'needs_review') {
            return NextResponse.json({ error: t.errors.seeStaffToComplete }, { status: 422 });
        }

        const { data: children, error: childError } = await supabase
            .from('holiday_children')
            .select('id')
            .eq('registration_id', match.id);

        if (childError || !children?.length) {
            return NextResponse.json({ error: t.errors.temporarilyUnavailable }, { status: 503 });
        }
        const childrenCount = children.length;
        const ticketToken = generateHolidayTicketToken({
            id: match.id,
            ticketNumber: match.ticket_number,
            eventYear: match.event_year || HOLIDAY_EVENT_YEAR,
            parentName: match.parent_name,
            timeSlot: match.time_slot,
            childrenCount,
        });
        const qrCodeDataUrl = await generateTicketQRCodeDataUrl(ticketToken);

        return NextResponse.json({
            registration: {
                ticketNumber: match.ticket_number,
                timeSlot: match.time_slot,
                parentName: match.parent_name,
                phone: match.phone,
                city: match.city,
                childrenCount,
                language: resolveLanguage(match.language),
                qrCodeDataUrl,
            },
        });
    } catch (error) {
        console.error('[holiday-lookup] Unexpected error:', error);
        return NextResponse.json(
            { error: HOLIDAY_TRANSLATIONS[language].errors.submissionFailed },
            { status: 500 }
        );
    }
}
