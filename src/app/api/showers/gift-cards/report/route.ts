import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import {
    WALMART_SHOWER_GC_SEASON_LIMIT,
    WALMART_SHOWER_GC_STAFF,
    buildWalmartGiftCardReportCsv,
    getWalmartShowerGiftCardSeason,
    type WalmartGiftCardReport,
    type WalmartGiftCardReportRow,
    type WalmartShowerGCStaff,
} from '@/lib/showers/walmartGiftCards';

const ALLOWED_ROLES = new Set(['admin', 'staff']);
const SEASON_RE = /^\d{4}-\d{4}$/;

function getServiceClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    return createClient(url, key, { auth: { persistSession: false } });
}

interface ReportJoinRow {
    id: string;
    guest_id: string;
    season: string;
    amount: number;
    serial: string;
    handed_out_by: string;
    recorded_by: string | null;
    issued_at: string;
    guests?: {
        full_name?: string | null;
        preferred_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
        external_id?: string | null;
    } | Array<{
        full_name?: string | null;
        preferred_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
        external_id?: string | null;
    }> | null;
}

function resolveGuestInfo(guests: ReportJoinRow['guests']): { name: string; externalId: string } {
    const guest = Array.isArray(guests) ? guests[0] : guests;
    if (!guest) return { name: 'Unknown Guest', externalId: '' };
    const preferred = guest.preferred_name?.trim();
    const full = guest.full_name?.trim() || [guest.first_name, guest.last_name].filter(Boolean).join(' ').trim();
    const name = preferred && full && preferred.toLowerCase() !== full.toLowerCase()
        ? `${preferred} (${full})`
        : preferred || full || 'Unknown Guest';
    return { name, externalId: guest.external_id?.trim() || '' };
}

export async function GET(request: NextRequest) {
    const session = await auth();
    if (!session?.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!ALLOWED_ROLES.has(session.user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const requestedSeason = request.nextUrl.searchParams.get('season');
    const season = requestedSeason && SEASON_RE.test(requestedSeason)
        ? requestedSeason
        : getWalmartShowerGiftCardSeason();

    if (!season) {
        return NextResponse.json({ error: 'Season is required.' }, { status: 400 });
    }

    const { data, error } = await getServiceClient()
        .from('shower_walmart_gift_cards')
        .select('id, guest_id, season, amount, serial, handed_out_by, recorded_by, issued_at, guests(full_name, preferred_name, first_name, last_name, external_id)')
        .eq('season', season)
        .order('issued_at', { ascending: true });

    if (error) {
        return NextResponse.json({ error: 'Could not load Walmart gift card report.' }, { status: 500 });
    }

    const byStaff = WALMART_SHOWER_GC_STAFF.reduce(
        (acc, staff) => {
            acc[staff] = { count: 0, amount: 0 };
            return acc;
        },
        {} as Record<WalmartShowerGCStaff, { count: number; amount: number }>,
    );

    const rows: WalmartGiftCardReportRow[] = ((data ?? []) as ReportJoinRow[]).map((row, idx) => {
        const guest = resolveGuestInfo(row.guests);
        const staff = (WALMART_SHOWER_GC_STAFF.find((name) => name === row.handed_out_by) ?? 'Isabelle') as WalmartShowerGCStaff;
        const amount = Number(row.amount) || 25;
        byStaff[staff].count += 1;
        byStaff[staff].amount += amount;
        return {
            index: idx + 1,
            id: row.id,
            guestId: row.guest_id,
            guestExternalId: guest.externalId,
            guestName: guest.name,
            serial: row.serial,
            amount,
            handedOutBy: staff,
            recordedBy: row.recorded_by ?? '',
            issuedAt: row.issued_at,
        };
    });

    const issuedCount = rows.length;
    const totalAmount = rows.reduce((sum, row) => sum + row.amount, 0);
    const report: WalmartGiftCardReport = {
        season,
        limit: WALMART_SHOWER_GC_SEASON_LIMIT,
        issuedCount,
        remainingCount: Math.max(0, WALMART_SHOWER_GC_SEASON_LIMIT - issuedCount),
        totalAmount,
        byStaff,
        rows,
    };

    if (request.nextUrl.searchParams.get('format') === 'csv') {
        const csv = buildWalmartGiftCardReportCsv(report);
        return new NextResponse(csv, {
            status: 200,
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="walmart-shower-gift-cards-${season}.csv"`,
                'Cache-Control': 'private, no-store',
            },
        });
    }

    return NextResponse.json(report, { headers: { 'Cache-Control': 'private, no-store' } });
}
