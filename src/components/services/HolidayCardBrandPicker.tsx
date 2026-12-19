'use client';

import { Check, CreditCard } from 'lucide-react';
import { HOLIDAY_CARD_BRAND_NAMES } from '@/lib/holiday/giftCardBrands';
import type { HolidayCardBrand } from '@/types/holiday';

// Simple drawn marks so staff can match the card in hand at a glance.
export function HolidayCardBrandLogo({ brand, className }: { brand: HolidayCardBrand; className?: string }) {
    if (brand === 'custom') return <CreditCard aria-hidden="true" className={`${className ?? ''} text-slate-600`} />;
    if (brand === 'target') {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
                <circle cx="12" cy="12" r="12" fill="#CC0000" />
                <circle cx="12" cy="12" r="8" fill="#fff" />
                <circle cx="12" cy="12" r="4" fill="#CC0000" />
            </svg>
        );
    }
    if (brand === 'walmart') {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
                <rect width="24" height="24" rx="5" fill="#0053E2" />
                {[0, 60, 120, 180, 240, 300].map(angle => (
                    <line key={angle} x1="12" y1="4" x2="12" y2="8.6" stroke="#FFC220" strokeWidth="2.6"
                        strokeLinecap="round" transform={`rotate(${angle} 12 12)`} />
                ))}
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
            <rect width="24" height="24" rx="5" fill="#E8112D" />
            <path d="M16.5 8.2c-.9-1.5-2.5-2.2-4.5-2.2-2.6 0-4.5 1.3-4.5 3.3 0 4 6.6 2 6.6 4.4 0 .8-.8 1.3-2.1 1.3-1.4 0-2.5-.6-3.1-1.7"
                fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" transform="translate(0 1.4)" />
        </svg>
    );
}

export function HolidayCardBrandPicker({ label, brands, value, onChange }: {
    label: string;
    brands: HolidayCardBrand[];
    value: HolidayCardBrand | null;
    onChange: (brand: HolidayCardBrand | null) => void;
}) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {brands.map(brand => {
                const selected = value === brand;
                return (
                    <button key={brand} type="button" aria-pressed={selected}
                        onClick={() => onChange(selected ? null : brand)}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border-2 px-2 text-sm font-bold transition-colors ${
                            selected
                                ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                        }`}>
                        <HolidayCardBrandLogo brand={brand} className="size-6 shrink-0" />
                        <span>{HOLIDAY_CARD_BRAND_NAMES[brand]}</span>
                        {selected && <Check className="size-4 shrink-0 text-emerald-700" aria-hidden="true" />}
                    </button>
                );
            })}
        </div>
    );
}
