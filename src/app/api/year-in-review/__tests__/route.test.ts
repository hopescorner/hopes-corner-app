import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../route';

const auth = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/config', () => ({ auth }));

const rpcRow = {
    meals_served: 45210,
    lunch_bags: 1234,
    showers_given: 8910,
    laundry_loads: 5432,
    bikes_repaired: 678,
};

describe('GET /api/year-in-review', () => {
    const request = vi.fn();

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-27T20:00:00Z')); // Dec 27, 2026 12:00 PM Pacific
        auth.mockReset().mockResolvedValue({ user: { role: 'staff' } });
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
        vi.stubEnv('SUPABASE_SECRET_KEY', 'test-secret');
        request.mockReset();
        vi.stubGlobal('fetch', request);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    function mockBackend(holidayRows: unknown[], distributions: unknown[] = [], haircuts: unknown[] = []) {
        request.mockImplementation((url: string | URL | Request) => {
            const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
            if (href.includes('/rest/v1/rpc/get_year_in_review_totals')) {
                return Promise.resolve(Response.json([rpcRow]));
            }
            if (href.includes('/rest/v1/haircut_visits')) {
                return Promise.resolve(Response.json(haircuts));
            }
            if (href.includes('/rest/v1/family_meal_distributions')) {
                return Promise.resolve(Response.json(distributions));
            }
            if (href.includes('/rest/v1/holiday_registrations')) {
                return Promise.resolve(Response.json(holidayRows));
            }
            return Promise.resolve(Response.json({ message: 'unexpected url' }, { status: 500 }));
        });
    }

    it('returns 401 when unauthenticated without querying data', async () => {
        auth.mockResolvedValue(null);
        const response = await GET();
        expect(response.status).toBe(401);
        expect(request).not.toHaveBeenCalled();
    });

    it('returns RPC totals and computes holiday toys, families, and gift cards for checked-in families', async () => {
        mockBackend([
            {
                id: 'r1',
                checked_in_at: '2026-12-20T18:00:00Z',
                holiday_children: [
                    { birthdate: '2020-03-10', age: 6 }, // child -> 3 toys
                    { birthdate: '2024-06-01', age: 2 }, // toddler -> 4 toys
                    { birthdate: null, age: 16 }, // teen 16-18 -> 2 toys
                ],
                holiday_gift_cards: [{ kind: 'grocery' }, { kind: 'teen' }],
            },
            {
                id: 'r2',
                checked_in_at: '2026-12-21T18:00:00Z',
                holiday_children: [{ birthdate: null, age: 1 }], // infant -> 3 toys
                holiday_gift_cards: [{ kind: 'grocery' }],
            },
        ]);

        const response = await GET();
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('no-store');

        const body = await response.json();
        expect(body).toEqual({
            year: 2026,
            startDate: '2026-01-01',
            endDate: '2026-12-27',
            mealsServed: 45210,
            familyMeals: 0,
            familyHouseholds: 0,
            showersGiven: 8910,
            laundryLoads: 5432,
            bikesRepaired: 678,
            haircutsGiven: 0,
            holidayToys: 12,
            holidayFamilies: 2,
            holidayGiftCards: 3,
        });

        const urls = request.mock.calls.map(([url]) => String(url));
        const rpcCall = request.mock.calls.find(([url]) => String(url).includes('/rpc/get_year_in_review_totals'));
        expect(rpcCall).toBeDefined();
        expect(JSON.parse(String(rpcCall![1]?.body))).toEqual({ p_year: 2026, p_end_date: '2026-12-27' });

        const holidayUrl = new URL(urls.find((u) => u.includes('holiday_registrations'))!);
        expect(holidayUrl.searchParams.get('event_year')).toBe('eq.2026');
        expect(holidayUrl.searchParams.get('status')).toBe('eq.checked_in');
        // No parent names, phones, or notes requested from holiday_registrations.
        expect(holidayUrl.searchParams.get('select')).not.toContain('parent_name');
        expect(holidayUrl.searchParams.get('select')).not.toContain('phone');
    });

    it('counts repeat households once without adding family meals to the RPC total again', async () => {
        mockBackend([], [
            { id: '1', family_id: 'a', total_meals: 4 },
            { id: '2', family_id: 'a', total_meals: 6 },
            { id: '3', family_id: 'b', total_meals: 3 },
        ]);
        const body = await (await GET()).json();
        expect(body).toMatchObject({ mealsServed: 45210, familyMeals: 13, familyHouseholds: 2 });
        const url = new URL(String(request.mock.calls.find(([url]) => String(url).includes('family_meal_distributions'))![0]));
        expect(url.searchParams.getAll('served_on')).toEqual(['gte.2026-01-01', 'lte.2026-12-27']);
    });

    it('counts completed haircuts by service date with a Pacific fallback for legacy visits', async () => {
        mockBackend([], [], [
            { id: '1', service_date: '2026-01-01', served_at: '2025-12-30T18:00:00Z' },
            { id: '2', service_date: null, served_at: '2026-01-01T07:59:59Z' },
            { id: '3', service_date: null, served_at: '2026-12-28T07:59:59Z' },
            { id: '4', service_date: null, served_at: '2026-12-28T08:00:00Z' },
        ]);
        const body = await (await GET()).json();
        expect(body.haircutsGiven).toBe(2);
        const url = new URL(String(request.mock.calls.find(([url]) => String(url).includes('haircut_visits'))![0]));
        expect(url.searchParams.get('status')).toBe('eq.done');
        expect(url.searchParams.get('or')).toBe('(service_date.is.null,and(service_date.gte.2026-01-01,service_date.lte.2026-12-27))');
    });

    it('allows other signed-in roles to read aggregate counts', async () => {
        auth.mockResolvedValue({ user: { role: 'checkin' } });
        mockBackend([]);
        const response = await GET();
        expect(response.status).toBe(200);
        expect((await response.json()).holidayFamilies).toBe(0);
    });

    it('returns 500 when the totals RPC fails', async () => {
        request.mockImplementation((url: string | URL | Request) => {
            const href = String(url);
            if (href.includes('/rpc/get_year_in_review_totals')) {
                return Promise.resolve(Response.json({ message: 'boom' }, { status: 400 }));
            }
            return Promise.resolve(Response.json([]));
        });
        const response = await GET();
        expect(response.status).toBe(500);
    });

    it('returns the full previous year in early January', async () => {
        vi.setSystemTime(new Date('2027-01-03T20:00:00Z')); // Jan 3, 2027 12:00 PM Pacific
        mockBackend([
            {
                id: 'r1',
                checked_in_at: '2026-12-20T18:00:00Z',
                holiday_children: [{ birthdate: '2020-03-10', age: 6 }],
                holiday_gift_cards: [{ kind: 'grocery' }],
            },
        ]);

        const response = await GET();
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body).toMatchObject({
            year: 2026,
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            holidayToys: 3,
            holidayFamilies: 1,
            holidayGiftCards: 1,
        });

        const rpcCall = request.mock.calls.find(([url]) => String(url).includes('/rpc/get_year_in_review_totals'));
        expect(JSON.parse(String(rpcCall![1]?.body))).toEqual({ p_year: 2026, p_end_date: '2026-12-31' });
        const holidayUrl = new URL(request.mock.calls.map(([url]) => String(url)).find((u) => u.includes('holiday_registrations'))!);
        expect(holidayUrl.searchParams.get('event_year')).toBe('eq.2026');
        const familyUrl = new URL(String(request.mock.calls.find(([url]) => String(url).includes('family_meal_distributions'))![0]));
        expect(familyUrl.searchParams.getAll('served_on')).toEqual(['gte.2026-01-01', 'lte.2026-12-31']);
    });
});