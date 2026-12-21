import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWeeklyLaundryLimit } from '../useWeeklyLaundryLimit';

const query = vi.hoisted(() => ({ select: vi.fn(), gte: vi.fn(), lt: vi.fn(), neq: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: () => query }) }));

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T09:00:00-08:00')); // Wednesday
    query.select.mockReturnValue(query);
    query.gte.mockReturnValue(query);
    query.lt.mockReturnValue(query);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const loads = (...rows: [string, string][]) => ({ data: rows.map(([guest_id, status]) => ({ guest_id, status })), error: null });

describe('useWeeklyLaundryLimit', () => {
    it('marks guests with two loads on other days of this week, ignoring voided ones', async () => {
        query.neq.mockResolvedValue(loads(['g1', 'done'], ['g1', 'offsite_picked_up'], ['g2', 'done'], ['g2', 'cancelled'], ['g3', 'waitlisted'], ['g3', 'no_show']));
        const { result } = renderHook(() => useWeeklyLaundryLimit());
        await waitFor(() => expect([...result.current]).toEqual(['g1']));
        expect(query.gte).toHaveBeenCalledWith('scheduled_for', '2026-12-21');
        expect(query.lt).toHaveBeenCalledWith('scheduled_for', '2026-12-28');
        expect(query.neq).toHaveBeenCalledWith('scheduled_for', '2026-12-23');
    });
    it('keeps the last known limits when a refresh fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        query.neq.mockResolvedValueOnce(loads(['g1', 'done'], ['g1', 'done'])).mockResolvedValueOnce({ data: null, error: new Error('offline') });
        const { result } = renderHook(() => useWeeklyLaundryLimit());
        await waitFor(() => expect(result.current.has('g1')).toBe(true));
        document.dispatchEvent(new Event('visibilitychange'));
        await waitFor(() => expect(warn).toHaveBeenCalled());
        expect(result.current.has('g1')).toBe(true);
    });
});
