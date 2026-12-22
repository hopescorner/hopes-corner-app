import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { ServiceWorkerRegistration } from '../ServiceWorkerRegistration';

// Mock APP_VERSION
vi.mock('@/lib/utils/appVersion', () => ({
    APP_VERSION: '1.0.0',
}));

describe('ServiceWorkerRegistration Component', () => {
    const originalEnv = process.env;
    let swMessageListeners: Map<string, ((...args: any[]) => void)[]>;
    let windowListeners: Map<string, ((...args: any[]) => void)[]>;
    let registrationResult: any;
    let addEventListenerSpy: ReturnType<typeof vi.spyOn>;
    let reloadMock: ReturnType<typeof vi.fn>;
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        process.env = { ...originalEnv };
        swMessageListeners = new Map();
        windowListeners = new Map();

        registrationResult = {
            scope: 'test-scope',
            update: vi.fn(),
            waiting: null,
            installing: null,
            addEventListener: vi.fn(),
        };

        // Spy on window.addEventListener — invoke 'load' callbacks immediately
        addEventListenerSpy = vi.spyOn(window, 'addEventListener').mockImplementation((event: string, cb: any) => {
            if (!windowListeners.has(event)) {
                windowListeners.set(event, []);
            }
            windowListeners.get(event)!.push(cb);
            if (event === 'load') cb();
        });

        // Mock location.reload
        reloadMock = vi.fn();
        Object.defineProperty(window, 'location', {
            value: { ...window.location, reload: reloadMock },
            writable: true,
            configurable: true,
        });

        // Mock fetch — default returns same version (no update)
        fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ version: '1.0.0' }),
        });
        global.fetch = fetchMock;

        Object.defineProperty(global, 'navigator', {
            value: {
                serviceWorker: {
                    register: vi.fn().mockResolvedValue(registrationResult),
                    addEventListener: vi.fn((event: string, cb: (...args: any[]) => void) => {
                        if (!swMessageListeners.has(event)) {
                            swMessageListeners.set(event, []);
                        }
                        swMessageListeners.get(event)!.push(cb);
                    }),
                },
            },
            writable: true,
            configurable: true,
        });
    });

    afterEach(() => {
        process.env = originalEnv;
        addEventListenerSpy.mockRestore();
        vi.useRealTimers();
    });

    it('registers service worker in production', () => {
        process.env.NODE_ENV = 'production';

        render(<ServiceWorkerRegistration />);

        expect(addEventListenerSpy).toHaveBeenCalledWith('load', expect.any(Function));
        expect(navigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js');
    });

    it('does not register service worker in development', () => {
        process.env.NODE_ENV = 'development';

        render(<ServiceWorkerRegistration />);

        expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
    });

    it('does not show update banner initially', () => {
        process.env.NODE_ENV = 'production';

        render(<ServiceWorkerRegistration />);

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('checks for updates periodically', async () => {
        process.env.NODE_ENV = 'production';
        const updateMock = vi.fn();
        registrationResult.update = updateMock;

        render(<ServiceWorkerRegistration />);

        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        await act(async () => {
            vi.advanceTimersByTime(61 * 60 * 1000);
        });

        expect(updateMock).toHaveBeenCalled();
    });

    const takeOver = async (serverVersion: string) => {
        process.env.NODE_ENV = 'production';
        fetchMock.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ version: serverVersion }),
        });
        render(<ServiceWorkerRegistration />);
        await act(async () => {
            (swMessageListeners.get('controllerchange') || []).forEach(handler => handler());
        });
    };

    it('stays quiet when a new service worker takes over an up-to-date page', async () => {
        await takeOver('1.0.0');

        expect(fetchMock).toHaveBeenCalledWith('/api/version', { cache: 'no-store' });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the banner when a new service worker takes over an outdated page', async () => {
        await takeOver('2.0.0');

        expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('reloads page when Refresh Now is clicked', async () => {
        await takeOver('2.0.0');

        act(() => {
            screen.getByRole('button', { name: 'Refresh Now' }).click();
        });

        expect(reloadMock).toHaveBeenCalled();
    });

    it('handles registration failure', async () => {
        process.env.NODE_ENV = 'production';
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        Object.defineProperty(global, 'navigator', {
            value: {
                serviceWorker: {
                    register: vi.fn().mockRejectedValue(new Error('Reg failed')),
                    addEventListener: vi.fn(),
                },
            },
            writable: true,
            configurable: true,
        });

        render(<ServiceWorkerRegistration />);

        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(consoleErrorSpy).toHaveBeenCalled();
        consoleErrorSpy.mockRestore();
    });

    // ── Version polling tests ──────────────────────────────────

    it('shows update banner when /api/version returns a newer version', async () => {
        process.env.NODE_ENV = 'development'; // skip SW registration to isolate polling

        fetchMock.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ version: '2.0.0' }), // different from mocked '1.0.0'
        });

        render(<ServiceWorkerRegistration />);

        // Trigger the 10s initial delay
        await act(async () => {
            vi.advanceTimersByTime(11_000);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(fetchMock).toHaveBeenCalledWith('/api/version', { cache: 'no-store' });
        expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('does not show update banner when server version matches', async () => {
        process.env.NODE_ENV = 'development';

        fetchMock.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ version: '1.0.0' }), // same as client
        });

        render(<ServiceWorkerRegistration />);

        await act(async () => {
            vi.advanceTimersByTime(11_000);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('handles fetch failure gracefully during version polling', async () => {
        process.env.NODE_ENV = 'development';

        fetchMock.mockRejectedValue(new Error('Network error'));

        render(<ServiceWorkerRegistration />);

        await act(async () => {
            vi.advanceTimersByTime(11_000);
            await Promise.resolve();
            await Promise.resolve();
        });

        // Should not crash and should not show banner
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('polls periodically at VERSION_POLL_INTERVAL', async () => {
        process.env.NODE_ENV = 'development';

        render(<ServiceWorkerRegistration />);

        // Initial check at 10s
        await act(async () => {
            vi.advanceTimersByTime(11_000);
            await Promise.resolve();
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        // Next check at 5 minutes
        await act(async () => {
            vi.advanceTimersByTime(5 * 60 * 1000);
            await Promise.resolve();
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('clears caches and reloads once when a dynamic chunk load fails', async () => {
        process.env.NODE_ENV = 'production';
        const cachesMock = {
            keys: vi.fn().mockResolvedValue(['hopes-corner-v1']),
            delete: vi.fn().mockResolvedValue(true),
        };
        vi.stubGlobal('caches', cachesMock);

        render(<ServiceWorkerRegistration />);

        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        const rejectionHandlers = windowListeners.get('unhandledrejection') || [];
        await act(async () => {
            await Promise.all(rejectionHandlers.map((handler) => handler({
                reason: new Error('ChunkLoadError: Loading chunk 123 failed.'),
            })));
        });

        expect(cachesMock.keys).toHaveBeenCalled();
        expect(cachesMock.delete).toHaveBeenCalledWith('hopes-corner-v1');
        expect(reloadMock).toHaveBeenCalledTimes(1);

        await act(async () => {
            await Promise.all(rejectionHandlers.map((handler) => handler({
                reason: new Error('ChunkLoadError: Loading chunk 123 failed.'),
            })));
        });

        expect(reloadMock).toHaveBeenCalledTimes(1);
        vi.unstubAllGlobals();
    });
});
