import { queueCommand, replayOfflineCommands } from '@/lib/checkin/offlineQueue';
import { useCheckInStore } from '@/stores/useCheckInStore';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { LiveConnectionPill } from '../LiveConnectionPill';

describe('LiveConnectionPill', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        useCheckInStore.setState({ realtimeConnected: true });
    });

    it('renders Live Sync status when subscribed', () => {
        Object.defineProperty(window.navigator, 'onLine', {
            value: true,
            configurable: true,
        });

        render(<LiveConnectionPill />);
        expect(screen.getByText('Live Sync')).toBeDefined();
    });

    it('renders Offline status when navigator is offline', () => {
        Object.defineProperty(window.navigator, 'onLine', {
            value: false,
            configurable: true,
        });

        render(<LiveConnectionPill />);
        expect(screen.getByText('Offline')).toBeDefined();
    });
});

it('keeps the pending count visible through failure and clears it after successful replay', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    render(<LiveConnectionPill />);
    await queueCommand({ id: 'queued', url: '/api/check-in/commands', body: {}, timestamp: Date.now() });
    expect(await screen.findByText('1 pending')).toBeVisible();
    await replayOfflineCommands(async () => new Response(null, {status: 503}));
    expect(screen.getByText('1 pending')).toBeVisible();
    await replayOfflineCommands(async () => new Response(null, {status: 200}));
    await waitFor(() => expect(screen.queryByText('1 pending')).toBeNull());
});

it('distinguishes a browser connection from a live subscription', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    useCheckInStore.setState({ realtimeConnected: false });
    render(<LiveConnectionPill />);
    expect(screen.getByText('Online')).toBeVisible();
    act(() => useCheckInStore.setState({ realtimeConnected: true }));
    expect(screen.getByText('Live Sync')).toBeVisible();
});
