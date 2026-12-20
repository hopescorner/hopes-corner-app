import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    HOLIDAY_STATUS_FILTER_STORAGE_KEY,
    readHolidayStatusFilter,
    saveHolidayStatusFilter,
    subscribeHolidayStatusFilter,
} from '../rosterStatusFilterPreference';

describe('rosterStatusFilterPreference', () => {
    beforeEach(() => {
        window.localStorage.clear();
        saveHolidayStatusFilter('registered');
    });

    it('defaults to registered when storage is empty or invalid', () => {
        expect(readHolidayStatusFilter()).toBe('registered');
        window.localStorage.setItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY, 'unknown');
        expect(readHolidayStatusFilter()).toBe('registered');
    });

    it('saves and reads all valid status filters', () => {
        for (const filter of ['all', 'checked_in', 'completed', 'registered'] as const) {
            saveHolidayStatusFilter(filter);
            expect(window.localStorage.getItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY)).toBe(filter);
            expect(readHolidayStatusFilter()).toBe(filter);
        }
    });

    it('notifies subscribers on save and storage events', () => {
        const listener = vi.fn();
        const unsubscribe = subscribeHolidayStatusFilter(listener);

        saveHolidayStatusFilter('checked_in');
        expect(listener).toHaveBeenCalledTimes(1);

        window.dispatchEvent(new Event('storage'));
        expect(listener).toHaveBeenCalledTimes(2);

        unsubscribe();
        saveHolidayStatusFilter('all');
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('falls back to in-memory preference when localStorage throws', () => {
        const getSpy = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        try {
            saveHolidayStatusFilter('checked_in');
            expect(readHolidayStatusFilter()).toBe('checked_in');
            saveHolidayStatusFilter('all');
            expect(readHolidayStatusFilter()).toBe('all');
        } finally {
            getSpy.mockRestore();
            setSpy.mockRestore();
        }
    });
});
