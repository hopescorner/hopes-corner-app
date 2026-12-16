import { HAIRCUT_PHOTO_WAIVER_TEXT, HAIRCUT_PHOTO_WAIVER_VERSION } from '@/lib/utils/haircutSlots';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_SIGNATURE_DATA_URL_LENGTH = 500_000;
export const MAX_PHOTO_DATA_URL_LENGTH = 2_500_000;

export const HAIRCUT_MEDIA_READ_ROLES = new Set(['admin', 'staff', 'checkin', 'board']);
export const HAIRCUT_MEDIA_WRITE_ROLES = new Set(['admin', 'staff', 'checkin']);

export interface HaircutMediaRow {
    id: string;
    haircut_visit_id: string;
    guest_id: string;
    guest_printed_name: string;
    consent_version: string;
    consent_text: string;
    signature_data_url: string;
    signed_at: string;
    before_photo_data_url: string | null;
    before_photo_filename: string | null;
    before_photo_captured_at: string | null;
    after_photo_data_url: string | null;
    after_photo_filename: string | null;
    after_photo_captured_at: string | null;
    recorded_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface HaircutMediaDto {
    id: string;
    haircutVisitId: string;
    guestId: string;
    guestPrintedName: string;
    consentVersion: string;
    consentText: string;
    signatureDataUrl: string;
    signedAt: string;
    beforePhotoDataUrl: string | null;
    beforePhotoFilename: string | null;
    beforePhotoCapturedAt: string | null;
    afterPhotoDataUrl: string | null;
    afterPhotoFilename: string | null;
    afterPhotoCapturedAt: string | null;
    recordedBy: string | null;
    createdAt: string;
    updatedAt: string;
}

export function mapHaircutMediaRow(row: HaircutMediaRow | null): HaircutMediaDto | null {
    if (!row) return null;
    return {
        id: row.id,
        haircutVisitId: row.haircut_visit_id,
        guestId: row.guest_id,
        guestPrintedName: row.guest_printed_name,
        consentVersion: row.consent_version,
        consentText: row.consent_text,
        signatureDataUrl: row.signature_data_url,
        signedAt: row.signed_at,
        beforePhotoDataUrl: row.before_photo_data_url ?? null,
        beforePhotoFilename: row.before_photo_filename ?? null,
        beforePhotoCapturedAt: row.before_photo_captured_at ?? null,
        afterPhotoDataUrl: row.after_photo_data_url ?? null,
        afterPhotoFilename: row.after_photo_filename ?? null,
        afterPhotoCapturedAt: row.after_photo_captured_at ?? null,
        recordedBy: row.recorded_by ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export function validateDataImageUrl(
    value: unknown,
    maxLength: number,
    label: string,
): { valid: true; value: string } | { valid: false; error: string } {
    if (typeof value !== 'string' || !DATA_IMAGE_PATTERN.test(value)) {
        return { valid: false, error: `${label} must be a PNG, JPEG, or WebP data URL.` };
    }
    if (value.length > maxLength) {
        return { valid: false, error: `${label} exceeds the maximum allowed size.` };
    }
    return { valid: true, value };
}

export function resolveWaiverDefaults(body: Record<string, unknown>) {
    const consentVersion =
        typeof body.consentVersion === 'string' && body.consentVersion.trim()
            ? body.consentVersion.trim().slice(0, 32)
            : HAIRCUT_PHOTO_WAIVER_VERSION;
    const consentText =
        typeof body.consentText === 'string' && body.consentText.trim()
            ? body.consentText.trim().slice(0, 4000)
            : HAIRCUT_PHOTO_WAIVER_TEXT;
    return { consentVersion, consentText };
}
