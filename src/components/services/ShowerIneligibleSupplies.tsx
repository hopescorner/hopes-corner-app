'use client';

import React, { useMemo } from 'react';
import { useItemsStore } from '@/stores/useItemsStore';
import { SHOWER_AMENITY_ITEMS } from './showerAmenityItems';
import { cn } from '@/lib/utils/cn';

interface Props {
    guestId: string;
    className?: string;
}

export function ShowerIneligibleSupplies({ guestId, className }: Props) {
    const checkAvailability = useItemsStore((s) => s.checkAvailability);
    const distributedItems = useItemsStore((s) => s.distributedItems);

    const ineligible = useMemo(() => {
        if (typeof checkAvailability !== 'function' || !guestId) return [];
        const result: { item: (typeof SHOWER_AMENITY_ITEMS)[number]; daysRemaining?: number }[] = [];
        for (const item of SHOWER_AMENITY_ITEMS) {
            let availability: { available: boolean; daysRemaining?: number };
            try {
                availability = checkAvailability(guestId, item.key);
            } catch {
                continue;
            }
            if (availability?.available) continue;
            result.push({ item, daysRemaining: availability?.daysRemaining });
        }
        return result;
    }, [checkAvailability, guestId, distributedItems]);

    if (ineligible.length === 0) return null;

    return (
        <span
            className={cn('inline-flex items-center gap-1.5 flex-wrap', className)}
            aria-label="Unavailable supplies"
            data-testid={`ineligible-supplies-${guestId}`}
        >
            {ineligible.map(({ item, daysRemaining }) => {
                const label =
                    daysRemaining !== undefined
                        ? `${item.label} unavailable, ${daysRemaining}d left`
                        : `${item.label} unavailable`;
                return (
                    <span
                        key={item.key}
                        role="img"
                        aria-label={label}
                        title={label}
                        data-testid={`ineligible-supply-${item.key}`}
                        className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg bg-red-50 border border-red-300 shadow-2xs max-w-full"
                    >
                        <span
                            aria-hidden="true"
                            className="relative inline-flex items-center justify-center w-7 h-7 shrink-0 rounded-md bg-white border border-red-200 overflow-hidden"
                        >
                            <img
                                src={item.imageSrc}
                                alt=""
                                width={24}
                                height={24}
                                decoding="async"
                                className="w-6 h-6 object-contain mix-blend-multiply pointer-events-none select-none"
                            />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="block w-[135%] h-[2.5px] bg-red-600 -rotate-[30deg] rounded-full shadow-[0_0_0_1px_white]" />
                            </span>
                        </span>
                        <span aria-hidden="true" className="text-xs font-bold text-red-900 leading-tight whitespace-nowrap">
                            {item.label}
                        </span>
                        {daysRemaining !== undefined && (
                            <span aria-hidden="true" className="text-[11px] font-extrabold text-red-700 leading-tight tabular-nums whitespace-nowrap">
                                {daysRemaining}d
                            </span>
                        )}
                    </span>
                );
            })}
        </span>
    );
}

export default ShowerIneligibleSupplies;
