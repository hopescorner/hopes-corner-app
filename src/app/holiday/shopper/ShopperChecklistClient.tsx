'use client';

import { useMemo, useSyncExternalStore } from 'react';
import Image from 'next/image';
import {
    Gift,
    Circle,
    Clock,
    RotateCcw,
    Sparkles,
    ShoppingBag,
    Check,
    CreditCard,
} from 'lucide-react';
import { HolidayShopperPayload } from '@/lib/holiday/shopperToken';
import {
    formatAgeGroupLabel,
    getToysForAgeGroup,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
} from '@/lib/holiday/ageGroups';

interface ShopperChecklistClientProps {
    data: HolidayShopperPayload;
}

type ChildProgressMap = Record<string, boolean | {
    toysCollected?: number;
    teenGiftCardCollected?: boolean;
}>;

interface ChildProgress {
    toysCollected: number;
    teenGiftCardCollected: boolean;
}

function useChecklistStore(storageKey: string) {
    const subscribe = (callback: () => void) => {
        window.addEventListener('storage', callback);
        window.addEventListener(`local_${storageKey}`, callback);
        return () => {
            window.removeEventListener('storage', callback);
            window.removeEventListener(`local_${storageKey}`, callback);
        };
    };

    const getSnapshot = () => {
        return localStorage.getItem(storageKey) || '{}';
    };

    const getServerSnapshot = () => '{}';

    const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    const progressMap: ChildProgressMap = useMemo(() => {
        try {
            return JSON.parse(raw);
        } catch {
            return {};
        }
    }, [raw]);

    const getChildProgress = (childId: string, requiredToys: number, isTeen: boolean): ChildProgress => {
        const entry = progressMap[childId];

        if (typeof entry === 'boolean') {
            return entry
                ? { toysCollected: requiredToys, teenGiftCardCollected: isTeen }
                : { toysCollected: 0, teenGiftCardCollected: false };
        }

        const toysCollected = Math.max(0, Math.min(
            requiredToys,
            Math.floor(Number(entry?.toysCollected) || 0),
        ));

        return {
            toysCollected,
            teenGiftCardCollected: Boolean(entry?.teenGiftCardCollected),
        };
    };

    const setChildProgress = (childId: string, progress: ChildProgress) => {
        const next = { ...progressMap, [childId]: progress };
        try {
            localStorage.setItem(storageKey, JSON.stringify(next));
            window.dispatchEvent(new Event(`local_${storageKey}`));
        } catch {}
    };

    const incrementToys = (childId: string, requiredToys: number, isTeen: boolean) => {
        const current = getChildProgress(childId, requiredToys, isTeen);
        setChildProgress(childId, {
            ...current,
            toysCollected: Math.min(requiredToys, current.toysCollected + 1),
        });
    };

    const decrementToys = (childId: string, requiredToys: number, isTeen: boolean) => {
        const current = getChildProgress(childId, requiredToys, isTeen);
        setChildProgress(childId, {
            ...current,
            toysCollected: Math.max(0, current.toysCollected - 1),
        });
    };

    const toggleTeenGiftCard = (childId: string, requiredToys: number) => {
        const current = getChildProgress(childId, requiredToys, true);
        setChildProgress(childId, {
            ...current,
            teenGiftCardCollected: !current.teenGiftCardCollected,
        });
    };

    const resetChecklist = () => {
        try {
            localStorage.removeItem(storageKey);
            window.dispatchEvent(new Event(`local_${storageKey}`));
        } catch {}
    };

    return {
        progressMap,
        getChildProgress,
        incrementToys,
        decrementToys,
        toggleTeenGiftCard,
        resetChecklist,
    };
}

