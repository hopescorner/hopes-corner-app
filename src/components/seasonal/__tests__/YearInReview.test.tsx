import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YearInReview } from '../YearInReview';
import { openYearInReview } from '@/lib/seasonal';
import { clearYearInReviewStatsCache } from '@/lib/yearInReviewStats';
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
    familyMeals: 1234,
    familyHouseholds: 58,
    showersGiven: 8910,
    laundryLoads: 5432,
    bikesRepaired: 678,
    haircutsGiven: 315,
    holidayToys: 2340,
    holidayFamilies: 512,
    holidayGiftCards: 890,
};

function jsonResponse(body: unknown, status = 200) {
    return Promise.resolve(new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    }));
}

function openModal() {
    act(() => {
        openYearInReview();
    });
}

describe('YearInReview', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        mockPacificDate = '2026-12-28';
        clearYearInReviewStatsCache();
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
        clearYearInReviewStatsCache();
        window.localStorage.clear();
    });

    it('never opens on its own in the window and does not fetch until the open event', async () => {
        const { container } = render(<YearInReview />);
        expect(container.querySelector('dialog')).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();

        openModal();

        expect(screen.getByRole('heading', { name: 'A year of showing up, together' })).toBeInTheDocument();
        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('renders nothing and ignores the open event outside the Dec 27–31 window', () => {
        mockPacificDate = '2026-12-26';
        const { container } = render(<YearInReview />);
        openModal();
        expect(container.querySelector('dialog')).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('plays the Services tab icon scenes when stats arrive', async () => {
        render(<YearInReview />);
        openModal();
        expect(await screen.findByTestId('yir-value-mealsServed')).toBeInTheDocument();

        const expectedIcons: Record<string, string> = {
            'yir-icon-mealsServed': 'utensils',
            'yir-icon-showersGiven': 'shower',
            'yir-icon-laundryLoads': 'washer',
            'yir-icon-haircutsGiven': 'scissors',
            'yir-icon-bikesRepaired': 'bike',
            'yir-icon-holidayToys': 'gift',
            'yir-icon-holidayFamilies': 'guest',
        };
        for (const [testId, iconName] of Object.entries(expectedIcons)) {
            const svg = screen.getByTestId(testId);
            expect(svg).toHaveAttribute('data-tab-icon', iconName);
            expect(svg).toHaveClass('tab-icon-active');
        }
    });

    it('formats all totals, reuses cached stats on reopen/remount, and caches per year', async () => {
        const first = render(<YearInReview />);
        openModal();

        expect(screen.getByText('2026 Year in Review')).toBeInTheDocument();
        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(screen.getByTestId('yir-value-familyMeals')).toHaveTextContent('1,234');
        expect(screen.getByTestId('yir-value-familyHouseholds')).toHaveTextContent('58');
        expect(screen.getByText('Family meals are included in Meals served.')).toBeInTheDocument();
        expect(screen.getByTestId('yir-value-showersGiven')).toHaveTextContent('8,910');
        expect(screen.getByTestId('yir-value-laundryLoads')).toHaveTextContent('5,432');
        expect(screen.getByTestId('yir-value-haircutsGiven')).toHaveTextContent('315');
        expect(screen.getByTestId('yir-value-bikesRepaired')).toHaveTextContent('678');
        expect(screen.getByTestId('yir-value-holidayToys')).toHaveTextContent('2,340');
        expect(screen.getByTestId('yir-value-holidayFamilies')).toHaveTextContent('512');
        expect(screen.getByTestId('yir-value-holidayGiftCards')).toHaveTextContent('890');
        expect(screen.getByText(/Jan 1 – Dec 28, 2026/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Close year in review' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        first.unmount();

        // Remount + reopen within the cache window: no second fetch.
        const second = render(<YearInReview />);
        openModal();
        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        second.unmount();

        // A different year has its own cache entry and fetches fresh numbers.
        mockPacificDate = '2027-12-28';
        fetchMock.mockImplementation(() => jsonResponse({ ...sampleStats, year: 2027, endDate: '2027-12-28', mealsServed: 99999 }));
        const third = render(<YearInReview />);
        openModal();
        expect(screen.getByText('2027 Year in Review')).toBeInTheDocument();
        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('99,999');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        third.unmount();
    });

    it('shows an error state with a working retry button when the API fails', async () => {
        fetchMock.mockImplementationOnce(() => jsonResponse({ error: 'fail' }, 500));
        render(<YearInReview />);
        openModal();

        expect(await screen.findByRole('alert')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByTestId('yir-value-mealsServed')).toHaveTextContent('45,210');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});