import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YearInReviewHeaderButton } from '../YearInReviewHeaderButton';
import { YEAR_IN_REVIEW_OPEN_EVENT, getYearInReviewClickedStorageKey, openYearInReview } from '@/lib/seasonal';
import { preloadYearInReviewStats } from '@/lib/yearInReviewStats';

let mockPacificDate = '2026-12-28';

vi.mock('@/lib/utils/date', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/utils/date')>();
    return {
        ...actual,
        todayPacificDateString: () => mockPacificDate,
    };
});

vi.mock('@/lib/yearInReviewStats', () => ({
    preloadYearInReviewStats: vi.fn(),
}));

describe('YearInReviewHeaderButton', () => {
    beforeEach(() => {
        mockPacificDate = '2026-12-28';
        window.localStorage.clear();
        vi.mocked(preloadYearInReviewStats).mockClear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        window.localStorage.clear();
    });

    it('renders nothing outside the Dec 27–31 window', () => {
        mockPacificDate = '2026-12-26';
        const { container } = render(<YearInReviewHeaderButton />);
        expect(container.querySelector('button')).toBeNull();
    });

    it('invites a click until clicked this year, then stops animating and opens the recap', () => {
        const listener = vi.fn();
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);

        render(<YearInReviewHeaderButton />);
        const button = screen.getByRole('button', { name: 'Year in Review' });
        expect(button).toHaveAttribute('data-testid', 'year-in-review-header-button');
        expect(button).toHaveAttribute('data-attention', 'true');
        expect(button.textContent).toBe('');
        expect(button.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
        // Visible on phones too (never display:none at any width).
        expect(button).toHaveClass('inline-flex');
        expect(button).not.toHaveClass('hidden');

        fireEvent.click(button);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(window.localStorage.getItem(getYearInReviewClickedStorageKey(2026))).toBe('clicked');
        expect(button).toHaveAttribute('data-attention', 'false');

        window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);
    });

    it('does not animate when already clicked this year', () => {
        window.localStorage.setItem(getYearInReviewClickedStorageKey(2026), 'clicked');

        render(<YearInReviewHeaderButton />);

        expect(screen.getByRole('button', { name: 'Year in Review' })).toHaveAttribute('data-attention', 'false');
    });

    it('stops animating when the recap is opened elsewhere', () => {
        render(<YearInReviewHeaderButton />);
        const button = screen.getByRole('button', { name: 'Year in Review' });
        expect(button).toHaveAttribute('data-attention', 'true');

        act(() => {
            openYearInReview(2026);
        });

        expect(button).toHaveAttribute('data-attention', 'false');
    });

    it('still shows on Jan 5, tracking clicks against the previous year', () => {
        mockPacificDate = '2027-01-05';
        render(<YearInReviewHeaderButton />);
        const button = screen.getByRole('button', { name: 'Year in Review' });
        expect(button).toHaveAttribute('data-attention', 'true');

        fireEvent.click(button);

        expect(window.localStorage.getItem(getYearInReviewClickedStorageKey(2026))).toBe('clicked');
        expect(button).toHaveAttribute('data-attention', 'false');
    });

    it('prefetches stats on hover and focus', () => {
        render(<YearInReviewHeaderButton />);
        const button = screen.getByRole('button', { name: 'Year in Review' });

        fireEvent.mouseEnter(button);
        fireEvent.focus(button);

        expect(preloadYearInReviewStats).toHaveBeenCalledTimes(2);
        expect(preloadYearInReviewStats).toHaveBeenCalledWith(2026);
    });
});