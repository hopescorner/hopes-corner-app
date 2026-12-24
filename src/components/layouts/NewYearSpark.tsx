'use client';

import { useEffect, useState } from 'react';
import { isNewYearServiceDay } from '@/lib/seasonal';
import styles from './NewYearSpark.module.css';

const FIRST_PASS_MS = 15_000;
const REPEAT_MS = 5 * 60_000;

function Firework({ x, color }: { x: number; color: string }) {
    return (
        <g transform={`translate(${x} 52)`} className={styles.firework}>
            <path stroke={color} strokeWidth="2" strokeDasharray="12" className={styles.rays}
                d="M0 0V-10M0 0V10M0 0H-10M0 0H10M0 0l7 7M0 0l-7-7M0 0l-7 7M0 0l7-7" />
            <path fill="#fff6bd" className={styles.glint} d="M0-8Q1-1 7 0Q1 1 0 8Q-1 1-7 0Q-1-1 0-8" />
        </g>
    );
}

export function NewYearSpark() {
    const [playing, setPlaying] = useState(false);
    useEffect(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let stopTimer: number | undefined;
        const play = () => {
            // Recheck the date in case the logo's minute clock hasn't ticked since midnight.
            if (!isNewYearServiceDay()) return;
            nextTimer = window.setTimeout(play, REPEAT_MS);
            if (document.hidden || reducedMotion.matches) return;
            setPlaying(true);
            stopTimer = window.setTimeout(() => setPlaying(false), 4500);
        };
        let nextTimer = window.setTimeout(play, FIRST_PASS_MS);
        return () => {
            window.clearTimeout(nextTimer);
            window.clearTimeout(stopTimer);
        };
    }, []);

    if (!playing) return null;
    return (
        <svg aria-hidden="true" focusable="false" viewBox="0 0 112 68" className={styles.scene}
            fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Keep both lines of the wordmark visible. Only the small tagline changes. */}
            <rect className={styles.backdrop} x="6" y="39" width="100" height="27" fill="var(--color-green-950)" />
            <path className={styles.trail} d="M13 52L56 58L99 52" pathLength="100" stroke="#ffc857" strokeWidth="2" />
            <path className={styles.star} fill="#fff4ab" d="M0-8L2-2L8 0L2 2L0 8L-2 2L-8 0L-2-2Z" />
            <g className={styles.year} stroke="#ffda68" strokeWidth="4">
                <path d="M25 50C25 43 36 43 36 50Q36 54 25 62H36" />
                <rect x="41.5" y="45" width="13" height="17" rx="6.5" />
                <path d="M60 50C60 43 71 43 71 50Q71 54 60 62H71" />
                <path d="M76 45H87L78 62" />
            </g>
            <path className={styles.heart} fill="#ff928e" d="M48 57C39 51 46 48 48 52C50 48 57 51 48 57Z" />
            <Firework x={99} color="#7af2cd" />
            <Firework x={13} color="#ff948a" />
        </svg>
    );
}