export default function ShopperChecklistClient({ data }: ShopperChecklistClientProps) {
    const { ticketNumber, timeSlot, children } = data;
    const storageKey = `hopes_holiday_shopper_${ticketNumber}`;
    const {
        progressMap,
        getChildProgress,
        incrementToys,
        decrementToys,
        toggleTeenGiftCard,
        resetChecklist,
    } = useChecklistStore(storageKey);

    const childChecklistItems = useMemo(() => {
        return children.map((child, index) => {
            const resolvedAge = resolveHolidayChildAge(child);
            const resolvedAgeGroup = resolveHolidayChildAgeGroup(child);
            const isTeen = resolvedAge >= 13 && resolvedAge <= 18;
            const hasTeenGiftCard = resolvedAge >= 14 && resolvedAge <= 18;
            const requiredToys = getToysForAgeGroup(resolvedAgeGroup) ?? 0;
            const progress = getChildProgress(child.id, requiredToys, hasTeenGiftCard);
            const isComplete = progress.toysCollected >= requiredToys
                && (!hasTeenGiftCard || progress.teenGiftCardCollected);
            const displayAgeGroupLabel = isTeen
                ? 'Teen (13-18)'
                : formatAgeGroupLabel(resolvedAgeGroup);

            return {
                child,
                index,
                resolvedAge,
                isTeen,
                hasTeenGiftCard,
                displayAgeGroupLabel,
                requiredToys,
                progress,
                isComplete,
            };
        });
    }, [children, getChildProgress, progressMap]);

    const checkedCount = childChecklistItems.filter((item) => item.isComplete).length;
    const totalCount = children.length;
    const isComplete = totalCount > 0 && checkedCount === totalCount;
    const hasAnyProgress = childChecklistItems.some((item) => {
        return item.progress.toysCollected > 0 || item.progress.teenGiftCardCollected;
    });
    const percent = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

    return (
        <div data-testid="shopper-checklist-page" className="min-h-screen bg-slate-50 text-slate-900 px-4 py-6 sm:px-6 sm:py-10">
            <div className="mx-auto max-w-lg space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                    <Image
                        src="/hope-corner-logo-v2.svg"
                        alt="Hope's Corner"
                        width={130}
                        height={75}
                        className="h-10 w-auto"
                        priority
                    />
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 border border-emerald-200">
                        <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Volunteer Shopper</span>
                    </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Guest Ticket
                            </span>
                            <h1 className="font-mono text-3xl sm:text-4xl font-black text-slate-950 mt-0.5">
                                #{ticketNumber}
                            </h1>
                        </div>
                        {timeSlot && (
                            <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                                <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span>{timeSlot}</span>
                            </div>
                        )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-700">Shopping Progress</span>
                            <span className="text-emerald-700">{checkedCount} of {totalCount} Items ({percent}%)</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                                className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                                style={{ width: `${percent}%` }}
                            />
                        </div>
                    </div>
                </div>

                {isComplete && (
                    <div
                        data-testid="shopper-complete-card"
                        className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 shadow-sm text-center space-y-2 animate-in fade-in zoom-in duration-200"
                    >
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
                            <Sparkles className="h-6 w-6" />
                        </div>
                        <h2 className="text-lg font-bold text-emerald-950">
                            All Gifts Selected for Ticket #{ticketNumber}!
                        </h2>
                        <p className="text-xs text-emerald-800 max-w-sm mx-auto leading-relaxed">
                            Thank you! Please guide the family or deliver the selected toys to the wrapping and checkout station.
                        </p>
                    </div>
                )}

                <div className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                            Children Gift Checklist ({totalCount})
                        </h2>
                        {hasAnyProgress && (
                            <button
                                type="button"
                                onClick={resetChecklist}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors"
                            >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>

                    <div className="space-y-2.5">
                        {childChecklistItems.map((item) => {
                            const {
                                child,
                                index,
                                resolvedAge,
                                isTeen,
                                hasTeenGiftCard,
                                displayAgeGroupLabel,
                                requiredToys,
                                progress,
                                isComplete: isChecked,
                            } = item;

                            return (
                                <div
                                    key={child.id || index}
                                    aria-label={`Child ${index + 1}, Age ${resolvedAge}, ${hasTeenGiftCard ? 'Teen Gift Card + Toys' : displayAgeGroupLabel}. Status: ${isChecked ? 'complete' : 'in progress'}`}
                                    className={`w-full text-left rounded-2xl border p-4 transition-all flex items-start gap-3.5 shadow-2xs select-none ${
                                        isChecked
                                            ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50'
                                            : isTeen
                                            ? 'border-amber-200 bg-amber-50/25 hover:border-amber-300 hover:bg-amber-50/50'
                                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                                    }`}
                                >
                                    <div className="pt-0.5 shrink-0">
                                        {isChecked ? (
                                            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs">
                                                <Check className="h-4 w-4 stroke-[3]" />
                                            </div>
                                        ) : (
                                            <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-slate-300 text-transparent">
                                                <Circle className="h-3 w-3" />
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex-1 space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`text-sm font-bold ${isChecked ? 'text-slate-600 line-through' : 'text-slate-950'}`}>
                                                    Child {index + 1}
                                                </span>
                                                {hasTeenGiftCard && (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900 border border-amber-300">
                                                        <CreditCard className="h-3 w-3 text-amber-700" />
                                                        <span>Teen Gift Card</span>
                                                    </span>
                                                )}
                                            </div>
                                            <span className="font-mono text-xs font-black text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                                                Age {resolvedAge}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                                {displayAgeGroupLabel}
                                            </span>
                                            {child.gender && (
                                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 capitalize">
                                                    {child.gender}
                                                </span>
                                            )}
                                            <span className="text-xs font-bold text-emerald-800">
                                                {progress.toysCollected}/{requiredToys} toys
                                            </span>
                                        </div>

                                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                aria-label={`Decrease toys for Child ${index + 1}`}
                                                onClick={() => decrementToys(child.id, requiredToys, hasTeenGiftCard)}
                                                disabled={progress.toysCollected <= 0}
                                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                                            >
                                                −
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={`Increase toys for Child ${index + 1}`}
                                                onClick={() => incrementToys(child.id, requiredToys, hasTeenGiftCard)}
                                                disabled={progress.toysCollected >= requiredToys}
                                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                                            >
                                                +
                                            </button>
                                        </div>

                                        {hasTeenGiftCard && (
                                            <label className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-amber-900">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Gift card collected for Child ${index + 1}`}
                                                    checked={progress.teenGiftCardCollected}
                                                    onChange={() => toggleTeenGiftCard(child.id, requiredToys)}
                                                    className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                                                />
                                                Gift card collected
                                            </label>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
