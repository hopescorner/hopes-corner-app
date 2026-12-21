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
        getWalmartShowerGiftCardSeason: () => '2026-2027',
    };
});

import { GET } from '../route';

const sampleRows = [
    {
        id: 'gc-1',
        guest_id: 'g-1',
        season: '2026-2027',
        amount: 25,
        serial: '874586-0001-1111',
        handed_out_by: 'Isabelle',
        recorded_by: 'staff@test.org',
        issued_at: '2026-12-21T18:00:00Z',
        guests: {
            full_name: 'Alex Rivera',
            preferred_name: 'Lex',
            external_id: 'G001',
        },
    },
    {
        id: 'gc-2',
        guest_id: 'g-2',
        season: '2026-2027',
        amount: 25,
        serial: '874586-0001-2222',
        handed_out_by: 'Araceli',
        recorded_by: 'admin@test.org',
        issued_at: '2026-12-21T18:10:00Z',
        guests: {
            full_name: 'Jamie Lee',
            preferred_name: 'Jamie Lee',
            external_id: 'G002',
        },
    },
];

describe('GET /api/showers/gift-cards/report', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SECRET_KEY = 'test-secret';
    });

    it('rejects unauthenticated and non-staff users', async () => {
        mockAuth.mockResolvedValue(null);
        expect((await GET(new NextRequest('http://localhost/api/showers/gift-cards/report'))).status).toBe(401);

        mockAuth.mockResolvedValue({ user: { role: 'board', email: 'board@test.org' } });
        expect((await GET(new NextRequest('http://localhost/api/showers/gift-cards/report'))).status).toBe(403);
    });

    it('returns full serials, guest names, and totals as JSON', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'staff', email: 'staff@test.org' } });
        mockFrom.mockReturnValue({
            select: () => ({
                eq: () => ({
                    order: async () => ({ data: sampleRows, error: null }),
                }),
            }),
        });

        const res = await GET(new NextRequest('http://localhost/api/showers/gift-cards/report?season=2026-2027'));
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.limit).toBe(30);
        expect(json.issuedCount).toBe(2);
        expect(json.remainingCount).toBe(28);
        expect(json.totalAmount).toBe(50);
        expect(json.byStaff.Isabelle).toEqual({ count: 1, amount: 25 });
        expect(json.byStaff.Araceli).toEqual({ count: 1, amount: 25 });
        expect(json.byStaff.Priscilla).toEqual({ count: 0, amount: 0 });
        expect(json.rows[0].guestName).toBe('Lex (Alex Rivera)');
        expect(json.rows[0].serial).toBe('874586-0001-1111');
        expect(json.rows[1].guestName).toBe('Jamie Lee');
    });

    it('streams downloadable CSV report with totals', async () => {
        mockAuth.mockResolvedValue({ user: { role: 'admin', email: 'admin@test.org' } });
        mockFrom.mockReturnValue({
            select: () => ({
                eq: () => ({
                    order: async () => ({ data: sampleRows, error: null }),
                }),
            }),
        });

        const res = await GET(new NextRequest('http://localhost/api/showers/gift-cards/report?season=2026-2027&format=csv'));
        expect(res.status).toBe(200);
        expect(res.headers.get('Content-Type')).toContain('text/csv');
        expect(res.headers.get('Content-Disposition')).toContain('walmart-shower-gift-cards-2026-2027.csv');
        const csv = await res.text();
        expect(csv).toContain('874586-0001-1111');
        expect(csv).toContain('Lex (Alex Rivera)');
        expect(csv).toContain('Remaining Cards,28');
        expect(csv).toContain('Total Dollar Value ($),50.00');
    });
});
