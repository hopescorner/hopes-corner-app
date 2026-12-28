'use client';

import { useCallback, useSyncExternalStore } from 'react';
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

function Firework() {
    return (
        <g className={styles.burst}>
            <path stroke="currentColor" strokeWidth="2" d="M0-5V-10 M5 0H10 M-5 0H-10 M0 5V9 M3.5-3.5l3-3 M-3.5-3.5l-3-3 M3.5 3.5l3 3 M-3.5 3.5l-3 3" />
            <path fill="#fff9db" d="M0-4 1-1 4 0 1 1 0 4-1 1-4 0-1-1Z" />
        </g>
    );
}

// Keep the fireworks still once this year's recap has been opened.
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
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-indigo-950 ring-2 ring-inset ring-amber-300 transition-colors hover:bg-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        >
            <svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40" fill="none" strokeLinecap="round">
                <path d="M17 34Q12 27 15 19" stroke="#ffcf61" strokeWidth="1.6" strokeDasharray="1 3" />
                <path d="M21 35Q22 29 27 25" stroke="#ff9bb3" strokeWidth="1.6" strokeDasharray="1 3" />
                <g transform="translate(16 15)" color="#ffcf61"><Firework /></g>
                <g transform="translate(28 22) scale(.72)" color="#ff9bb3" className={styles.secondary}><Firework /></g>
                <path fill="#8affef" d="M27 6l1 3 3 1-3 1-1 3-1-3-3-1 3-1ZM8 22l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" />
            </svg>
        </button>
    );
}
