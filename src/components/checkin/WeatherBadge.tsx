'use client';

import { useEffect, useState } from 'react';
import {
    Cloud,
    CloudDrizzle,
    CloudFog,
    CloudLightning,
    CloudRain,
    CloudSnow,
    CloudSun,
    Sun,
} from 'lucide-react';
import { ShiveringSnowman } from '@/components/icons/ShiveringSnowman';
import { cn } from '@/lib/utils/cn';
import type { MountainViewWeather } from '@/lib/weather/mountainView';
import { MOUNTAIN_VIEW_WEATHER_LOCATION as WEATHER_LOCATION, WEATHER_REVALIDATE_SECONDS } from '@/lib/weather/constants';

const SHIVER_BELOW_F = 44;
const CLIENT_FETCH_TIMEOUT_MS = 8000;

export interface WeatherCondition {
    label: string;
    Icon: typeof Sun;
}

/**
 * Maps a WMO weather code (Open-Meteo) to a label and icon.
 * https://open-meteo.com/en/docs
 */
export function getWeatherCondition(code: number | null | undefined): WeatherCondition {
    if (code === 0) return { label: 'Clear', Icon: Sun };
    if (code === 1) return { label: 'Mainly clear', Icon: Sun };
    if (code === 2) return { label: 'Partly cloudy', Icon: CloudSun };
    if (code === 3) return { label: 'Overcast', Icon: Cloud };
    if (code === 45 || code === 48) return { label: 'Fog', Icon: CloudFog };
    if (code !== null && code !== undefined) {
        if ([51, 53, 55, 56, 57].includes(code)) return { label: 'Drizzle', Icon: CloudDrizzle };
        if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: 'Rain', Icon: CloudRain };
        if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'Snow', Icon: CloudSnow };
        if ([95, 96, 99].includes(code)) return { label: 'Thunderstorm', Icon: CloudLightning };
    }
    return { label: 'Weather', Icon: CloudSun };
}

interface WeatherData {
    temperatureF: number;
    weatherCode: number | null;
}

export function WeatherBadge({
    initialWeather = null,
    className,
}: {
    initialWeather?: MountainViewWeather | null;
    className?: string;
}) {
    const [weather, setWeather] = useState<WeatherData | null | undefined>(initialWeather ?? undefined);

    useEffect(() => {
        const intervalMs = WEATHER_REVALIDATE_SECONDS * 1000;
        let nextUpdate = initialWeather ? Date.now() + intervalMs : 0;
        let timer: ReturnType<typeof setTimeout>;
        let controller: AbortController | undefined;
        let disposed = false;

        async function fetchWeather() {
            const request = new AbortController();
            controller = request;
            const timeout = setTimeout(() => request.abort(), CLIENT_FETCH_TIMEOUT_MS);
            try {
                const response = await fetch('/api/weather', { signal: request.signal });
                const data: WeatherData | null = response.ok ? await response.json() : null;
                if (!disposed) setWeather(data);
            } catch {
                if (!disposed) setWeather(null);
            } finally {
                clearTimeout(timeout);
            }
        }

        // Pause in the background and catch up only if the reading is due.
        function schedule() {
            clearTimeout(timer);
            if (document.hidden) return;
            const now = Date.now();
            if (now >= nextUpdate) {
                nextUpdate = now + intervalMs;
                void fetchWeather();
            }
            timer = setTimeout(schedule, nextUpdate - now);
        }

        if (initialWeather) setWeather(initialWeather);
        schedule();
        document.addEventListener('visibilitychange', schedule);
        return () => {
            disposed = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', schedule);
            controller?.abort();
        };
    }, [initialWeather]);

    if (weather === null || (weather && !Number.isFinite(weather.temperatureF))) return null;

    const { Icon, label } = getWeatherCondition(weather?.weatherCode ?? null);

    const cold = weather && weather.temperatureF < SHIVER_BELOW_F;
    const rounded = weather && Math.round(weather.temperatureF);
    // Keep the reported precision when rounding up would show 44°F beside the snowman.
    const displayTemp = cold && rounded === SHIVER_BELOW_F ? weather.temperatureF : rounded;

    const badge = (
        <span
            data-testid="weather-badge"
            title={`${label} in ${WEATHER_LOCATION}`}
            aria-label={weather ? `${label}, ${displayTemp} degrees Fahrenheit in ${WEATHER_LOCATION}` : `Loading weather for ${WEATHER_LOCATION}`}
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50 px-2.5 py-1 text-sm font-semibold text-sky-700',
                className
            )}
        >
            <Icon size={16} className="text-sky-500" aria-hidden="true" />
            {weather ? (
                <>
                    <span>{displayTemp}°F</span>
                    <span className="hidden font-medium text-sky-600/80 sm:inline">{label}</span>
                </>
            ) : (
                <span className="inline-block h-4 w-10 animate-pulse rounded bg-sky-100" aria-hidden="true" />
            )}
        </span>
    );

    if (!cold) return badge;

    return (
        <span className="inline-flex items-center gap-1.5">
            {badge}
            <ShiveringSnowman />
        </span>
    );
}
