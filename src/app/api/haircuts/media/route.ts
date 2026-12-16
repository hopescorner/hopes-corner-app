import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import {
    DATE_PATTERN,
    HAIRCUT_MEDIA_READ_ROLES,
    attachHaircutMediaPhotos,
    buildHaircutMediaGalleryMetadata,
    type HaircutMediaDateSummary,
    type HaircutMediaGalleryMetadataRow,
} from '@/lib/haircuts/mediaApi';

export const dynamic = 'force-dynamic';

function createServiceClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
        throw new Error('Supabase server credentials are not configured');
    }
    return createClient(url, key, { auth: { persistSession: false } });
}

interface PhotoBlobRow {
    id: string;
    before_photo_data_url: string | null;
    after_photo_data_url: string | null;
}

export async function GET(request: NextRequest) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!HAIRCUT_MEDIA_READ_ROLES.has(session.user.role)) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const rawDate = searchParams.get('date')?.trim() || '';
        const dateFilter = rawDate && rawDate !== 'all' ? rawDate : null;
        if (dateFilter && !DATE_PATTERN.test(dateFilter)) {
            return NextResponse.json({ error: 'Invalid date filter' }, { status: 400 });
        }

        const queryFilter = searchParams.get('q')?.trim().toLowerCase() || '';
        const parsedLimit = Number.parseInt(searchParams.get('limit') || '8', 10);
        const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 12) : 8;
        const parsedOffset = Number.parseInt(searchParams.get('offset') || '0', 10);
        const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;

        const supabase = createServiceClient();
        const { data: metadataRows, error: metadataError } = await supabase
            .from('haircut_photo_waivers')
            .select(
                'id, haircut_visit_id, guest_id, guest_printed_name, signed_at, before_photo_filename, before_photo_captured_at, after_photo_filename, after_photo_captured_at, recorded_by, haircut_visits(id, service_date, served_at, slot_time, stylist_name, status), guests(id, full_name, preferred_name, first_name, last_name)',
            )
            .order('signed_at', { ascending: false });

        if (metadataError) {
            console.error('[haircut-media-gallery] Metadata query error:', metadataError);
            return NextResponse.json({ error: 'Failed to load haircut photo archive' }, { status: 500 });
        }

        const normalizedRows = ((metadataRows as HaircutMediaGalleryMetadataRow[] | null) ?? []).map(
            buildHaircutMediaGalleryMetadata,
        );

        const dateMap = new Map<string, HaircutMediaDateSummary>();
        for (const row of normalizedRows) {
            const existing = dateMap.get(row.serviceDate) ?? {
                date: row.serviceDate,
                waiverCount: 0,
                photoCount: 0,
            };
            existing.waiverCount += 1;
            existing.photoCount += Number(row.hasBeforePhoto) + Number(row.hasAfterPhoto);
            dateMap.set(row.serviceDate, existing);
        }

        const dates = Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date));

        const filtered = normalizedRows.filter((row) => {
            if (dateFilter && row.serviceDate !== dateFilter) return false;
            if (!queryFilter) return true;
            const haystack = [
                row.guestName,
                row.guestPrintedName,
                row.serviceDate,
                row.beforePhotoFilename,
                row.afterPhotoFilename,
                row.stylistName,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(queryFilter);
        });

        const total = filtered.length;
        const pageRows = filtered.slice(offset, offset + limit);
        const hasMore = offset + pageRows.length < total;

        const blobMap = new Map<string, PhotoBlobRow>();
        if (pageRows.length > 0) {
            const { data: blobRows, error: blobError } = await supabase
                .from('haircut_photo_waivers')
                .select('id, before_photo_data_url, after_photo_data_url')
                .in(
                    'id',
                    pageRows.map((row) => row.id),
                );

            if (blobError) {
                console.error('[haircut-media-gallery] Photo query error:', blobError);
                return NextResponse.json({ error: 'Failed to load haircut photos' }, { status: 500 });
            }

            for (const blob of (blobRows as PhotoBlobRow[] | null) ?? []) {
                blobMap.set(blob.id, blob);
            }
        }

        const items = pageRows.map((meta) => attachHaircutMediaPhotos(meta, blobMap.get(meta.id) ?? null));

        return NextResponse.json({
            items,
            total,
            hasMore,
            dates,
        });
    } catch (error) {
        console.error('[haircut-media-gallery] GET unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
