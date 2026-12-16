import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/auth/config', () => ({
    auth: () => mockAuth(),
}));

vi.mock('@supabase/supabase-js', () => ({
    createClient: vi.fn(() => ({
        from: mockFrom,
    })),
}));

const VALID_VISIT_ID = '11111111-1111-4111-8111-111111111111';
const VALID_GUEST_ID = '22222222-2222-4222-8222-222222222222';
const VALID_SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
const VALID_PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

describe('/api/haircuts/[id]/media', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SECRET_KEY = 'secret-key';
        mockAuth.mockResolvedValue({
            user: { id: 'staff-1', email: 'staff@example.com', name: 'Staff', role: 'staff' },
        });
    });

    it('returns 401 when unauthenticated', async () => {
        mockAuth.mockResolvedValueOnce(null);
        const { GET } = await import('../route');
        const res = await GET(new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`), {
            params: Promise.resolve({ id: VALID_VISIT_ID }),
        });
        expect(res.status).toBe(401);
    });

    it('returns 403 for bicycle role on GET and board role on PUT', async () => {
        mockAuth.mockResolvedValueOnce({ user: { id: 'b1', role: 'bicycle' } });
        const { GET, PUT } = await import('../route');
        const getRes = await GET(new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`), {
            params: Promise.resolve({ id: VALID_VISIT_ID }),
        });
        expect(getRes.status).toBe(403);

        mockAuth.mockResolvedValueOnce({ user: { id: 'board-1', role: 'board' } });
        const putRes = await PUT(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`, {
                method: 'PUT',
                body: JSON.stringify({ guestPrintedName: 'Ada', signatureDataUrl: VALID_SIG }),
            }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );
        expect(putRes.status).toBe(403);
    });

    it('rejects saving a photo before a waiver is signed', async () => {
        mockFrom.mockImplementation((table: string) => {
            if (table === 'haircut_visits') {
                return {
                    select: () => ({
                        eq: () => ({
                            maybeSingle: async () => ({
                                data: { id: VALID_VISIT_ID, guest_id: VALID_GUEST_ID, status: 'waiting' },
                                error: null,
                            }),
                        }),
                    }),
                };
            }
            return {
                select: () => ({
                    eq: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                    }),
                }),
            };
        });

        const { PUT } = await import('../route');
        const res = await PUT(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`, {
                method: 'PUT',
                body: JSON.stringify({ beforePhotoDataUrl: VALID_PHOTO }),
            }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );

        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error).toMatch(/signed photo waiver is required/i);
    });

    it('saves a signed waiver and before/after photos with organized filenames', async () => {
        let capturedUpsertPayload: Record<string, unknown> | null = null;
        const upserted = {
            id: 'waiver-1',
            haircut_visit_id: VALID_VISIT_ID,
            guest_id: VALID_GUEST_ID,
            guest_printed_name: 'Ada Lovelace',
            consent_version: 'v1',
            consent_text: 'Consent text',
            signature_data_url: VALID_SIG,
            signed_at: '2026-12-16T10:00:00Z',
            before_photo_data_url: VALID_PHOTO,
            before_photo_filename: 'ada-lovelace-2026-12-16-before.jpg',
            before_photo_captured_at: '2026-12-16T10:01:00Z',
            after_photo_data_url: null,
            after_photo_filename: null,
            after_photo_captured_at: null,
            recorded_by: 'staff@example.com',
            created_at: '2026-12-16T10:00:00Z',
            updated_at: '2026-12-16T10:01:00Z',
        };

        mockFrom.mockImplementation((table: string) => {
            if (table === 'haircut_visits') {
                return {
                    select: () => ({
                        eq: () => ({
                            maybeSingle: async () => ({
                                data: {
                                    id: VALID_VISIT_ID,
                                    guest_id: VALID_GUEST_ID,
                                    status: 'waiting',
                                    service_date: '2026-12-16',
                                },
                                error: null,
                            }),
                        }),
                    }),
                };
            }
            return {
                select: () => ({
                    eq: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                    }),
                }),
                upsert: (payload: Record<string, unknown>) => {
                    capturedUpsertPayload = payload;
                    return {
                        select: () => ({
                            single: async () => ({ data: upserted, error: null }),
                        }),
                    };
                },
            };
        });

        const { PUT } = await import('../route');
        const res = await PUT(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`, {
                method: 'PUT',
                body: JSON.stringify({
                    guestPrintedName: 'Ada Lovelace',
                    signatureDataUrl: VALID_SIG,
                    beforePhotoDataUrl: VALID_PHOTO,
                }),
            }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );

        expect(res.status).toBe(200);
        expect(capturedUpsertPayload).toMatchObject({
            before_photo_filename: 'ada-lovelace-2026-12-16-before.jpg',
            after_photo_filename: null,
        });
        const body = await res.json();
        expect(body.media.guestPrintedName).toBe('Ada Lovelace');
        expect(body.media.beforePhotoDataUrl).toBe(VALID_PHOTO);
        expect(body.media.beforePhotoFilename).toBe('ada-lovelace-2026-12-16-before.jpg');
    });

    it('rejects invalid image data URLs', async () => {
        mockFrom.mockImplementation((table: string) => {
            if (table === 'haircut_visits') {
                return {
                    select: () => ({
                        eq: () => ({
                            maybeSingle: async () => ({
                                data: { id: VALID_VISIT_ID, guest_id: VALID_GUEST_ID, status: 'waiting' },
                                error: null,
                            }),
                        }),
                    }),
                };
            }
            return {
                select: () => ({
                    eq: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                    }),
                }),
            };
        });

        const { PUT } = await import('../route');
        const res = await PUT(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media`, {
                method: 'PUT',
                body: JSON.stringify({
                    guestPrintedName: 'Ada',
                    signatureDataUrl: 'https://evil.example.com/sig.png',
                }),
            }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );

        expect(res.status).toBe(400);
    });

    it('supports deleting a single photo or revoking the full waiver', async () => {
        let capturedUpdatePayload: Record<string, unknown> | null = null;
        mockFrom.mockImplementation(() => ({
            delete: () => ({
                eq: async () => ({ error: null }),
            }),
            update: (payload: Record<string, unknown>) => {
                capturedUpdatePayload = payload;
                return {
                    eq: () => ({
                        select: () => ({
                            maybeSingle: async () => ({
                                data: {
                                    id: 'waiver-1',
                                    haircut_visit_id: VALID_VISIT_ID,
                                    guest_id: VALID_GUEST_ID,
                                    guest_printed_name: 'Ada',
                                    consent_version: 'v1',
                                    consent_text: 'Consent',
                                    signature_data_url: VALID_SIG,
                                    signed_at: '2026-12-16T10:00:00Z',
                                    before_photo_data_url: null,
                                    before_photo_filename: null,
                                    before_photo_captured_at: null,
                                    after_photo_data_url: VALID_PHOTO,
                                    after_photo_filename: 'ada-2026-12-16-after.jpg',
                                    after_photo_captured_at: '2026-12-16T10:05:00Z',
                                    recorded_by: 'staff@example.com',
                                    created_at: '2026-12-16T10:00:00Z',
                                    updated_at: '2026-12-16T10:06:00Z',
                                },
                                error: null,
                            }),
                        }),
                    }),
                };
            },
        }));

        const { DELETE } = await import('../route');
        const photoDel = await DELETE(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media?target=before`, { method: 'DELETE' }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );
        expect(photoDel.status).toBe(200);
        expect(capturedUpdatePayload).toEqual({
            before_photo_data_url: null,
            before_photo_filename: null,
            before_photo_captured_at: null,
        });
        const photoJson = await photoDel.json();
        expect(photoJson.media.beforePhotoDataUrl).toBeNull();
        expect(photoJson.media.beforePhotoFilename).toBeNull();
        expect(photoJson.media.afterPhotoDataUrl).toBe(VALID_PHOTO);
        expect(photoJson.media.afterPhotoFilename).toBe('ada-2026-12-16-after.jpg');

        const allDel = await DELETE(
            new NextRequest(`http://localhost/api/haircuts/${VALID_VISIT_ID}/media?target=all`, { method: 'DELETE' }),
            { params: Promise.resolve({ id: VALID_VISIT_ID }) },
        );
        expect(allDel.status).toBe(200);
        const allJson = await allDel.json();
        expect(allJson.media).toBeNull();
    });
});
