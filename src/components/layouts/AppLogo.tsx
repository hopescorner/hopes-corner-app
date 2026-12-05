'use client';

import { useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { isChristmasLogoSeason } from '@/lib/seasonal';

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
}

export function AppLogo({ alt = "Hope's Corner", width = 1000, height = 580, className }: AppLogoProps) {
    const christmasSeason = useSyncExternalStore(subscribeToDateChange, isChristmasLogoSeason, () => false);
    const [spriteStatus, setSpriteStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

    if (!christmasSeason || spriteStatus === 'failed') {
        return (
            <Image src="/hope-corner-logo-v2.svg" alt={alt} width={width} height={height} className={className} loading="eager" />
        );
    }

    return (
        <span className={`relative inline-block ${className}`} style={{ aspectRatio: `${width} / ${height}` }}>
            <span className="absolute inset-y-0 left-1/2 aspect-square h-full -translate-x-1/2 overflow-hidden">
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
