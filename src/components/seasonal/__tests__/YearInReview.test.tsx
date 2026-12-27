import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YearInReview } from '../YearInReview';
import { getYearInReviewDetails, openYearInReview } from '@/lib/seasonal';
import type { YearInReviewStats } from '@/types/yearInReview';

let mockPacificDate = '2026-12-28';

vi.mock('@/lib/utils/date', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/utils/date')>();
    return {
        ...actual,
        todayPacificDateString: () => mockPacificDate,
    };
});

const sampleStats: YearInReviewStats = {
    year: 2026,
    startDate: '2026-01-01',
    endDate: '2026-12-28',
    mealsServed: 45210,
    showersGiven: 8910,
    laundryLoads: 5432,
    bikesRepaired: 678,
    holidayToys: 2340,
    holidayFamilies: 512,
    holidayGiftCards: 890,
};

const storageKeyForYear = (year: number) => getYearInReviewDetails(`${year}-12-28`)!.storageKey;

function jsonResponse(body: unknown, status = 200) {
    return Promise.resolve(new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    }));
}

describe('YearInReview', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        mockPacificDate = '2026-12-28';
        window.localStorage.clear();
        fetchMock.mockReset().mockImplementation(() => jsonResponse(sampleStats));
        vi.stubGlobal('fetch', fetchMock);
        window.matchMedia = vi.fn().mockReturnValue({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        window.localStorage.clear();
    });

    it('renders nothing outside the Dec 27–31 window', () => {
        mockPacificDate = '2026-12-26';
        const { container } = render(<YearInReview />);
        expect(container.querySelector('dialog')).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();

        mockPacificDate = '2027-01-01';
        const second = render(<YearInReview />);
        expect(second.container.querySelector('dialog')).toBeNull();
    });

    it('auto-opens during the window, loads stats from the API, and formats all totals', async () => {
        render(<YearInReview />);

        expect(screen.getByText('2026 Year in Review')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'A year of showing up, together' })).toBeInTheDocument();

        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(screen.getByTestId('yir-value-showersGiven')).toHaveTextContent('8,910');
        expect(screen.getByTestId('yir-value-laundryLoads')).toHaveTextContent('5,432');
        expect(screen.getByTestId('yir-value-bikesRepaired')).toHaveTextContent('678');
        expect(screen.getByTestId('yir-value-holidayToys')).toHaveTextContent('2,340');
        expect(screen.getByTestId('yir-value-holidayFamilies')).toHaveTextContent('512');
        expect(screen.getByText('Plus 890 holiday gift cards handed out')).toBeInTheDocument();
        expect(screen.getByText(/Jan 1 – Dec 28, 2026/)).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/year-in-review',
            expect.objectContaining({ cache: 'no-store' }),
        );
    });

    it('marks seen per year when closed and stays closed for that year, not the next', async () => {
        const { unmount } = render(<YearInReview />);
        await screen.findByTestId('yir-value-mealsServed');

        fireEvent.click(screen.getByRole('button', { name: 'Close year in review' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(window.localStorage.getItem(storageKeyForYear(2026))).toBe('seen');
        unmount();

        render(<YearInReview />);
        expect(screen.queryByRole('dialog')).toBeNull();

        act(() => {
            openYearInReview();
        });
        expect(screen.getByRole('heading', { name: 'A year of showing up, together' })).toBeInTheDocument();

        // Next year's window has its own seen key and auto-opens fresh.
        unmount();
        mockPacificDate = '2027-12-28';
        fetchMock.mockImplementation(() => jsonResponse({ ...sampleStats, year: 2027, endDate: '2027-12-28', mealsServed: 99999 }));
        render(<YearInReview />);
        expect(screen.getByText('2027 Year in Review')).toBeInTheDocument();
        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('99,999');
    });

    it('shows an error state with a working retry button when the API fails', async () => {
        fetchMock.mockImplementationOnce(() => jsonResponse({ error: 'fail' }, 500));
        render(<YearInReview />);

        expect(await screen.findByRole('alert')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});