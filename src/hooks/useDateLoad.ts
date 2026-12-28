import { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useServicesStore } from '@/stores/useServicesStore';

interface DateLoadOptions {
    selectedDate: string;
    isToday: boolean;
    /** The store's windowed load has finished, whether it worked or not. */
    isSettled: boolean;
    loadedSince: string | null;
    loadedDates: string[];
    loadDate: (serviceDate: string) => Promise<void>;
    /** When this changes, an individually loaded date is fetched again without showing a loading state. */
    refreshKey?: string;
}

/**
 * Stores only hold a recent window of records. Fetch any other day when it is
 * opened, so a day that was never loaded cannot look like a day with no records.
 */
export function useDateLoad({ selectedDate, isToday, isSettled, loadedSince, loadedDates, loadDate, refreshKey }: DateLoadOptions) {
    const [failedDate, setFailedDate] = useState<string | null>(null);
    const isInWindow = Boolean(loadedSince && selectedDate > loadedSince);
    const isLoaded = isInWindow || Boolean(loadedDates?.includes(selectedDate));
    const needsLoad = isSettled && !isLoaded;
    const hasFailed = needsLoad && failedDate === selectedDate;

    useEffect(() => {
        if (!needsLoad || hasFailed) return;
        let isCurrent = true;
        loadDate(selectedDate).catch((error) => {
            console.error('Failed to load records for date:', error);
            if (isCurrent) setFailedDate(selectedDate);
        });
        return () => { isCurrent = false; };
    }, [needsLoad, hasFailed, selectedDate, loadDate]);

    // Periodic reloads only cover the window, so refresh an older day alongside them.
    const lastRefreshKey = useRef(refreshKey);
    useEffect(() => {
        if (lastRefreshKey.current === refreshKey) return;
        lastRefreshKey.current = refreshKey;
        if (!isLoaded || isInWindow) return;
        loadDate(selectedDate).catch((error) => console.error('Failed to refresh records for date:', error));
    }, [refreshKey, isLoaded, isInWindow, selectedDate, loadDate]);

    const status: 'ready' | 'loading' | 'failed' = hasFailed
        ? 'failed'
        : needsLoad || (!isToday && !isLoaded) ? 'loading' : 'ready';
    const retry = useCallback(() => setFailedDate(null), []);
    return { status, isReady: status === 'ready', retry };
}

/** Date loading for tabs backed by the services store. */
export function useServicesDateLoad(selectedDate: string, today: string) {
    const { isLoaded, loadError, loadedSince, loadedDates, loadDate, lastLoadedAt } = useServicesStore(useShallow((s) => ({
        isLoaded: s.isLoaded,
        loadError: s.loadError,
        loadedSince: s.loadedSince,
        loadedDates: s.loadedDates,
        loadDate: s.loadDate,
        lastLoadedAt: s.lastLoadedAt,
    })));
    const isToday = selectedDate === today;
    return useDateLoad({
        selectedDate,
        isToday,
        // The Services page already reports a failed load of today's bookings.
        isSettled: !isToday && Boolean(isLoaded || loadError),
        loadedSince,
        loadedDates,
        loadDate,
        refreshKey: lastLoadedAt,
    });
}
