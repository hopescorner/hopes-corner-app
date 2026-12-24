'use client';

import { useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { isChristmasLogoSeason, isNewYearServiceDay } from '@/lib/seasonal';
import { todayPacificDateString } from '@/lib/utils/date';
import { NewYearSpark } from './NewYearSpark';

function subscribeToDateChange(notify: () => void) {
    const timer = window.setInterval(notify, 60_000);
    document.addEventListener('visibilitychange', notify);
    return () => {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', notify);
    };
}

interface AppLogoProps {
    alt?: string;
    width?: number;
    height?: number;
    className: string;
    staffHeader?: boolean;
}

export function AppLogo({ alt = "Hope's Corner", width = 1000, height = 580, className, staffHeader }: AppLogoProps) {
    const date = useSyncExternalStore(subscribeToDateChange, todayPacificDateString, () => '');
    const [spriteStatus, setSpriteStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

    if (!isChristmasLogoSeason(date) || spriteStatus === 'failed') {
        return (
            <>
                <Image src="/hope-corner-logo-v2.svg" alt={alt} width={width} height={height} className={className} loading="eager" />
                {staffHeader && isNewYearServiceDay(date) && <NewYearSpark />}
            </>
        );
    }

    return (
        <span className={`relative inline-block ${className}`} style={{ aspectRatio: 1 }}>
            <span className="absolute inset-0 overflow-hidden">
                <img
                    src="/hope-corner-christmas-sprites.webp"
                    alt={alt}
                    width={1024}
                    height={128}
                    className="christmas-logo-sprite"
                    data-ready={spriteStatus === 'ready' || undefined}
                    onLoad={() => setSpriteStatus('ready')}
                    onError={() => setSpriteStatus('failed')}
                />
            </span>
        </span>
    );
}
