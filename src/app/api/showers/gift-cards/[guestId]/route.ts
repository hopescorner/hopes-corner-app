import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import { getWalmartShowerGiftCardSeason } from '@/lib/showers/walmartGiftCards';

const ALLOWED_ROLES = new Set(['admin', 'staff']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEASON_RE = /^\d{4}-\d{4}$/;

function getServiceClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    return createClient(url, key, { auth: { persistSession: false } });
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ guestId: string }> },
) {
    const session = await auth();
    if (!session?.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!ALLOWED_ROLES.has(session.user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { guestId } = await context.params;
    if (!UUID_RE.test(guestId)) {
        return NextResponse.json({ error: 'Valid guest ID is required.' }, { status: 400 });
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
        .delete()
        .eq('guest_id', guestId)
        .eq('season', season)
        .select('id');

    if (error) {
        return NextResponse.json({ error: 'Could not remove Walmart gift card.' }, { status: 500 });
    }

    if (!data || data.length === 0) {
        return NextResponse.json({ error: 'Gift card record not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
}
