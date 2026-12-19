'use client';

import { Check } from 'lucide-react';
import { HOLIDAY_CARD_BRAND_NAMES } from '@/lib/holiday/giftCardBrands';
import type { HolidayCardBrand } from '@/types/holiday';

export function HolidayCardBrandLogo({ brand, className }: { brand: HolidayCardBrand; className?: string }) {
    if (brand === 'custom') {
        return (
            <img
                src="/holiday-card-custom.webp"
                alt=""
                width={24}
                height={24}
                aria-hidden="true"
                decoding="async"
                className={`${className ?? ''} rounded object-cover`}
            />
        );
    }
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
        <svg viewBox="305 -5.6 84 84" aria-hidden="true" className={className}>
            <path
                fill="#D6232A"
                d="M349.3,59.5c0-14.4-21.4-15.7-21.4-36.2c0-14.7,11.4-22,22.8-23.2c-1.1,0-2.2-0.1-3.7-0.1c-2.8,0-4.1,0.1-6.4,0.2c-21.3,1-32.6,12.4-33.3,29.9c0,1.1-0.2,3.1-0.2,6.2v0c0,3.1,0.1,5,0.2,6.2c0.7,17,11.5,28.3,31.7,29.8C342.2,71.7,349.3,69.3,349.3,59.5z M386.8,30.1c-0.7-16.6-10.9-27.7-30.1-29.7c-3.4,0.7-10.1,3.2-10.1,12.8c0,14.4,21.4,15.7,21.4,36.2c0,12.8-9.7,22.1-24.2,23.2c0.9,0,1.9,0.1,3.2,0.1c2.8,0,4.1-0.1,6.4-0.2c21.3-1,32.6-12.4,33.4-29.9c0-1.1,0.1-3.1,0.1-6.2v0C387,33.2,386.9,31.3,386.8,30.1z"
            />
            <path
                fill="#FFFFFF"
                d="M368,49.4c0-20.4-21.3-21.8-21.3-36.2c0-9.6,6.7-12.1,10.1-12.8c-1.1-0.1-2.2-0.2-3.3-0.3c-1,0-1.9-0.1-2.7-0.1c-11.4,1.2-22.8,8.5-22.8,23.2c0,20.4,21.4,21.8,21.4,36.1c0,9.8-7.1,12.3-10.3,12.9c0.6,0.1,1.1,0.1,1.7,0.1c1.2,0.1,2.2,0.1,3.2,0.1C358.4,71.5,368,62.2,368,49.4"
            />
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
