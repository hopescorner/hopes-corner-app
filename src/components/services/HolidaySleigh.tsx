'use client';

import { useEffect, useState } from 'react';
import styles from './HolidaySleigh.module.css';

const FLIGHT_INTERVAL_MS = 3 * 60_000;

export function HolidaySleigh() {
    const [isFlying, setIsFlying] = useState(false);

    useEffect(() => {
        let resetTimer: number | undefined;
        const timer = window.setInterval(() => {
            if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            setIsFlying(true);
            // Let CSS finish the four-second pass before resetting, even if the animation was canceled.
            resetTimer = window.setTimeout(() => setIsFlying(false), 4200);
        }, FLIGHT_INTERVAL_MS);
        return () => {
            window.clearInterval(timer);
            window.clearTimeout(resetTimer);
        };
    }, []);

    return (
        <div
            aria-hidden="true"
            className={styles.track}
            data-flying={isFlying || undefined}
        >
            <div className={styles.sprite} />
        </div>
    );
}
