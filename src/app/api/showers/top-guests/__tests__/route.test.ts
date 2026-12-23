import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../route';

const auth = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/config', () => ({ auth }));

const request = vi.fn();

describe('top shower guests', () => {
    beforeEach(() => {
        auth.mockResolvedValue({ user: { role: 'staff' } });
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
        vi.stubEnv('SUPABASE_SECRET_KEY', 'test-secret');
        vi.stubGlobal('fetch', request.mockReset());
        // Still December 23 in California. The range crosses the fall clock change.
        vi.setSystemTime(new Date('2026-12-24T07:59:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it.each([['checkin', 403], ['bicycle', 403], ['board', 403], [null, 401]])('blocks %s before reading records', async (role, code) => {
        auth.mockResolvedValue(role ? { user: { role } } : null);
        expect((await GET()).status).toBe(code);
        expect(request).not.toHaveBeenCalled();
    });

    it('counts completed showers by ID across pages, including today and 89 prior Pacific dates', async () => {
        const rows = Array.from({ length: 500 }, (_, i) => ({
            id: String(i), guest_id: String(i % 32), guests: { full_name: 'Guest ' + String(i % 32).padStart(2, '0') },
        }));
        request.mockResolvedValueOnce(Response.json(rows)).mockResolvedValueOnce(Response.json([
            { id: '500', guest_id: '17', guests: { full_name: 'Guest 17' } },
            { id: '501', guest_id: 'other', guests: { full_name: 'Guest 17' } },
        ]));
        const response = await GET();
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('no-store');
        const { start, end, guests } = await response.json();
        expect([start, end]).toEqual(['2026-09-25', '2026-12-23']);
        expect(request).toHaveBeenCalledTimes(2);
        for (const [url] of request.mock.calls) {
            const query = new URL(url);
            expect(query.pathname).toBe('/rest/v1/shower_reservations');
            expect(query.searchParams.get('status')).toBe('eq.done');
            expect(query.searchParams.getAll('scheduled_for')).toEqual(['gte.2026-09-25', 'lte.2026-12-23']);
        }
        expect(new URL(request.mock.calls[1][0]).searchParams.get('id')).toBe('gt.499');
        expect(guests).toHaveLength(30);
        expect(guests[0]).toEqual({ name: 'Guest 17', count: 17 });
        expect(guests[1]).toEqual({ name: 'Guest 00', count: 16 });
        expect(guests[29]).toEqual({ name: 'Guest 29', count: 15 });
    });

    it('returns an empty report to an admin when nobody completed a shower', async () => {
        auth.mockResolvedValue({ user: { role: 'admin' } });
        request.mockResolvedValue(Response.json([]));
        expect((await (await GET()).json()).guests).toEqual([]);
    });

    it('does not report a failed query as an empty list', async () => {
        request.mockResolvedValue(Response.json({ message: 'query failed' }, { status: 400 }));
        expect((await GET()).status).toBe(500);
    });
});
