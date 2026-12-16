import { HAIRCUT_PHOTO_WAIVER_TEXT, HAIRCUT_PHOTO_WAIVER_VERSION, buildHaircutPhotoFilename, normalizeHaircutSlotTime } from '@/lib/utils/haircutSlots';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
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

export interface HaircutMediaGalleryMetadataRow {
    id: string;
    haircut_visit_id: string;
    guest_id: string;
    guest_printed_name: string;
    signed_at: string;
    before_photo_filename: string | null;
    before_photo_captured_at: string | null;
    after_photo_filename: string | null;
    after_photo_captured_at: string | null;
    recorded_by: string | null;
    haircut_visits?:
        | {
              id?: string | null;
              service_date?: string | null;
              served_at?: string | null;
              slot_time?: string | null;
              stylist_name?: string | null;
              status?: string | null;
          }
        | Array<{
              id?: string | null;
              service_date?: string | null;
              served_at?: string | null;
              slot_time?: string | null;
              stylist_name?: string | null;
              status?: string | null;
          }>
        | null;
    guests?:
        | {
              id?: string | null;
              full_name?: string | null;
              preferred_name?: string | null;
              first_name?: string | null;
              last_name?: string | null;
          }
        | Array<{
              id?: string | null;
              full_name?: string | null;
              preferred_name?: string | null;
              first_name?: string | null;
              last_name?: string | null;
          }>
        | null;
}

export interface HaircutMediaDateSummary {
    date: string;
    waiverCount: number;
    photoCount: number;
}

export interface HaircutMediaGalleryItem {
    id: string;
    haircutVisitId: string;
    guestId: string;
    guestName: string;
    guestPrintedName: string;
    serviceDate: string;
    slotTime: string | null;
    stylistName: string | null;
    visitStatus: string | null;
    signedAt: string;
    beforePhotoDataUrl: string | null;
    beforePhotoFilename: string | null;
    beforePhotoCapturedAt: string | null;
    afterPhotoDataUrl: string | null;
    afterPhotoFilename: string | null;
    afterPhotoCapturedAt: string | null;
    recordedBy: string | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
    if (!value) return null;
    return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function buildHaircutMediaGalleryMetadata(row: HaircutMediaGalleryMetadataRow) {
    const visit = unwrapSingle(row.haircut_visits);
    const guest = unwrapSingle(row.guests);

    const serviceDate =
        visit?.service_date ||
        (visit?.served_at ? pacificDateStringFrom(visit.served_at) : null) ||
        pacificDateStringFrom(row.signed_at) ||
        todayPacificDateString();

    const fullName = guest?.full_name?.trim();
    const firstLast = `${guest?.first_name ?? ''} ${guest?.last_name ?? ''}`.trim();
    const guestName =
        guest?.preferred_name?.trim() ||
        fullName ||
        firstLast ||
        row.guest_printed_name?.trim() ||
        'Guest';

    const slotTime = normalizeHaircutSlotTime(visit?.slot_time) ?? null;

    return {
        id: row.id,
        haircutVisitId: row.haircut_visit_id,
        guestId: row.guest_id,
        guestName,
        guestPrintedName: row.guest_printed_name,
        serviceDate,
        slotTime,
        stylistName: visit?.stylist_name ?? null,
        visitStatus: visit?.status ?? null,
        signedAt: row.signed_at,
        beforePhotoFilename: row.before_photo_filename ?? null,
        beforePhotoCapturedAt: row.before_photo_captured_at ?? null,
        afterPhotoFilename: row.after_photo_filename ?? null,
        afterPhotoCapturedAt: row.after_photo_captured_at ?? null,
        recordedBy: row.recorded_by ?? null,
        hasBeforePhoto: Boolean(row.before_photo_captured_at || row.before_photo_filename),
        hasAfterPhoto: Boolean(row.after_photo_captured_at || row.after_photo_filename),
    };
}

export function attachHaircutMediaPhotos(
    meta: ReturnType<typeof buildHaircutMediaGalleryMetadata>,
    blobs?: { before_photo_data_url: string | null; after_photo_data_url: string | null } | null,
): HaircutMediaGalleryItem {
    const beforePhotoDataUrl = blobs?.before_photo_data_url ?? null;
    const afterPhotoDataUrl = blobs?.after_photo_data_url ?? null;
    const beforePhotoFilename =
        meta.beforePhotoFilename ||
        (beforePhotoDataUrl
            ? buildHaircutPhotoFilename(meta.guestPrintedName || meta.guestName, meta.serviceDate, 'before', beforePhotoDataUrl)
            : null);
    const afterPhotoFilename =
        meta.afterPhotoFilename ||
        (afterPhotoDataUrl
            ? buildHaircutPhotoFilename(meta.guestPrintedName || meta.guestName, meta.serviceDate, 'after', afterPhotoDataUrl)
            : null);

    return {
        id: meta.id,
        haircutVisitId: meta.haircutVisitId,
        guestId: meta.guestId,
        guestName: meta.guestName,
        guestPrintedName: meta.guestPrintedName,
        serviceDate: meta.serviceDate,
        slotTime: meta.slotTime,
        stylistName: meta.stylistName,
        visitStatus: meta.visitStatus,
        signedAt: meta.signedAt,
        beforePhotoDataUrl,
        beforePhotoFilename,
        beforePhotoCapturedAt: meta.beforePhotoCapturedAt,
        afterPhotoDataUrl,
        afterPhotoFilename,
        afterPhotoCapturedAt: meta.afterPhotoCapturedAt,
        recordedBy: meta.recordedBy,
    };
}
