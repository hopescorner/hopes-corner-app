'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { Sparkles } from 'lucide-react';
import {
    YEAR_IN_REVIEW_OPEN_EVENT,
    getYearInReviewClickedStorageKey,
    getYearInReviewDetails,
    openYearInReview,
    subscribeToPacificDate,
} from '@/lib/seasonal';
import { preloadYearInReviewStats } from '@/lib/yearInReviewStats';
import { todayPacificDateString } from '@/lib/utils/date';
import styles from './YearInReviewHeaderButton.module.css';

/**
 * Header entry point for the year-end recap, beside the role pill.
 * Icon-only on small screens, labeled pill on large ones. Until it has
 * been clicked this year it gently pulses to invite a look.
 */
export function YearInReviewHeaderButton() {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const details = getYearInReviewDetails(date);
    const storageKey = details ? getYearInReviewClickedStorageKey(details.year) : null;

    const subscribeClicked = useCallback((notify: () => void) => {
        if (!storageKey) return () => {};
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === storageKey) notify();
        };
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, notify);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, notify);
            window.removeEventListener('storage', onStorage);
        };
    }, [storageKey]);

    const readClicked = useCallback(() => {
        if (!storageKey) return true;
        try {
            return window.localStorage.getItem(storageKey) === 'clicked';
        } catch {
            return false;
        }
    }, [storageKey]);

    // Server snapshot assumes clicked so there is no animation flash before hydration.
    const hasClicked = useSyncExternalStore(subscribeClicked, readClicked, () => true);

    if (!details) return null;

    const handleClick = () => {
        openYearInReview(details.year);
    };

    return (
        <button
            type="button"
            data-testid="year-in-review-header-button"
            data-attention={!hasClicked ? 'true' : 'false'}
            onClick={handleClick}
            onMouseEnter={() => preloadYearInReviewStats(details.year)}
            onFocus={() => preloadYearInReviewStats(details.year)}
            aria-label="Year in Review"
            className={`relative inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-amber-400 px-2 text-sm font-bold whitespace-nowrap text-amber-950 transition-colors hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 lg:px-4 ${!hasClicked ? styles.attention : ''}`}
        >
            <Sparkles
                size={16}
                aria-hidden="true"
                className={!hasClicked ? styles.attentionIcon : undefined}
            />
            <span className="sr-only lg:not-sr-only">Year in Review</span>
        </button>
    );
}