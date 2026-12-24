import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { LaundryRecord } from '@/stores/useServicesStore';
import {
    SWIMLANE_ANIMATION_MS,
    buildLaundryLaneSnapshot,
    detectActiveLaundryLanes,
    getLaundryLaneKey,
    useLaundrySwimlaneActivity,
} from '../useLaundrySwimlaneActivity';

const makeRecord = (overrides: Partial<LaundryRecord> = {}): LaundryRecord => ({
    id: 'l1',
    guestId: 'g1',
    time: '09:00',
    laundryType: 'onsite',
    status: 'waiting',
    bagNumber: '12',
    date: '2026-12-24',
    dateKey: '2026-12-24',
    createdAt: '2026-12-24T17:00:00Z',
    lastUpdated: '2026-12-24T17:00:00Z',
    ...overrides,
} as LaundryRecord);

describe('useLaundrySwimlaneActivity helpers', () => {
    it('maps offsite waiting records to offsite:pending', () => {
        expect(getLaundryLaneKey({ laundryType: 'offsite', status: 'waiting' })).toBe('offsite:pending');
        expect(getLaundryLaneKey({ laundryType: 'offsite', status: 'transported' })).toBe('offsite:transported');
        expect(getLaundryLaneKey({ laundryType: 'onsite', status: 'washer' })).toBe('onsite:washer');
        expect(getLaundryLaneKey({ laundryType: undefined, status: 'waiting' })).toBe('onsite:waiting');
    });

    it('detects added, moved, updated, cancelled, and deleted records', () => {
        const base = buildLaundryLaneSnapshot([
            makeRecord({ id: 'a', status: 'waiting', bagNumber: '1' }),
            makeRecord({ id: 'b', status: 'washer', bagNumber: '2' }),
            makeRecord({ id: 'c', status: 'dryer', bagNumber: '3' }),
            makeRecord({ id: 'd', status: 'waiting', bagNumber: '4' }),
            makeRecord({ id: 'e', status: 'done', bagNumber: '5' }),
        ]);

        const unchanged = buildLaundryLaneSnapshot([
            makeRecord({ id: 'a', status: 'waiting', bagNumber: '1' }),
            makeRecord({ id: 'b', status: 'washer', bagNumber: '2' }),
            makeRecord({ id: 'c', status: 'dryer', bagNumber: '3' }),
            makeRecord({ id: 'd', status: 'waiting', bagNumber: '4' }),
            makeRecord({ id: 'e', status: 'done', bagNumber: '5' }),
        ]);
        expect(detectActiveLaundryLanes(base, unchanged)).toEqual([]);

        const next = buildLaundryLaneSnapshot([
            makeRecord({ id: 'a', status: 'washer', bagNumber: '1' }),
            makeRecord({ id: 'b', status: 'washer', bagNumber: '22' }),
            makeRecord({ id: 'c', status: 'cancelled', bagNumber: '3' }),
            makeRecord({ id: 'e', status: 'done', bagNumber: '5' }),
            makeRecord({ id: 'f', laundryType: 'offsite', status: 'waiting', bagNumber: '6' }),
        ]);

        const lanes = new Set(detectActiveLaundryLanes(base, next));
        expect(lanes).toEqual(new Set(['onsite:washer', 'onsite:dryer', 'onsite:waiting', 'offsite:pending']));
    });
});

describe('useLaundrySwimlaneActivity', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('stays idle on initial mount, initial load completion, and date change', () => {
        const day1 = [makeRecord({ id: 'l1', status: 'waiting' })];
        const day2 = [makeRecord({ id: 'l2', status: 'washer', date: '2026-12-23', dateKey: '2026-12-23' })];

        const { result, rerender } = renderHook(
            ({ records, selectedDate, isLoaded }) => useLaundrySwimlaneActivity(records, selectedDate, isLoaded),
            { initialProps: { records: [], selectedDate: '2026-12-24', isLoaded: false } },
        );
        expect(result.current).toEqual({});

        rerender({ records: day1, selectedDate: '2026-12-24', isLoaded: true });
        expect(result.current).toEqual({});

        rerender({ records: [makeRecord({ id: 'l1', status: 'washer' })], selectedDate: '2026-12-24', isLoaded: true });
        expect(result.current['onsite:washer']).toEqual({ active: true, pulse: 1 });

        rerender({ records: day2, selectedDate: '2026-12-23', isLoaded: true });
        expect(result.current).toEqual({});
    });

    it('increments pulse on repeated activity and clears active after duration without changing pulse', () => {
        const { result, rerender } = renderHook(
            ({ records }) => useLaundrySwimlaneActivity(records, '2026-12-24', true),
            { initialProps: { records: [makeRecord({ id: 'l1', status: 'waiting', bagNumber: '1' })] } },
        );
        expect(result.current).toEqual({});

        rerender({ records: [makeRecord({ id: 'l1', status: 'washer', bagNumber: '1' })] });
        expect(result.current['onsite:washer']).toEqual({ active: true, pulse: 1 });

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(result.current['onsite:washer'].active).toBe(true);

        rerender({ records: [makeRecord({ id: 'l1', status: 'washer', bagNumber: '99' })] });
        expect(result.current['onsite:washer']).toEqual({ active: true, pulse: 2 });

        act(() => {
            vi.advanceTimersByTime(SWIMLANE_ANIMATION_MS - 1);
        });
        expect(result.current['onsite:washer']).toEqual({ active: true, pulse: 2 });

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(result.current['onsite:washer']).toEqual({ active: false, pulse: 2 });
    });

    it('clears pending timers cleanly on unmount', () => {
        const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
        const { rerender, unmount } = renderHook(
            ({ records }) => useLaundrySwimlaneActivity(records, '2026-12-24', true),
            { initialProps: { records: [makeRecord({ id: 'l1', status: 'waiting' })] } },
        );

        rerender({ records: [makeRecord({ id: 'l1', status: 'washer' })] });
        clearSpy.mockClear();
        unmount();
        expect(clearSpy).toHaveBeenCalledTimes(1);
        clearSpy.mockRestore();
    });
});
