import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const getSnapshot = vi.fn();
const postResponse: Array<() => Promise<void>> = [];
vi.mock('next/server', () => ({
    after: (work: () => Promise<void>) => postResponse.push(work),
}));
async function finishResponse() {
    await Promise.all(postResponse.splice(0).map(work => work()));
}

vi.mock('@/lib/checkin/server', () => ({
    getCheckInRepository: () => ({ getSnapshot }),
}));
vi.mock('@/lib/weather/mountainView', () => ({
    fetchMountainViewWeather: vi.fn(async () => null),
    saveDailyWeather: vi.fn(async () => null),
}));
vi.mock('@/lib/headlines/bayArea', () => ({
    fetchBayAreaTopHeadlines: vi.fn(async () => null),
    saveDailyHeadlines: vi.fn(async () => null),
}));
// persistCheckInDayWeather creates a cookie-aware server client, which has
// no request scope in unit tests.
vi.mock('@/lib/supabase/server', () => ({
    createClient: vi.fn(async () => ({ __testServerClient: true })),
}));
vi.mock('@/lib/utils/date', () => ({ todayPacificDateString: () => '2026-07-19' }));
vi.mock('@/components/checkin/CheckInClient', () => ({
    default: ({ initialSnapshot }: { initialSnapshot?: { directoryVersion: string } }) => (
        <div>{initialSnapshot?.directoryVersion ?? 'legacy fallback'}</div>
    ),
}));

import CheckInPage from '../page';

describe('check-in server page', () => {
    it('starts the snapshot query during server rendering', async () => {
        getSnapshot.mockResolvedValue({ directoryVersion: 'directory-v2' });

        render(await CheckInPage());

        expect(getSnapshot).toHaveBeenCalledWith('2026-07-19');
        expect(screen.getByText('directory-v2')).toBeDefined();
    });

    it('keeps the legacy loader as a rollout fallback', async () => {
        getSnapshot.mockRejectedValueOnce(new Error('RPC unavailable'));

        render(await CheckInPage());

        expect(screen.getByText('legacy fallback')).toBeDefined();
    });

    it('returns guest data while both external feeds are still pending', async () => {
        const weather = await import('@/lib/weather/mountainView');
        const headlines = await import('@/lib/headlines/bayArea');
        let finish!: (value: null) => void;
        const stalled = new Promise<null>(resolve => { finish = resolve; });
        vi.mocked(weather.fetchMountainViewWeather).mockReturnValueOnce(stalled);
        vi.mocked(headlines.fetchBayAreaTopHeadlines).mockReturnValueOnce(stalled);
        getSnapshot.mockResolvedValue({ directoryVersion: 'ready' });

        try {
            render(await CheckInPage());
            expect(screen.getByText('ready')).toBeDefined();
            expect(postResponse).toHaveLength(1);
        } finally {
            finish(null);
            await finishResponse();
        }
    }, 2000);

    it('persists daily weather when the server fetch returns full daily data', async () => {
        const mountainView = await import('@/lib/weather/mountainView');
        vi.mocked(mountainView.fetchMountainViewWeather).mockResolvedValueOnce({
            location: 'Mountain View, CA',
            temperatureF: 68,
            weatherCode: 1,
            date: '2026-07-19',
            tempHigh: 75,
            tempLow: 55,
            condition: 'Mainly clear',
            conditionCategory: 'sunny',
            precipitationSum: 0,
            hasRain: false,
        });
        getSnapshot.mockResolvedValue({ directoryVersion: 'directory-v2' });

        render(await CheckInPage());

        expect(mountainView.saveDailyWeather).not.toHaveBeenCalled();
        await finishResponse();
        expect(mountainView.saveDailyWeather).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-07-19', tempHigh: 75, tempLow: 55 }),
            expect.anything()
        );
    });

    it('skips the weather write when there is no daily data', async () => {
        const mountainView = await import('@/lib/weather/mountainView');
        vi.mocked(mountainView.saveDailyWeather).mockClear();
        getSnapshot.mockResolvedValue({ directoryVersion: 'directory-v2' });

        render(await CheckInPage());
        await finishResponse();
        expect(mountainView.saveDailyWeather).not.toHaveBeenCalled();
    });

    it('persists the top Bay Area headlines for the service day', async () => {
        const bayArea = await import('@/lib/headlines/bayArea');
        vi.mocked(bayArea.fetchBayAreaTopHeadlines).mockResolvedValueOnce({
            date: '2026-07-19',
            items: [
                { headline: 'Sharks win in overtime', source: 'Bay Area News Group', url: null, publishedAt: null },
                { headline: 'ICE surge expected in Bay Area', source: 'KQED', url: null, publishedAt: null },
            ],
        });
        getSnapshot.mockResolvedValue({ directoryVersion: 'directory-v2' });

        render(await CheckInPage());

        expect(bayArea.saveDailyHeadlines).not.toHaveBeenCalled();
        await finishResponse();
        expect(bayArea.saveDailyHeadlines).toHaveBeenCalledWith(
            '2026-07-19',
            expect.arrayContaining([expect.objectContaining({ headline: 'ICE surge expected in Bay Area' })]),
            expect.anything()
        );
    });
});

afterEach(() => {
    postResponse.length = 0;
    vi.clearAllMocks();
});
