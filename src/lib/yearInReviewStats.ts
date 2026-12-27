import type { YearInReviewStats } from '@/types/yearInReview';

const YEAR_IN_REVIEW_CACHE_TTL_MS = 60_000;

interface CacheEntry {
    stats: YearInReviewStats;
    fetchedAt: number;
}

const cacheByYear = new Map<number, CacheEntry>();
let inFlight: Promise<YearInReviewStats> | null = null;
let generation = 0;

export function getCachedYearInReviewStats(year?: number): YearInReviewStats | null {
    const entry = year !== undefined
        ? cacheByYear.get(year)
        : [...cacheByYear.values()].at(-1);
    if (!entry) return null;
    return Date.now() - entry.fetchedAt < YEAR_IN_REVIEW_CACHE_TTL_MS ? entry.stats : null;
}

export function loadYearInReviewStats(options: { force?: boolean; year?: number } = {}): Promise<YearInReviewStats> {
    if (!options.force) {
        const cached = getCachedYearInReviewStats(options.year);
        if (cached) return Promise.resolve(cached);
    }
    if (inFlight) return inFlight;

    const requestGeneration = generation;
    inFlight = fetch('/api/year-in-review', { cache: 'no-store' })
        .then((response) => {
            if (!response.ok) throw new Error('Request failed');
            return response.json() as Promise<YearInReviewStats>;
        })
        .then((stats) => {
            if (generation === requestGeneration) {
                const entry = { stats, fetchedAt: Date.now() };
                cacheByYear.set(stats.year, entry);
                if (options.year !== undefined && options.year !== stats.year) {
                    cacheByYear.set(options.year, entry);
                }
            }
            return stats;
        })
        .finally(() => {
            if (generation === requestGeneration) inFlight = null;
        });

    return inFlight;
}

/** Starts (or joins) the stats fetch without opening the dialog, e.g. on footer hover/focus. */
export function preloadYearInReviewStats(year?: number): void {
    void loadYearInReviewStats({ year }).catch(() => undefined);
}

/** Drops cached stats and cancels the cache's claim on any in-flight request. Used by tests. */
export function clearYearInReviewStatsCache(): void {
    generation += 1;
    cacheByYear.clear();
    inFlight = null;
}