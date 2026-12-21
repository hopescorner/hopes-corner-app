import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/auth/config', () => ({
    auth: () => mockAuth(),
}));

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({ from: mockFrom }),
}));

vi.mock('@/lib/showers/walmartGiftCards', async () => {
    const actual = await vi.importActual<typeof import('@/lib/showers/walmartGiftCards')>('@/lib/showers/walmartGiftCards');
    return {
        ...actual,
        isWalmartShowerGiftCardSeason: () => true,
        getWalmartShowerGiftCardSeason: () => '2026-2027',
    };
});

import { GET, POST } from '../route';
import { DELETE } from '../[guestId]/route';

const GUEST_ID = '11111111-1111-4111-8111-111111111111';

describe('showers gift-cards API routes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SECRET_KEY = 'test-secret';
    });

    it('rejects unauthenticated requests with 401', async () => {
        mockAuth.mockResolvedValue(null);
        const res = await GET(new NextRequest('http://localhost/api/showers/gift-cards'));
        expect(res.status).toBe(401);
    });

    it('rejects non-staff roles with 403', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'checkin', email: 'checkin@test.org' } });
        const res = await POST(new NextRequest('http://localhost/api/showers/gift-cards', {
            method: 'POST',
            body: JSON.stringify({ guestId: GUEST_ID, serial: '874586123456' }),
        }));
        expect(res.status).toBe(403);
    });

    it('returns issued records without exposing full serials on GET', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'staff', email: 'staff@test.org' } });
        mockFrom.mockReturnValue({
            select: () => ({
                eq: () => ({
                    order: async () => ({
                        data: [{
                            id: 'gc-1',
                            guest_id: GUEST_ID,
                            shower_reservation_id: null,
                            season: '2026-2027',
                            brand: 'walmart',
                            amount: 25,
                            serial: '874586-0001-9876',
                            handed_out_by: 'Isabelle',
                            issued_at: '2026-12-21T18:00:00Z',
                        }],
                        error: null,
                    }),
                }),
            }),
        });

        const res = await GET(new NextRequest('http://localhost/api/showers/gift-cards?season=2026-2027'));
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.limit).toBe(30);
        expect(json.issuedCount).toBe(1);
        expect(json.remainingCount).toBe(29);
        expect(json.records[0].last4).toBe('9876');
        expect(json.records[0].serial).toBeUndefined();
    });

    it('defaults handedOutBy to Isabelle on POST and returns 201', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'staff', email: 'staff@test.org' } });
        const insertSpy = vi.fn().mockReturnValue({
            select: () => ({
                single: async () => ({
                    data: {
                        id: 'gc-1',
                        guest_id: GUEST_ID,
                        shower_reservation_id: null,
                        season: '2026-2027',
                        brand: 'walmart',
                        amount: 25,
                        serial: '87458600019876',
                        handed_out_by: 'Isabelle',
                        issued_at: '2026-12-21T18:00:00Z',
                    },
                    error: null,
                }),
            }),
        });
        mockFrom.mockReturnValue({ insert: insertSpy });

        const res = await POST(new NextRequest('http://localhost/api/showers/gift-cards', {
            method: 'POST',
            body: JSON.stringify({ guestId: GUEST_ID, serial: '87458600019876' }),
        }));
        expect(res.status).toBe(201);
        expect(insertSpy).toHaveBeenCalledWith(expect.objectContaining({
            guest_id: GUEST_ID,
            season: '2026-2027',
            amount: 25,
            handed_out_by: 'Isabelle',
        }));
    });

    it('returns 409 when a guest already received a card this season', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'admin', email: 'admin@test.org' } });
        mockFrom.mockReturnValue({
            insert: () => ({
                select: () => ({
                    single: async () => ({
                        data: null,
                        error: { code: '23505', message: 'duplicate key value violates unique constraint "shower_walmart_gift_cards_guest_id_season_key"' },
                    }),
                }),
            }),
        });

        const res = await POST(new NextRequest('http://localhost/api/showers/gift-cards', {
            method: 'POST',
            body: JSON.stringify({ guestId: GUEST_ID, serial: '87458600010002', handedOutBy: 'Araceli' }),
        }));
        expect(res.status).toBe(409);
        expect((await res.json()).error).toMatch(/already received/i);
    });

    it('returns 409 when all 30 seasonal cards have been handed out', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'staff', email: 'staff@test.org' } });
        mockFrom.mockReturnValue({
            insert: () => ({
                select: () => ({
                    single: async () => ({
                        data: null,
                        error: { code: 'P0001', message: 'All 30 Walmart $25 gift cards for season 2026-2027 have already been handed out.' },
                    }),
                }),
            }),
        });

        const res = await POST(new NextRequest('http://localhost/api/showers/gift-cards', {
            method: 'POST',
            body: JSON.stringify({ guestId: GUEST_ID, serial: '87458600010031', handedOutBy: 'Isabelle' }),
        }));
        expect(res.status).toBe(409);
        expect((await res.json()).error).toMatch(/All 30 Walmart/i);
    });

    it('deletes a guest gift card record on DELETE undo', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'staff', email: 'staff@test.org' } });
        mockFrom.mockReturnValue({
            delete: () => ({
                eq: () => ({
                    eq: () => ({
                        select: async () => ({ data: [{ id: 'gc-1' }], error: null }),
                    }),
                }),
            }),
        });

        const res = await DELETE(
            new NextRequest(`http://localhost/api/showers/gift-cards/${GUEST_ID}?season=2026-2027`, { method: 'DELETE' }),
            { params: Promise.resolve({ guestId: GUEST_ID }) },
        );
        expect(res.status).toBe(200);
        expect((await res.json()).deleted).toBe(true);
    });
});
