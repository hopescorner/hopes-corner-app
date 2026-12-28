import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { ShowerIneligibleSupplies } from '../ShowerIneligibleSupplies';
import { useItemsStore } from '@/stores/useItemsStore';

describe('ShowerIneligibleSupplies', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    beforeEach(() => {
        useItemsStore.setState({
            distributedItems: [],
            isLoading: false,
            error: null,
        });
    });

    it('renders nothing when guest is eligible for everything', () => {
        const { container } = render(<ShowerIneligibleSupplies guestId="g1" />);
        expect(container.firstChild).toBeNull();
    });

    it('shows prominent unavailable badge with custom image, label, countdown, and red slash', () => {
        const recent = new Date();
        recent.setDate(recent.getDate() - 5);
        useItemsStore.setState({
            distributedItems: [
                { id: 'i1', guestId: 'g1', itemKey: 'jacket', distributedAt: recent.toISOString(), createdAt: recent.toISOString() },
            ],
        });

        render(<ShowerIneligibleSupplies guestId="g1" />);

        const badge = screen.getByTestId('ineligible-supply-jacket');
        expect(badge).toBeDefined();
        expect(badge.getAttribute('aria-label')).toMatch(/Jacket unavailable/i);
        expect(badge.getAttribute('aria-label')).toMatch(/10d left/);
        expect(badge.querySelector('img')?.getAttribute('src')).toBe('/images/supplies/jacket.webp');
        expect(badge.querySelector('.bg-red-600')).not.toBeNull();
        expect(badge.textContent).toContain('Jacket');
        expect(badge.textContent).toContain('10d');
        expect(badge.className).toMatch(/border-red-300/);
    });

    it('renders every supply key with its custom image and readable label when unavailable', () => {
        // Pin to a Wednesday: T-shirts reset on Mondays, so a real Monday
        // run makes yesterday's T-shirt eligible again and its badge vanishes.
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 23, 12));
        const recent = new Date();
        recent.setDate(recent.getDate() - 1);
        const expected: Record<string, { label: string; src: string }> = {
            tshirt: { label: 'T-Shirt', src: '/images/supplies/tshirt.webp' },
            jacket: { label: 'Jacket', src: '/images/supplies/jacket.webp' },
            tent: { label: 'Tent', src: '/images/supplies/tent.webp' },
            sleeping_bag: { label: 'Sleeping Bag', src: '/images/supplies/sleeping-bag.webp' },
            backpack: { label: 'Backpack', src: '/images/supplies/backpack.webp' },
            flipflops: { label: 'Flip Flops', src: '/images/supplies/flip-flops.webp' },
            sweatpants: { label: 'Sweatpants', src: '/images/supplies/sweatpants.webp' },
        };

        useItemsStore.setState({
            distributedItems: Object.keys(expected).map((itemKey, idx) => ({
                id: `i-${idx}`,
                guestId: 'g1',
                itemKey,
                distributedAt: recent.toISOString(),
                createdAt: recent.toISOString(),
            })),
        });

        render(<ShowerIneligibleSupplies guestId="g1" />);

        for (const [key, { label, src }] of Object.entries(expected)) {
            const badge = screen.getByTestId(`ineligible-supply-${key}`);
            expect(badge.querySelector('img')?.getAttribute('src')).toBe(src);
            expect(badge.textContent).toContain(label);
            expect(badge.querySelector('.bg-red-600')).not.toBeNull();
        }
    });

    it('shows multiple ineligible supplies and hides eligible ones', () => {
        const recent = new Date();
        const fiveDaysAgo = new Date(recent);
        fiveDaysAgo.setDate(recent.getDate() - 5);
        const twoDaysAgo = new Date(recent);
        twoDaysAgo.setDate(recent.getDate() - 2);
        useItemsStore.setState({
            distributedItems: [
                { id: 'i1', guestId: 'g1', itemKey: 'jacket', distributedAt: fiveDaysAgo.toISOString(), createdAt: fiveDaysAgo.toISOString() },
                { id: 'i2', guestId: 'g1', itemKey: 'sleeping_bag', distributedAt: twoDaysAgo.toISOString(), createdAt: twoDaysAgo.toISOString() },
            ],
        });

        render(<ShowerIneligibleSupplies guestId="g1" />);

        expect(screen.getByTestId('ineligible-supply-jacket')).toBeDefined();
        expect(screen.getByTestId('ineligible-supply-sleeping_bag')).toBeDefined();
        // Eligible supplies are not shown
        expect(screen.queryByTestId('ineligible-supply-tshirt')).toBeNull();
        expect(screen.queryByTestId('ineligible-supply-tent')).toBeNull();
    });

    it('isolates guests: only the requested guest badges show', () => {
        const recent = new Date();
        recent.setDate(recent.getDate() - 5);
        useItemsStore.setState({
            distributedItems: [
                { id: 'i1', guestId: 'other', itemKey: 'jacket', distributedAt: recent.toISOString(), createdAt: recent.toISOString() },
            ],
        });

        const { container } = render(<ShowerIneligibleSupplies guestId="g1" />);
        expect(container.firstChild).toBeNull();
    });

    it('shows badges automatically when item history loads after mount', () => {
        // Reproduces the field report: rows mount before fetchItemsForGuests
        // resolves, so badges must appear on their own once history arrives
        // instead of waiting for a tab switch to remount the list.
        render(<ShowerIneligibleSupplies guestId="g1" />);
        expect(screen.queryByTestId('ineligible-supply-jacket')).toBeNull();

        const recent = new Date();
        recent.setDate(recent.getDate() - 5);
        act(() => {
            useItemsStore.setState({
                distributedItems: [
                    { id: 'i1', guestId: 'g1', itemKey: 'jacket', distributedAt: recent.toISOString(), createdAt: recent.toISOString() },
                ],
            });
        });

        expect(screen.getByTestId('ineligible-supply-jacket')).toBeDefined();
    });
});
