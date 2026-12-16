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

const PHOTO_BEFORE = 'data:image/jpeg;base64,/9j/BEFORE==';
const PHOTO_AFTER = 'data:image/jpeg;base64,/9j/AFTER==';

const sampleMetadataRows = [
    {
        id: 'w-1',
        haircut_visit_id: 'hc-1',
        guest_id: 'g-1',
        guest_printed_name: 'Jane Doe',
        signed_at: '2026-12-16T16:30:00Z',
        before_photo_filename: 'jane-doe-2026-12-16-before.jpg',
        before_photo_captured_at: '2026-12-16T16:31:00Z',
        after_photo_filename: 'jane-doe-2026-12-16-after.jpg',
        after_photo_captured_at: '2026-12-16T16:50:00Z',
        recorded_by: 'staff@example.com',
        haircut_visits: {
            id: 'hc-1',
            service_date: '2026-12-16',
            served_at: '2026-12-16T16:00:00Z',
            slot_time: '08:00:00',
            stylist_name: 'Stylist 1',
            status: 'done',
        },
        guests: {
            id: 'g-1',
            full_name: 'Jane Doe',
            preferred_name: 'Jane',
            first_name: 'Jane',
            last_name: 'Doe',
        },
    },
    {
        id: 'w-2',
        haircut_visit_id: 'hc-2',
        guest_id: 'g-2',
        guest_printed_name: 'Victor Vega',
        signed_at: '2026-09-15T16:30:00Z',
        before_photo_filename: null,
        before_photo_captured_at: '2026-09-15T16:31:00Z',
        after_photo_filename: null,
        after_photo_captured_at: null,
        recorded_by: 'staff@example.com',
        haircut_visits: {
            id: 'hc-2',
            service_date: '2026-09-15',
            served_at: '2026-09-15T16:00:00Z',
            slot_time: '09:15:00',
            stylist_name: 'Stylist 2',
            status: 'done',
        },
        guests: {
            id: 'g-2',
            full_name: 'Victor Vega',
            preferred_name: null,
            first_name: 'Victor',
            last_name: 'Vega',
        },
    },
];

describe('/api/haircuts/media', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SECRET_KEY = 'secret-key';
        mockAuth.mockResolvedValue({
            user: { id: 'staff-1', email: 'staff@example.com', name: 'Staff', role: 'staff' },
        });
    });

    it('returns 401 when unauthenticated and 403 for bicycle role', async () => {
        const { GET } = await import('../route');

        mockAuth.mockResolvedValueOnce(null);
        const unauthRes = await GET(new NextRequest('http://localhost/api/haircuts/media'));
        expect(unauthRes.status).toBe(401);

        mockAuth.mockResolvedValueOnce({ user: { id: 'b1', role: 'bicycle' } });
        const forbiddenRes = await GET(new NextRequest('http://localhost/api/haircuts/media'));
        expect(forbiddenRes.status).toBe(403);
    });

    it('returns 400 for an invalid date filter', async () => {
        const { GET } = await import('../route');
        const res = await GET(new NextRequest('http://localhost/api/haircuts/media?date=12-16-2026'));
        expect(res.status).toBe(400);
    });

    it('returns paginated archive items, date summaries, fallback filenames, and omits signatures', async () => {
        let capturedBlobIds: string[] = [];
        mockFrom.mockImplementation(() => ({
            select: () => ({
                order: async () => ({ data: sampleMetadataRows, error: null }),
                in: async (_col: string, ids: string[]) => {
                    capturedBlobIds = ids;
                    return {
                        data: [
                            { id: 'w-1', before_photo_data_url: PHOTO_BEFORE, after_photo_data_url: PHOTO_AFTER },
                            { id: 'w-2', before_photo_data_url: PHOTO_BEFORE, after_photo_data_url: null },
                        ].filter((row) => ids.includes(row.id)),
                        error: null,
                    };
                },
            }),
        }));

        const { GET } = await import('../route');
        const res = await GET(new NextRequest('http://localhost/api/haircuts/media?limit=1&offset=0'));
        expect(res.status).toBe(200);
        const body = await res.json();

        expect(capturedBlobIds).toEqual(['w-1']);
        expect(body.total).toBe(2);
        expect(body.hasMore).toBe(true);
        expect(body.dates).toEqual([
            { date: '2026-12-16', waiverCount: 1, photoCount: 2 },
            { date: '2026-09-15', waiverCount: 1, photoCount: 1 },
        ]);
        expect(body.items).toHaveLength(1);
        expect(body.items[0]).toMatchObject({
            id: 'w-1',
            guestName: 'Jane',
            serviceDate: '2026-12-16',
            slotTime: '08:00',
            beforePhotoDataUrl: PHOTO_BEFORE,
            beforePhotoFilename: 'jane-doe-2026-12-16-before.jpg',
            afterPhotoDataUrl: PHOTO_AFTER,
            afterPhotoFilename: 'jane-doe-2026-12-16-after.jpg',
        });
        expect(body.items[0].signatureDataUrl).toBeUndefined();

        const filteredRes = await GET(
            new NextRequest('http://localhost/api/haircuts/media?date=2026-09-15&q=victor'),
        );
        expect(filteredRes.status).toBe(200);
        const filteredBody = await filteredRes.json();
        expect(capturedBlobIds).toEqual(['w-2']);
        expect(filteredBody.total).toBe(1);
        expect(filteredBody.hasMore).toBe(false);
        expect(filteredBody.items[0]).toMatchObject({
            id: 'w-2',
            guestName: 'Victor Vega',
            serviceDate: '2026-09-15',
            beforePhotoFilename: 'victor-vega-2026-09-15-before.jpg',
            afterPhotoFilename: null,
        });
    });
});
