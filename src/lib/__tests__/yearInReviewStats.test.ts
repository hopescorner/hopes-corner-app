import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    clearYearInReviewStatsCache,
    loadYearInReviewStats,
    preloadYearInReviewStats,
} from '../yearInReviewStats';
import type { YearInReviewStats } from '@/types/yearInReview';

const statsForYear = (year: number): YearInReviewStats => ({
    year,
    startDate: `${year}-01-01`,
    endDate: `${year}-12-28`,
    mealsServed: year,
    familyMeals: 1234,
    familyHouseholds: 58,
    showersGiven: 1,
    laundryLoads: 2,
    bikesRepaired: 3,
    haircutsGiven: 315,
    holidayToys: 4,
    holidayFamilies: 5,
    holidayGiftCards: 6,
});

function jsonResponse(body: unknown, status = 200) {
    return Promise.resolve(new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    }));
}

describe('year in review stats cache', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        clearYearInReviewStatsCache();
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        clearYearInReviewStatsCache();
    });

    it('fetches once and reuses the result within the cache window', async () => {
        fetchMock.mockResolvedValue(jsonResponse(statsForYear(2026)));

        const first = await loadYearInReviewStats({ year: 2026 });
        const second = await loadYearInReviewStats({ year: 2026 });

        expect(second).toBe(first);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith('/api/year-in-review', { cache: 'no-store' });
    });

    it('preload joins the same request instead of fetching twice', async () => {
        fetchMock.mockResolvedValue(jsonResponse(statsForYear(2026)));

        preloadYearInReviewStats(2026);
        preloadYearInReviewStats(2026);
        const stats = await loadYearInReviewStats({ year: 2026 });

        expect(stats.year).toBe(2026);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('force bypasses the cache and caches per year', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(statsForYear(2026)))
            .mockResolvedValueOnce(jsonResponse({ ...statsForYear(2026), mealsServed: 42 }))
            .mockResolvedValueOnce(jsonResponse(statsForYear(2027)));

        await loadYearInReviewStats({ year: 2026 });
        const forced = await loadYearInReviewStats({ force: true, year: 2026 });
        expect(forced.mealsServed).toBe(42);

        const nextYear = await loadYearInReviewStats({ year: 2027 });
        expect(nextYear.year).toBe(2027);
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('does not cache failures, so the next load retries', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse({ error: 'fail' }, 500))
            .mockResolvedValueOnce(jsonResponse(statsForYear(2026)));

        await expect(loadYearInReviewStats({ year: 2026 })).rejects.toThrow('Request failed');
        await expect(loadYearInReviewStats({ year: 2026 })).resolves.toMatchObject({ year: 2026 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});