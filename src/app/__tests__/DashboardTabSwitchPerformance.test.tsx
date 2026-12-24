import React, { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const {
    mounts,
    unmounts,
    dynamicComponentNames,
    dynamicState,
    warmDashboardReportCache,
} = vi.hoisted(() => ({
    mounts: {} as Record<string, number>,
    unmounts: {} as Record<string, number>,
    dynamicComponentNames: [
        'AnalyticsSection',
        'DashboardComparisonSection',
        'DataExportSection',
        'MealReport',
        'MonthlySummaryReport',
        'MonthlyReportGenerator',
        'HolidayReport',
    ],
    dynamicState: { index: 0 },
    warmDashboardReportCache: vi.fn(),
}));

vi.mock('next/dynamic', () => ({
    default: () => {
        const componentName = dynamicComponentNames[dynamicState.index] ?? `Dynamic${dynamicState.index}`;
        dynamicState.index += 1;
        const MockDynamicComponent = () => {
            useEffect(() => {
                mounts[componentName] = (mounts[componentName] ?? 0) + 1;
                return () => {
                    unmounts[componentName] = (unmounts[componentName] ?? 0) + 1;
                };
            }, []);
            return <div data-testid={`dynamic:${componentName}`}>{componentName}</div>;
        };
        return MockDynamicComponent;
    },
}));

// The dashboard also imports these tabs directly to preload them. Keep the
// mount assertions independent of how long Vitest takes to compile each report.
vi.mock('@/components/admin/reports/MonthlyReportGenerator', () => ({}));
vi.mock('@/components/admin/reports/MealReport', () => ({}));
vi.mock('@/components/admin/reports/MonthlySummaryReport', () => ({}));
vi.mock('@/components/admin/reports/HolidayReport', () => ({}));
vi.mock('@/components/admin/DataExportSection', () => ({}));

vi.mock('framer-motion', () => ({
    motion: {
        div: ({ children, initial: _initial, animate: _animate, transition: _transition, ...rest }: React.HTMLAttributes<HTMLDivElement> & { initial?: unknown; animate?: unknown; transition?: unknown }) => <div {...rest}>{children}</div>,
        span: ({ children, initial: _initial, animate: _animate, transition: _transition, ...rest }: React.HTMLAttributes<HTMLSpanElement> & { initial?: unknown; animate?: unknown; transition?: unknown }) => <span {...rest}>{children}</span>,
    },
}));

vi.mock('@/hooks/useReducedMotion', () => ({
    useReducedMotion: () => true,
}));

const loadSettings = vi.fn();
const ensureMealsLoaded = vi.fn(async () => undefined);
const ensureServicesLoaded = vi.fn(async () => undefined);
const ensureGuestsLoaded = vi.fn(async () => undefined);
const ensureDonationsLoaded = vi.fn(async () => undefined);
const ensureHolidayLoaded = vi.fn(async () => undefined);

const mealStoreState = {
    mealRecords: [],
    extraMealRecords: [],
    rvMealRecords: [],
    dayWorkerMealRecords: [],
    shelterMealRecords: [],
    unitedEffortMealRecords: [],
    lunchBagRecords: [],
};

const serviceStoreState = {
    showerRecords: [],
    laundryRecords: [],
    bicycleRecords: [],
    haircutRecords: [],
};

const guestsStoreState = {
    guests: [],
};

const donationsStoreState = {
    donationRecords: [{ id: 'don-1', weightLbs: 10, dateKey: '2026-12-01' }],
};

vi.mock('@/stores/useSettingsStore', () => ({
    useSettingsStore: () => ({ loadSettings }),
}));

vi.mock('@/stores/useMealsStore', () => ({
    useMealsStore: Object.assign(
        (selector: (state: { ensureLoaded: typeof ensureMealsLoaded }) => unknown) =>
            selector({ ensureLoaded: ensureMealsLoaded }),
        {
            getState: () => mealStoreState,
        },
    ),
}));

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: Object.assign(
        (selector: (state: { ensureLoaded: typeof ensureServicesLoaded }) => unknown) =>
            selector({ ensureLoaded: ensureServicesLoaded }),
        {
            getState: () => serviceStoreState,
        },
    ),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: Object.assign(
        (selector: (state: { ensureLoaded: typeof ensureGuestsLoaded }) => unknown) =>
            selector({ ensureLoaded: ensureGuestsLoaded }),
        {
            getState: () => guestsStoreState,
        },
    ),
}));

