import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import {
    WALMART_SHOWER_GC_AMOUNT,
    WALMART_SHOWER_GC_BRAND,
    WALMART_SHOWER_GC_SEASON_LIMIT,
    getSerialLast4,
    getWalmartShowerGiftCardSeason,
    isWalmartShowerGiftCardSeason,
    normalizeWalmartGiftCardSerial,
    normalizeWalmartStaffName,
    validateWalmartGiftCardSerial,
    type ShowerWalmartGiftCard,
    type WalmartShowerGCStaff,
} from '@/lib/showers/walmartGiftCards';

const ALLOWED_ROLES = new Set(['admin', 'staff']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEASON_RE = /^\d{4}-\d{4}$/;

function getServiceClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    return createClient(url, key, { auth: { persistSession: false } });
}

function mapRow(row: {
    id: string;
    guest_id: string;
    shower_reservation_id: string | null;
    season: string;
    brand: string;
    amount: number;
    serial: string;
    handed_out_by: string;
    issued_at: string;
}): ShowerWalmartGiftCard {
    return {
        id: row.id,
        guestId: row.guest_id,
        showerReservationId: row.shower_reservation_id,
        season: row.season,
        brand: 'walmart',
        amount: row.amount,
        last4: getSerialLast4(row.serial),
        handedOutBy: row.handed_out_by as WalmartShowerGCStaff,
        issuedAt: row.issued_at,
    };
}

async function requireShowerStaff() {
    const session = await auth();
    if (!session?.user) {
        return {
            authorized: false as const,
            response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        };
    }
    if (!ALLOWED_ROLES.has(session.user.role)) {
        return {
            authorized: false as const,
            response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
        };
    }
    return { authorized: true as const, session };
}

export async function GET(request: NextRequest) {
    const authorization = await requireShowerStaff();
    if (!authorization.authorized) return authorization.response;

    const requestedSeason = request.nextUrl.searchParams.get('season');
    const season = requestedSeason && SEASON_RE.test(requestedSeason)
        ? requestedSeason
        : getWalmartShowerGiftCardSeason();

    if (!season) {
        return NextResponse.json(
            {
                season: null,
                limit: WALMART_SHOWER_GC_SEASON_LIMIT,
                issuedCount: 0,
                remainingCount: WALMART_SHOWER_GC_SEASON_LIMIT,
                records: [],
            },
            { headers: { 'Cache-Control': 'private, no-store' } },
        );
    }

    const { data, error } = await getServiceClient()
        .from('shower_walmart_gift_cards')
        .select('id, guest_id, shower_reservation_id, season, brand, amount, serial, handed_out_by, issued_at')
        .eq('season', season)
        .order('issued_at', { ascending: false });

    if (error) {
        return NextResponse.json({ error: 'Could not load Walmart gift cards.' }, { status: 500 });
    }

    const records = (data ?? []).map(mapRow);
    return NextResponse.json(
        {
            season,
            limit: WALMART_SHOWER_GC_SEASON_LIMIT,
            issuedCount: records.length,
            remainingCount: Math.max(0, WALMART_SHOWER_GC_SEASON_LIMIT - records.length),
            records,
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
    );
}

export async function POST(request: NextRequest) {
    const authorization = await requireShowerStaff();
    if (!authorization.authorized) return authorization.response;

    if (!isWalmartShowerGiftCardSeason()) {
        return NextResponse.json(
            { error: 'Walmart $25 shower gift cards are only available in December and January.' },
            { status: 403 },
        );
    }

    const season = getWalmartShowerGiftCardSeason();
    if (!season) {
        return NextResponse.json({ error: 'Gift card season is not active.' }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const guestId = typeof body.guestId === 'string' ? body.guestId.trim() : '';
    if (!UUID_RE.test(guestId)) {
        return NextResponse.json({ error: 'Valid guest ID is required.' }, { status: 400 });
    }

    const showerReservationId =
        typeof body.showerReservationId === 'string' && UUID_RE.test(body.showerReservationId.trim())
            ? body.showerReservationId.trim()
            : null;

    const serialError = validateWalmartGiftCardSerial(body.serial);
    if (serialError) {
        return NextResponse.json({ error: serialError }, { status: 400 });
    }
    const serial = normalizeWalmartGiftCardSerial(body.serial as string);

    const handedOutBy = normalizeWalmartStaffName(body.handedOutBy);
    if (!handedOutBy) {
        return NextResponse.json({ error: 'Select Araceli, Isabelle, or Priscilla.' }, { status: 400 });
    }

    const recordedBy = authorization.session.user.email || authorization.session.user.name || null;

    const { data, error } = await getServiceClient()
        .from('shower_walmart_gift_cards')
        .insert({
            guest_id: guestId,
            shower_reservation_id: showerReservationId,
            season,
            brand: WALMART_SHOWER_GC_BRAND,
            amount: WALMART_SHOWER_GC_AMOUNT,
            serial,
            handed_out_by: handedOutBy,
            recorded_by: recordedBy,
        })
        .select('id, guest_id, shower_reservation_id, season, brand, amount, serial, handed_out_by, issued_at')
        .single();

    if (error) {
        if (error.code === '23505') {
            const msg = String(error.message || '').toLowerCase();
            if (msg.includes('serial')) {
                return NextResponse.json(
                    { error: 'This Walmart gift card has already been assigned to another guest.' },
                    { status: 409 },
                );
            }
            return NextResponse.json(
                { error: 'This guest has already received a Walmart $25 gift card this season.' },
                { status: 409 },
            );
        }
        if (error.code === 'P0001') {
            return NextResponse.json(
                { error: `All ${WALMART_SHOWER_GC_SEASON_LIMIT} Walmart $25 gift cards for this season have already been handed out.` },
                { status: 409 },
            );
        }
        return NextResponse.json({ error: 'Could not save Walmart gift card.' }, { status: 500 });
    }

    return NextResponse.json({ record: mapRow(data) }, { status: 201 });
}
