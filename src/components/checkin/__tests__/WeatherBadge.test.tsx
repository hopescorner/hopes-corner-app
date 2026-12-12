import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { getWeatherCondition, WeatherBadge } from '@/components/checkin/WeatherBadge';

describe('getWeatherCondition', () => {
    it('maps WMO codes to labels', () => {
        expect(getWeatherCondition(0).label).toBe('Clear');
        expect(getWeatherCondition(2).label).toBe('Partly cloudy');
        expect(getWeatherCondition(45).label).toBe('Fog');
        expect(getWeatherCondition(61).label).toBe('Rain');
        expect(getWeatherCondition(71).label).toBe('Snow');
        expect(getWeatherCondition(95).label).toBe('Thunderstorm');
        expect(getWeatherCondition(null).label).toBe('Weather');
    });
});

describe('WeatherBadge', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    const snowman = () => screen.queryByTestId('shivering-snowman');

    it('shows a decorative snowman strictly below 44°F, independent of the condition and daily low', () => {
        const reading = { location: 'Mountain View, CA', temperatureF: 41, weatherCode: 0, tempLow: 32 };
        const view = render(<WeatherBadge initialWeather={reading} />);
        expect(screen.getByText('41°F')).toBeVisible();
        expect(screen.getByText('Clear')).toBeVisible();
        expect(snowman()).toHaveAttribute('aria-hidden', 'true');

        view.rerender(<WeatherBadge initialWeather={{ ...reading, temperatureF: 44 }} />);
        expect(snowman()).toBeNull();
        view.rerender(<WeatherBadge initialWeather={{ ...reading, temperatureF: 43.9 }} />);
        expect(screen.getByText('43.9°F')).toBeVisible();
        expect(snowman()).toBeInTheDocument();
    });

    it('follows a cold snap and warm-up during an open shift, skipping hidden tabs', async () => {
        vi.useFakeTimers();
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
        const fetchWeather = vi.fn()
            .mockResolvedValueOnce(Response.json({ temperatureF: 40, weatherCode: 61 }))
            .mockResolvedValueOnce(Response.json({ temperatureF: 45, weatherCode: 0 }));
        vi.stubGlobal('fetch', fetchWeather);
        const view = render(<WeatherBadge initialWeather={{ location: 'Mountain View, CA', temperatureF: 48, weatherCode: 0 }} />);
        expect(snowman()).toBeNull();
        hidden.mockReturnValue(true);
        await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000); });
        expect(fetchWeather).not.toHaveBeenCalled();
        hidden.mockReturnValue(false);
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(screen.getByText('Rain')).toBeVisible();
        expect(snowman()).toBeInTheDocument();
        await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000); });
        expect(screen.getByText('45°F')).toBeVisible();
        expect(snowman()).toBeNull();
        view.unmount();
        await vi.advanceTimersByTimeAsync(15 * 60_000);
        expect(fetchWeather).toHaveBeenCalledTimes(2);
    });

    it('never interprets a missing reading as freezing weather', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ temperatureF: null, weatherCode: 0 })));
        render(<WeatherBadge />);
        expect(snowman()).toBeNull();
        await waitFor(() => expect(screen.queryByTestId('weather-badge')).toBeNull());
        expect(snowman()).toBeNull();
    });

    it('renders the temperature in Fahrenheit with an icon and condition', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
            location: 'Mountain View, CA',
            temperatureF: 68.6,
            weatherCode: 1,
        }), { status: 200 })));

        render(<WeatherBadge />);

        expect(await screen.findByText('69°F')).toBeDefined();
        expect(screen.getByText('Mainly clear')).toBeDefined();
        expect(screen.getByTestId('weather-badge').getAttribute('title')).toBe('Mainly clear in Mountain View, CA');
    });

    it('renders nothing when the weather is unavailable', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('unavailable', { status: 502 })));

        const { container } = render(<WeatherBadge />);

        await waitFor(() => {
            expect(container.querySelector('[data-testid="weather-badge"]')).toBeNull();
        });
    });

    it('renders immediately from server-provided weather without fetching', () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        render(<WeatherBadge initialWeather={{ location: 'Mountain View, CA', temperatureF: 72.2, weatherCode: 3 }} />);

        expect(screen.getByText('72°F')).toBeDefined();
        expect(screen.getByText('Overcast')).toBeDefined();
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