vi.mock('@/stores/useDonationsStore', () => ({
    useDonationsStore: Object.assign(
        (selector: (state: { ensureLoaded: typeof ensureDonationsLoaded }) => unknown) =>
            selector({ ensureLoaded: ensureDonationsLoaded }),
        {
            getState: () => donationsStoreState,
        },
    ),
}));

vi.mock('@/stores/useHolidayStore', () => ({
    useHolidayStore: (selector: (state: { ensureLoaded: typeof ensureHolidayLoaded }) => unknown) =>
        selector({ ensureLoaded: ensureHolidayLoaded }),
}));

vi.mock('@/lib/utils/dashboardReportCache', () => ({
    warmDashboardReportCache,
}));

import DashboardPage from '../(protected)/dashboard/page';

describe('Dashboard tab switching performance', () => {
    beforeEach(() => {
        Object.keys(mounts).forEach((key) => delete mounts[key]);
        Object.keys(unmounts).forEach((key) => delete unmounts[key]);
        loadSettings.mockClear();
        ensureMealsLoaded.mockClear();
        ensureServicesLoaded.mockClear();
        ensureGuestsLoaded.mockClear();
        ensureDonationsLoaded.mockClear();
        ensureHolidayLoaded.mockClear();
        warmDashboardReportCache.mockClear();
    });

    it('keeps previously opened report tabs mounted when switching between report views', async () => {
        render(<DashboardPage />);

        fireEvent.click(screen.getByTestId('dashboard-tab-monthly-report-desktop'));
        expect(screen.getByRole('status')).toHaveTextContent(`Preparing ${new Date().getFullYear()} Report Data`);

        await waitFor(() => expect(screen.getByTestId('dynamic:MonthlyReportGenerator')).toBeDefined());

        expect(screen.queryByRole('status')).toBeNull();
        fireEvent.click(screen.getByTestId('dashboard-tab-meal-report-desktop'));

        await waitFor(() => expect(screen.getByTestId('dynamic:MealReport')).toBeDefined());

        fireEvent.click(screen.getByTestId('dashboard-tab-monthly-report-desktop'));

        await waitFor(() => expect(screen.getByTestId('dynamic:MonthlyReportGenerator')).toBeDefined());

        expect(mounts.MonthlyReportGenerator).toBe(1);
        expect(unmounts.MonthlyReportGenerator ?? 0).toBe(0);
        expect(mounts.MealReport).toBe(1);
        expect(unmounts.MealReport ?? 0).toBe(0);
    });

    it('warms the report cache while preloading report years', async () => {
        const idleCallbacks: Array<() => void> = [];
        vi.stubGlobal('requestIdleCallback', vi.fn((callback: IdleRequestCallback) => {
            idleCallbacks.push(() => callback({ didTimeout: false, timeRemaining: () => 20 }));
            return idleCallbacks.length;
        }));
        vi.stubGlobal('cancelIdleCallback', vi.fn());

        render(<DashboardPage />);

        await waitFor(() => expect(loadSettings).toHaveBeenCalled());

        expect(ensureMealsLoaded).not.toHaveBeenCalledWith(expect.objectContaining({ force: true }));
        expect(ensureDonationsLoaded).toHaveBeenCalledTimes(1);
        expect(ensureHolidayLoaded).toHaveBeenCalledTimes(1);
        expect(warmDashboardReportCache).not.toHaveBeenCalled();

        idleCallbacks.forEach((callback) => callback());

        await waitFor(() => expect(ensureMealsLoaded).toHaveBeenCalledWith(expect.objectContaining({ force: true })));
        await waitFor(() => expect(ensureDonationsLoaded).toHaveBeenCalledWith(expect.objectContaining({ force: true })));
        await waitFor(() => expect(warmDashboardReportCache).toHaveBeenCalledWith(expect.objectContaining({
            donationRecords: donationsStoreState.donationRecords,
        })));

        vi.unstubAllGlobals();
    });
});
