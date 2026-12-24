import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLogo } from '../AppLogo';

describe('New Year staff logo', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.each([
        ['2027-01-01', false],
        ['2027-01-02', true],
        ['2027-01-03', false],
        ['2027-01-04', true],
        ['2027-01-05', false],
        ['2028-01-02', false],
    ])('uses the Pacific service schedule on %s', (day, active) => {
        vi.setSystemTime(new Date(`${day}T08:00:00-08:00`));
        const { container } = render(<AppLogo staffHeader className="h-10" />);
        act(() => vi.advanceTimersByTime(14_999));
        expect(container.querySelector('svg')).toBeNull();
        act(() => vi.advanceTimersByTime(1));
        expect(!!container.querySelector('svg')).toBe(active);
    });

    it('leaves public logos alone', () => {
        vi.setSystemTime(new Date('2027-01-02T16:00:00Z'));
        const { container } = render(<AppLogo className="h-10" />);
        act(() => vi.advanceTimersByTime(15_000));
        expect(container.querySelector('svg')).toBeNull();
    });

    it('skips a hidden tab and plays at the next five-minute interval', () => {
        vi.setSystemTime(new Date('2027-01-04T16:00:00Z'));
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        const { container } = render(<AppLogo staffHeader className="h-10" />);
        act(() => vi.advanceTimersByTime(15_000));
        expect(container.querySelector('svg')).toBeNull();
        hidden.mockReturnValue(false);
        act(() => vi.advanceTimersByTime(299_999));
        expect(container.querySelector('svg')).toBeNull();
        act(() => vi.advanceTimersByTime(1));
        expect(container.querySelector('svg')).toBeInTheDocument();
        act(() => vi.advanceTimersByTime(4500));
        expect(container.querySelector('svg')).toBeNull();
    });

    it('starts on a tab left open across Pacific midnight', () => {
        vi.setSystemTime(new Date('2027-01-04T07:59:30Z'));
        const { container } = render(<AppLogo staffHeader className="h-10" />);
        act(() => vi.advanceTimersByTime(60_000));
        act(() => vi.advanceTimersByTime(15_000));
        expect(container.querySelector('svg')).toBeInTheDocument();
    });

    it('does not start after service day ends, even before the next date check', () => {
        vi.setSystemTime(new Date('2027-01-03T07:59:50Z'));
        const { container } = render(<AppLogo staffHeader className="h-10" />);
        act(() => vi.advanceTimersByTime(15_000));
        expect(container.querySelector('svg')).toBeNull();
    });
});
