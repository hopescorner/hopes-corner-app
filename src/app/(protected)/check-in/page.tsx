import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import CheckInClient from '@/components/checkin/CheckInClient';
import { getCheckInRepository } from '@/lib/checkin/server';
import { todayPacificDateString } from '@/lib/utils/date';
import { fetchMountainViewWeather, saveDailyWeather, type MountainViewWeather } from '@/lib/weather/mountainView';
import { fetchBayAreaTopHeadlines, saveDailyHeadlines, type BayAreaHeadlines } from '@/lib/headlines/bayArea';

export const dynamic = 'force-dynamic';

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Persist today's Mountain View weather so meal service days get a
 * `daily_weather` row for attendance correlation. Best-effort: failures are
 * logged and never block rendering. Upsert on (date, location) keeps it
 * idempotent across reloads and devices.
 */
async function persistCheckInDayWeather(client: Client, weather: MountainViewWeather | null): Promise<void> {
    if (weather?.tempHigh == null || weather?.tempLow == null) return;
    try {
        await saveDailyWeather(
            {
                date: weather.date || todayPacificDateString(),
                location: weather.location,
                tempHigh: weather.tempHigh,
                tempLow: weather.tempLow,
                weatherCode: weather.weatherCode,
                condition: weather.condition || 'Clear',
                conditionCategory: weather.conditionCategory || 'sunny',
                precipitationSum: weather.precipitationSum ?? 0,
                hasRain: weather.hasRain ?? false,
            },
            client
        );
    } catch (error) {
        console.error('[check-in] Failed to persist daily weather', error);
    }
}

/**
 * Persist today's top Bay Area headlines so service days get
 * `daily_headlines` rows for attendance correlation. Best-effort: failures
 * are logged and never block rendering. Upsert on (date, rank) keeps it
 * idempotent across reloads and devices.
 */
async function persistCheckInDayHeadlines(client: Client, headlines: BayAreaHeadlines | null): Promise<void> {
    if (!headlines || headlines.items.length === 0) return;
    try {
        await saveDailyHeadlines(
            headlines.date || todayPacificDateString(),
            headlines.items,
            client
        );
    } catch (error) {
        console.error('[check-in] Failed to persist daily headlines', error);
    }
}

export default async function CheckInPage() {
    // Only the badge waits for the weather. The guest directory can render independently.
    const weatherPromise = fetchMountainViewWeather().catch(() => null);
    const headlinesPromise = fetchBayAreaTopHeadlines().catch(() => null);
    const snapshotPromise = process.env.CHECKIN_V2_ENABLED === 'false'
        ? null
        : getCheckInRepository().getSnapshot(todayPacificDateString()).catch((error) => {
            console.error('[check-in] Server snapshot unavailable; using client fallback', error);
            return null;
        });

    // Read request cookies during render. Server Components cannot read them inside after().
    const client = await createClient().catch((error) => {
        console.error('[check-in] Could not prepare daily reporting', error);
        return null;
    });
    if (client) {
        after(async () => {
            await Promise.all([
                weatherPromise.then(weather => persistCheckInDayWeather(client, weather)),
                headlinesPromise.then(headlines => persistCheckInDayHeadlines(client, headlines)),
            ]);
        });
    }

    const snapshot = await snapshotPromise;
    return <CheckInClient initialSnapshot={snapshot} weatherPromise={weatherPromise} v2Enabled={snapshot !== null} />;
}
