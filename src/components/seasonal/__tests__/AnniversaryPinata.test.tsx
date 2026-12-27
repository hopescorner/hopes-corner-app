import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnniversaryPinata } from '../AnniversaryPinata';
import { getAnniversaryForYear, openAnniversaryPinata } from '@/lib/seasonal';

const storageKeyForYear = (year: number) => getAnniversaryForYear(year)!.storageKey;

describe('AnniversaryPinata', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        window.localStorage.clear();
        window.matchMedia = vi.fn().mockReturnValue({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        window.localStorage.clear();
    });

    it('renders nothing outside the anniversary window', () => {
        vi.setSystemTime(new Date('2027-01-18T18:00:00Z'));
        const { container } = render(<AnniversaryPinata />);
        expect(container.querySelector('dialog')).toBeNull();
    });

    it('auto-opens during the anniversary window when unseen', () => {
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        render(<AnniversaryPinata />);
        expect(screen.getByText('Jan 21 • 1st Anniversary')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'We are celebrating turning one!' })).toBeInTheDocument();
        expect(screen.getByTestId('pinata-target')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '0 of 3 hits landed');
    });

    it('breaks open after 3 hits, bursts candies, marks storage seen, and closes via the close button', () => {
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        const { container } = render(<AnniversaryPinata />);

        const target = screen.getByTestId('pinata-target');
        fireEvent.click(target);
        expect(screen.getByTestId('pinata-target')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '1 of 3 hits landed');
        expect(screen.getByText('WHACK!')).toBeInTheDocument();

        fireEvent.click(target);
        expect(screen.getByTestId('pinata-target')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '2 of 3 hits landed');
        expect(screen.getByText('CRACK!')).toBeInTheDocument();

        fireEvent.click(target);
        expect(screen.queryByTestId('pinata-target')).toBeNull();
        expect(screen.getByTestId('pinata-broken')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-candy-burst')).toBeInTheDocument();
        expect(window.localStorage.getItem(storageKeyForYear(2027))).toBe('seen');

        expect(screen.queryByRole('button', { name: /Toss More Candies/i })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Celebrate!' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
        expect(screen.queryByTestId('pinata-hit-meter')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Close anniversary celebration' }));
        expect(container.querySelector('dialog')).toBeNull();
    });

    it('stays closed when already seen, and re-opens fresh on replay event', () => {
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        window.localStorage.setItem(storageKeyForYear(2027), 'seen');

        const { container } = render(<AnniversaryPinata />);
        expect(container.querySelector('dialog')).toBeNull();

        act(() => {
            openAnniversaryPinata();
        });

        expect(screen.getByText('Jan 21 • 1st Anniversary')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'We are celebrating turning one!' })).toBeInTheDocument();
        expect(screen.getByTestId('pinata-target')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '0 of 3 hits landed');
    });

    it('marks seen and hides the dialog when dismissed via close button', () => {
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        const { container } = render(<AnniversaryPinata />);

        fireEvent.click(screen.getByRole('button', { name: 'Close anniversary celebration' }));
        expect(window.localStorage.getItem(storageKeyForYear(2027))).toBe('seen');
        expect(container.querySelector('dialog')).toBeNull();
    });

    it('breaks cleanly under prefers-reduced-motion', () => {
        vi.setSystemTime(new Date('2027-01-21T18:00:00Z'));
        window.matchMedia = vi.fn().mockReturnValue({
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });

        render(<AnniversaryPinata />);
        const target = screen.getByTestId('pinata-target');
        fireEvent.click(target);
        fireEvent.click(target);
        fireEvent.click(target);

        expect(screen.getByTestId('pinata-broken')).toBeInTheDocument();
        expect(screen.getByTestId('pinata-candy-burst')).toBeInTheDocument();
    });

    it.each([
        [2028, '2nd', 'We are celebrating turning 2!', '2 Years!'],
        [2029, '3rd', 'We are celebrating turning 3!', '3 Years!'],
        [2030, '4th', 'We are celebrating turning 4!', '4 Years!'],
    ])('celebrates year %i dynamically with its own seen state', (year, ordinal, heading, yearsLabel) => {
        vi.setSystemTime(new Date(`${year}-01-21T18:00:00Z`));
        window.localStorage.setItem(storageKeyForYear(2027), 'seen');
        window.localStorage.setItem(storageKeyForYear(year - 1), 'seen');

        const { container } = render(<AnniversaryPinata />);

        expect(screen.getByText(`Jan 21 • ${ordinal} Anniversary`)).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
        expect(screen.getByAltText(`Colorful ${ordinal} anniversary fiesta piñata`)).toBeInTheDocument();

        const target = screen.getByTestId('pinata-target');
        fireEvent.click(target);
        fireEvent.click(target);
        fireEvent.click(target);

        expect(screen.getByTestId('pinata-broken')).toBeInTheDocument();
        expect(screen.getByText(yearsLabel)).toBeInTheDocument();
        expect(
            screen.getByText(
                `Happy ${ordinal} Anniversary, Hope's Corner App! ${year - 2026} years of meals, showers, laundry, bikes, and community.`,
            ),
        ).toBeInTheDocument();
        expect(window.localStorage.getItem(storageKeyForYear(year))).toBe('seen');

        fireEvent.click(screen.getByRole('button', { name: 'Close anniversary celebration' }));
        expect(container.querySelector('dialog')).toBeNull();

        act(() => {
            openAnniversaryPinata();
        });
        expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
        expect(screen.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '0 of 3 hits landed');
    });

    it('resets to auto-open fresh when the Pacific date moves into a new anniversary year', () => {
        vi.setSystemTime(new Date('2027-01-20T18:00:00Z'));
        window.localStorage.setItem(storageKeyForYear(2027), 'seen');
        render(<AnniversaryPinata />);
        expect(screen.queryByRole('heading', { name: 'We are celebrating turning one!' })).toBeNull();

        act(() => {
            vi.setSystemTime(new Date('2028-01-21T18:00:00Z'));
            document.dispatchEvent(new Event('visibilitychange'));
        });

        expect(screen.getByRole('heading', { name: 'We are celebrating turning 2!' })).toBeInTheDocument();
    });
});
