import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HolidaySleigh } from '../HolidaySleigh';

describe('HolidaySleigh', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('starts a brief flyby every three minutes', () => {
        const { container } = render(<HolidaySleigh />);
        const sleigh = container.firstElementChild;

        act(() => { vi.advanceTimersByTime(179_999); });
        expect(sleigh).not.toHaveAttribute('data-flying');

        act(() => { vi.advanceTimersByTime(1); });
        expect(sleigh).toHaveAttribute('data-flying', 'true');

        act(() => { vi.advanceTimersByTime(5_000); });
        expect(sleigh).not.toHaveAttribute('data-flying');

        act(() => { vi.advanceTimersByTime(175_000); });
        expect(sleigh).toHaveAttribute('data-flying', 'true');
    });

    it('skips the flyby with reduced motion and hides the decoration from screen readers', () => {
        const query = '(prefers-reduced-motion: reduce)';
        const media = window.matchMedia(query);
        const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true });
        const { container } = render(<HolidaySleigh />);

        act(() => { vi.advanceTimersByTime(180_000); });
        expect(matchMedia).toHaveBeenCalledWith(query);
        expect(container.firstElementChild).not.toHaveAttribute('data-flying');
        expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    });
});
