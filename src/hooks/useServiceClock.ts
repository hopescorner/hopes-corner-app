'use client';

import { useEffect, useState } from 'react';
import { todayPacificDateString } from '@/lib/utils/date';

/** One clock per mounted service section, refreshed only while the page is visible. */
export function useServiceClock() {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const refresh = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
        const timer = window.setInterval(refresh, 60_000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    return now;
}

/**
 * Tracks the current Pacific service date (YYYY-MM-DD) without re-rendering
 * on ticks where the calendar date has not changed. Updates automatically
 * across Pacific midnight and when returning to a hidden tab.
 */
export function usePacificServiceDate(): string {
    const [todayIso, setTodayIso] = useState(() => todayPacificDateString());
    useEffect(() => {
        const syncDate = () => {
            if (document.visibilityState !== 'visible') return;
            const next = todayPacificDateString();
            setTodayIso((prev) => (prev === next ? prev : next));
        };
        const timer = window.setInterval(syncDate, 60_000);
        document.addEventListener('visibilitychange', syncDate);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', syncDate);
        };
    }, []);
    return todayIso;
}

const SLOT_CLOCK_STEP_MS = 5 * 60_000;
const slotClockNow = () => Math.floor(Date.now() / SLOT_CLOCK_STEP_MS) * SLOT_CLOCK_STEP_MS;

/**
 * Current time in 5-minute steps, for deciding which slots have passed.
 * Slots start on 5-minute marks, so finer ticks would only cause re-renders.
 */
export function useSlotClock(): number {
    const [now, setNow] = useState(slotClockNow);
    useEffect(() => {
        const refresh = () => { if (document.visibilityState === 'visible') setNow(slotClockNow()); };
        const timer = window.setInterval(refresh, 30_000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    return now;
}
