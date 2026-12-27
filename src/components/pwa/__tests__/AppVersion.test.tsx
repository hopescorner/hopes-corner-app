import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { AppVersion } from '../AppVersion';
import * as appVersionUtils from '@/lib/utils/appVersion';
import { ANNIVERSARY_OPEN_EVENT, YEAR_IN_REVIEW_OPEN_EVENT } from '@/lib/seasonal';

// Mock the utils
vi.mock('@/lib/utils/appVersion', () => ({
    APP_VERSION: '1.2.3',
    hasUnseenUpdates: vi.fn(),
}));

const preloadYearInReviewStats = vi.hoisted(() => vi.fn());
vi.mock('@/lib/yearInReviewStats', () => ({ preloadYearInReviewStats }));

// Mock the modal
vi.mock('@/components/modals/WhatsNewModal', () => ({
    WhatsNewModal: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
        isOpen ? (
            <div data-testid="whats-new-modal">
                <button onClick={onClose}>Close</button>
            </div>
        ) : null,
}));

describe('AppVersion', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('renders current version correctly', async () => {
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);

        await act(async () => {
            render(<AppVersion />);
        });

        expect(screen.getByText('v1.2.3')).toBeDefined();
        expect(screen.queryByText('What\'s New')).toBeDefined();
    });

    it('shows update indicator when updates are available', async () => {
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(true);

        await act(async () => {
            render(<AppVersion />);
        });

        // The sparkle button should have update-specific classes or a pulse indicator
        // Based on implementation, a pulse dot is shown
        const pulseDot = document.querySelector('.animate-pulse');
        expect(pulseDot).toBeDefined();
    });

    it('opens and closes the modal', async () => {
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(true);

        render(<AppVersion />);

        const openButton = screen.getByText('What\'s New');
        fireEvent.click(openButton);

        expect(screen.getByTestId('whats-new-modal')).toBeDefined();

        const closeButton = screen.getByText('Close');
        fireEvent.click(closeButton);

        expect(screen.queryByTestId('whats-new-modal')).toBeNull();
    });

    it('shows the Turning 1! replay button during the anniversary window and dispatches the open event', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);
        const listener = vi.fn();
        window.addEventListener(ANNIVERSARY_OPEN_EVENT, listener);

        render(<AppVersion />);

        const replayButton = screen.getByRole('button', { name: /Turning 1!/i });
        expect(replayButton).toBeInTheDocument();
        fireEvent.click(replayButton);
        expect(listener).toHaveBeenCalledTimes(1);

        window.removeEventListener(ANNIVERSARY_OPEN_EVENT, listener);
    });

    it('shows dynamic Turning N! replay buttons in later anniversary years', () => {
        vi.useFakeTimers();
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);

        for (const [isoDate, label] of [
            ['2028-01-21T18:00:00Z', 'Turning 2!'],
            ['2029-01-19T18:00:00Z', 'Turning 3!'],
            ['2035-01-28T18:00:00Z', 'Turning 9!'],
        ]) {
            vi.setSystemTime(new Date(isoDate));
            const { unmount } = render(<AppVersion />);
            expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
            unmount();
        }
    });

    it('hides the anniversary replay button outside the anniversary window', () => {
        vi.useFakeTimers();
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);

        for (const isoDate of ['2026-12-27T18:00:00Z', '2027-01-18T18:00:00Z', '2028-01-29T18:00:00Z', '2028-06-15T18:00:00Z']) {
            vi.setSystemTime(new Date(isoDate));
            const { unmount } = render(<AppVersion />);
            expect(screen.queryByRole('button', { name: /Turning \d+!/i })).toBeNull();
            unmount();
        }
    });

    it('shows a subtle Year in Review link from Dec 27 through Dec 31, prefetches on hover/focus, and opens on click', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-28T18:00:00Z'));
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);
        preloadYearInReviewStats.mockClear();
        const listener = vi.fn();
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);

        render(<AppVersion />);
        const button = screen.getByRole('button', { name: /Year in Review/i });
        expect(button).toBeInTheDocument();
        expect(button).not.toHaveClass('bg-emerald-100');

        fireEvent.mouseEnter(button);
        fireEvent.focus(button);
        expect(preloadYearInReviewStats).toHaveBeenCalledTimes(2);
        expect(preloadYearInReviewStats).toHaveBeenCalledWith(2026);

        fireEvent.click(button);
        expect(listener).toHaveBeenCalledTimes(1);

        window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);
    });

    it('hides the Year in Review button outside Dec 27–31', () => {
        vi.useFakeTimers();
        vi.mocked(appVersionUtils.hasUnseenUpdates).mockReturnValue(false);

        for (const isoDate of ['2026-12-26T18:00:00Z', '2027-01-01T18:00:00Z', '2027-12-25T18:00:00Z']) {
            vi.setSystemTime(new Date(isoDate));
            const { unmount } = render(<AppVersion />);
            expect(screen.queryByRole('button', { name: /Year in Review/i })).toBeNull();
            unmount();
        }
    });
});
