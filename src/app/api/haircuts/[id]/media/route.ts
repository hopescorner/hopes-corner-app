import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import {
    HAIRCUT_MEDIA_READ_ROLES,
    HAIRCUT_MEDIA_WRITE_ROLES,
    MAX_PHOTO_DATA_URL_LENGTH,
    MAX_SIGNATURE_DATA_URL_LENGTH,
    UUID_PATTERN,
    mapHaircutMediaRow,
    resolveWaiverDefaults,
    validateDataImageUrl,
    type HaircutMediaRow,
} from '@/lib/haircuts/mediaApi';
import { buildHaircutPhotoFilename } from '@/lib/utils/haircutSlots';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';

export const dynamic = 'force-dynamic';

function createServiceClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
        throw new Error('Supabase server credentials are not configured');
    }
    return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(
    _request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const [{ id }, session] = await Promise.all([context.params, auth()]);
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!HAIRCUT_MEDIA_READ_ROLES.has(session.user.role)) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        if (!UUID_PATTERN.test(id)) {
            return NextResponse.json({ error: 'Invalid haircut visit ID' }, { status: 400 });
        }

        const supabase = createServiceClient();
        const { data, error } = await supabase
            .from('haircut_photo_waivers')
            .select('*')
            .eq('haircut_visit_id', id)
            .maybeSingle();

        if (error) {
            console.error('[haircut-media] GET error:', error);
            return NextResponse.json({ error: 'Failed to load haircut photo waiver' }, { status: 500 });
        }

        return NextResponse.json({ media: mapHaircutMediaRow((data as HaircutMediaRow | null) ?? null) });
    } catch (error) {
        console.error('[haircut-media] GET unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function PUT(
    request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const [{ id }, session] = await Promise.all([context.params, auth()]);
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!HAIRCUT_MEDIA_WRITE_ROLES.has(session.user.role)) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        if (!UUID_PATTERN.test(id)) {
            return NextResponse.json({ error: 'Invalid haircut visit ID' }, { status: 400 });
        }

        let body: Record<string, unknown>;
        try {
            body = (await request.json()) as Record<string, unknown>;
        } catch {
            return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
        }

        const supabase = createServiceClient();
        const { data: visit, error: visitError } = await supabase
            .from('haircut_visits')
            .select('id, guest_id, status, service_date, served_at')
            .eq('id', id)
            .maybeSingle();

        if (visitError) {
            console.error('[haircut-media] Visit lookup error:', visitError);
            return NextResponse.json({ error: 'Failed to verify haircut visit' }, { status: 500 });
        }
        if (!visit) {
            return NextResponse.json({ error: 'Haircut visit not found' }, { status: 404 });
        }

        const visitRow = visit as {
            id: string;
            guest_id: string;
            status: string | null;
            service_date?: string | null;
            served_at?: string | null;
        };
        const visitDate =
            visitRow.service_date ||
            (visitRow.served_at ? pacificDateStringFrom(visitRow.served_at) : todayPacificDateString());

        const { data: existingRow, error: existingError } = await supabase
            .from('haircut_photo_waivers')
            .select('*')
            .eq('haircut_visit_id', id)
            .maybeSingle();

        if (existingError) {
            console.error('[haircut-media] Existing waiver lookup error:', existingError);
            return NextResponse.json({ error: 'Failed to check existing waiver' }, { status: 500 });
        }

        const existing = existingRow as HaircutMediaRow | null;
        const hasSignatureInput = body.signatureDataUrl !== undefined || body.guestPrintedName !== undefined;

        if (!existing && !hasSignatureInput) {
            return NextResponse.json(
                { error: 'A signed photo waiver is required before saving photos.' },
                { status: 400 },
            );
        }

        let guestPrintedName = existing?.guest_printed_name ?? '';
        let signatureDataUrl = existing?.signature_data_url ?? '';
        let signedAt = existing?.signed_at ?? new Date().toISOString();
        const defaults = resolveWaiverDefaults(body);
        let consentVersion = existing?.consent_version ?? defaults.consentVersion;
        let consentText = existing?.consent_text ?? defaults.consentText;

        if (hasSignatureInput) {
            const printed = typeof body.guestPrintedName === 'string' ? body.guestPrintedName.trim() : '';
            if (!printed) {
                return NextResponse.json({ error: 'Guest printed name is required to sign the waiver.' }, { status: 400 });
            }
            const sigCheck = validateDataImageUrl(
                body.signatureDataUrl,
                MAX_SIGNATURE_DATA_URL_LENGTH,
                'Signature',
            );
            if (!sigCheck.valid) {
                return NextResponse.json({ error: sigCheck.error }, { status: 400 });
            }
            guestPrintedName = printed.slice(0, 160);
            signatureDataUrl = sigCheck.value;
            signedAt = new Date().toISOString();
            consentVersion = defaults.consentVersion;
            consentText = defaults.consentText;
        }

        const nowIso = new Date().toISOString();
        let beforePhotoDataUrl = existing?.before_photo_data_url ?? null;
        let beforePhotoFilename = existing?.before_photo_filename ?? null;
        let beforePhotoCapturedAt = existing?.before_photo_captured_at ?? null;
        let afterPhotoDataUrl = existing?.after_photo_data_url ?? null;
        let afterPhotoFilename = existing?.after_photo_filename ?? null;
        let afterPhotoCapturedAt = existing?.after_photo_captured_at ?? null;

        if (body.beforePhotoDataUrl !== undefined) {
            if (body.beforePhotoDataUrl === null) {
                beforePhotoDataUrl = null;
                beforePhotoFilename = null;
                beforePhotoCapturedAt = null;
            } else {
                const check = validateDataImageUrl(
                    body.beforePhotoDataUrl,
                    MAX_PHOTO_DATA_URL_LENGTH,
                    'Before photo',
                );
                if (!check.valid) {
                    return NextResponse.json({ error: check.error }, { status: 400 });
                }
                beforePhotoDataUrl = check.value;
                beforePhotoFilename = buildHaircutPhotoFilename(guestPrintedName, visitDate, 'before', check.value);
                beforePhotoCapturedAt = nowIso;
            }
        } else if (hasSignatureInput && beforePhotoDataUrl) {
            beforePhotoFilename = buildHaircutPhotoFilename(guestPrintedName, visitDate, 'before', beforePhotoDataUrl);
        }

        if (body.afterPhotoDataUrl !== undefined) {
            if (body.afterPhotoDataUrl === null) {
                afterPhotoDataUrl = null;
                afterPhotoFilename = null;
                afterPhotoCapturedAt = null;
            } else {
                const check = validateDataImageUrl(
                    body.afterPhotoDataUrl,
                    MAX_PHOTO_DATA_URL_LENGTH,
                    'After photo',
                );
                if (!check.valid) {
                    return NextResponse.json({ error: check.error }, { status: 400 });
                }
                afterPhotoDataUrl = check.value;
                afterPhotoFilename = buildHaircutPhotoFilename(guestPrintedName, visitDate, 'after', check.value);
                afterPhotoCapturedAt = nowIso;
            }
        } else if (hasSignatureInput && afterPhotoDataUrl) {
            afterPhotoFilename = buildHaircutPhotoFilename(guestPrintedName, visitDate, 'after', afterPhotoDataUrl);
        }

        const payload = {
            haircut_visit_id: id,
            guest_id: visitRow.guest_id,
            guest_printed_name: guestPrintedName,
            consent_version: consentVersion,
            consent_text: consentText,
            signature_data_url: signatureDataUrl,
            signed_at: signedAt,
            before_photo_data_url: beforePhotoDataUrl,
            before_photo_filename: beforePhotoFilename,
            before_photo_captured_at: beforePhotoCapturedAt,
            after_photo_data_url: afterPhotoDataUrl,
            after_photo_filename: afterPhotoFilename,
            after_photo_captured_at: afterPhotoCapturedAt,
            recorded_by: session.user.email || session.user.name || session.user.id,
        };

        const { data: saved, error: saveError } = await supabase
            .from('haircut_photo_waivers')
            .upsert(payload, { onConflict: 'haircut_visit_id' })
            .select('*')
            .single();

        if (saveError) {
            console.error('[haircut-media] PUT upsert error:', saveError);
            return NextResponse.json({ error: 'Failed to save haircut waiver and photos' }, { status: 500 });
        }

        return NextResponse.json({ media: mapHaircutMediaRow(saved as HaircutMediaRow) });
    } catch (error) {
        console.error('[haircut-media] PUT unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const [{ id }, session] = await Promise.all([context.params, auth()]);
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!HAIRCUT_MEDIA_WRITE_ROLES.has(session.user.role)) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        if (!UUID_PATTERN.test(id)) {
            return NextResponse.json({ error: 'Invalid haircut visit ID' }, { status: 400 });
        }

        const target = new URL(request.url).searchParams.get('target') || 'all';
        if (!['before', 'after', 'all'].includes(target)) {
            return NextResponse.json({ error: 'Invalid delete target' }, { status: 400 });
        }

        const supabase = createServiceClient();

        if (target === 'all') {
            const { error } = await supabase
                .from('haircut_photo_waivers')
                .delete()
                .eq('haircut_visit_id', id);

            if (error) {
                console.error('[haircut-media] DELETE all error:', error);
                return NextResponse.json({ error: 'Failed to remove haircut waiver and photos' }, { status: 500 });
            }

            return NextResponse.json({ ok: true, media: null });
        }

        const updatePayload =
            target === 'before'
                ? { before_photo_data_url: null, before_photo_filename: null, before_photo_captured_at: null }
                : { after_photo_data_url: null, after_photo_filename: null, after_photo_captured_at: null };

        const { data, error } = await supabase
            .from('haircut_photo_waivers')
            .update(updatePayload)
            .eq('haircut_visit_id', id)
            .select('*')
            .maybeSingle();

        if (error) {
            console.error('[haircut-media] DELETE photo error:', error);
            return NextResponse.json({ error: 'Failed to remove haircut photo' }, { status: 500 });
        }

        return NextResponse.json({ ok: true, media: mapHaircutMediaRow((data as HaircutMediaRow | null) ?? null) });
    } catch (error) {
        console.error('[haircut-media] DELETE unexpected error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
