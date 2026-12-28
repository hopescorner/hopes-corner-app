import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YearInReviewHeaderButton } from '../YearInReviewHeaderButton';
import { YEAR_IN_REVIEW_OPEN_EVENT } from '@/lib/seasonal';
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

    it('opens the recap without storing a click flag', () => {
        const listener = vi.fn();
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);

        render(<YearInReviewHeaderButton />);
        const button = screen.getByRole('button', { name: 'Year in Review' });
        expect(button).toHaveAttribute('data-testid', 'year-in-review-header-button');
        expect(button.textContent).toBe('');
        expect(button.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
        // Visible on phones too (never display:none at any width).
        expect(button).toHaveClass('inline-flex');
        expect(button).not.toHaveClass('hidden');

        fireEvent.click(button);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(window.localStorage.length).toBe(0);
        window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, listener);
    });

    it('still preloads the previous year on Jan 5', () => {
        mockPacificDate = '2027-01-05';
        render(<YearInReviewHeaderButton />);
        fireEvent.focus(screen.getByRole('button', { name: 'Year in Review' }));
        expect(preloadYearInReviewStats).toHaveBeenCalledWith(2026);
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