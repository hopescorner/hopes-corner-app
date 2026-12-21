'use client';

import React, { memo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import { cn } from '@/lib/utils/cn';
import type { ShowerWalmartGiftCard } from '@/lib/showers/walmartGiftCards';

interface WalmartGiftCardBadgeProps {
    card?: ShowerWalmartGiftCard | null;
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    compact?: boolean;
    className?: string;
}

export const WalmartGiftCardBadge = memo(function WalmartGiftCardBadge({
    card,
    onClick,
    compact = false,
    className,
}: WalmartGiftCardBadgeProps) {
    if (card) {
        const issuedLabel = `Walmart $25 gift card given by ${card.handedOutBy} (••••${card.last4})`;
        if (onClick) {
            return (
                <button
                    type="button"
                    data-testid="walmart-gc-issued-badge"
                    onClick={(e) => {
                        e.stopPropagation();
                        onClick(e);
                    }}
                    aria-label={`${issuedLabel} — tap to view or undo`}
                    title={`${issuedLabel} — tap to view or undo`}
                    className={cn(
                        'inline-flex min-h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100 active:scale-95 whitespace-nowrap',
                        className,
                    )}
                >
                    <HolidayCardBrandLogo brand="walmart" className="size-3.5 shrink-0" />
                    <CheckCircle2 size={12} className="shrink-0 text-emerald-700" aria-hidden="true" />
                    {!compact && <span>GC Given</span>}
                </button>
            );
        }
        return (
            <span
                data-testid="walmart-gc-issued-badge"
                title={issuedLabel}
                className={cn(
                    'inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 whitespace-nowrap',
                    className,
                )}
            >
                <HolidayCardBrandLogo brand="walmart" className="size-3.5 shrink-0" />
                <CheckCircle2 size={12} className="shrink-0 text-emerald-700" aria-hidden="true" />
                {!compact && <span>GC Given</span>}
            </span>
        );
    }

    if (onClick) {
        return (
            <button
                type="button"
                data-testid="walmart-gc-pending-badge"
                onClick={(e) => {
                    e.stopPropagation();
                    onClick(e);
                }}
                aria-label="Walmart $25 gift card pending — tap to scan and issue"
                title="Walmart $25 gift card pending"
                className={cn(
                    'inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[#0053E2]/35 bg-[#0053E2]/10 px-2 py-0.5 text-[11px] font-bold text-[#003D99] transition-colors hover:bg-[#0053E2]/15 active:scale-95 whitespace-nowrap',
                    className,
                )}
            >
                <HolidayCardBrandLogo brand="walmart" className="size-3.5 shrink-0" />
                <span>{compact ? '$25' : '$25 GC pending'}</span>
            </button>
        );
    }

    return (
        <span
            data-testid="walmart-gc-pending-badge"
            aria-label="Walmart $25 gift card pending"
            title="Walmart $25 gift card pending"
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full border border-[#0053E2]/35 bg-[#0053E2]/10 px-2 py-0.5 text-[11px] font-bold text-[#003D99] whitespace-nowrap',
                className,
            )}
        >
            <HolidayCardBrandLogo brand="walmart" className="size-3.5 shrink-0" />
            <span>{compact ? '$25' : '$25 GC pending'}</span>
        </span>
    );
});
