'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { AppLogo } from '@/components/layouts/AppLogo';
import {
    Minus, Plus, RotateCcw, Check,
    CreditCard,
} from 'lucide-react';
import type { HolidayShopperPayload } from '@/lib/holiday/shopperToken';
import { HOLIDAY_WAITLIST_TIME_SLOT } from '@/lib/holiday/constants';
import {
    getToysForAgeGroup,
    resolveHolidayChildAge,
    getHolidayAgeGroup,
    getTeenCardCountForAge,
} from '@/lib/holiday/ageGroups';

const SHOPPER_TABLES = [
    ['infant', 'Infants (0–1)'],
    ['toddler', 'Toddlers (2–4)'],
    ['child', 'Children (5–12)'],
    ['teen', 'Teens (13–18)'],
] as const;

interface ShopperChecklistClientProps {
    data: HolidayShopperPayload;
}

type ChildProgressMap = Record<string, boolean | {
    toysCollected?: number;
    teenGiftCardCollected?: boolean;
    teenGiftCardSlots?: boolean[];
}>;

interface ChildProgress {
    toysCollected: number;
    teenGiftCardSlots: boolean[];
}

const GROCERY_CARD_STORAGE_KEY = '__grocery_card__';

function useChecklistStore(storageKey: string) {
    const [temporary, setTemporary] = useState<ChildProgressMap | null>(null);
    const subscribe = (callback: () => void) => {
        window.addEventListener('storage', callback);
        window.addEventListener(`local_${storageKey}`, callback);
        return () => {
            window.removeEventListener('storage', callback);
            window.removeEventListener(`local_${storageKey}`, callback);
        };
    };

    const getSnapshot = () => {
        try {
            return localStorage.getItem(storageKey) || '{}';
        } catch {
            return '{}';
        }
    };

    const getServerSnapshot = () => '{}';

    const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    const progressMap: ChildProgressMap = useMemo(() => {
        try {
            if (temporary) return temporary;
            const saved = JSON.parse(raw);
            return saved && typeof saved === 'object' ? saved : {};
        } catch {
            return {};
        }
    }, [raw, temporary]);

    const getChildProgress = (childId: string, requiredToys: number, requiredCards: number): ChildProgress => {
        const entry = progressMap[childId];

        if (typeof entry === 'boolean') {
            return {
                toysCollected: entry ? requiredToys : 0,
                teenGiftCardSlots: Array.from({ length: requiredCards }, () => entry),
            };
        }

        const toysCollected = Math.max(0, Math.min(
            requiredToys,
            Math.floor(Number(entry?.toysCollected) || 0),
        ));

        const teenGiftCardSlots = Array.from({ length: requiredCards }, (_, index) => {
            if (Array.isArray(entry?.teenGiftCardSlots)) {
                return Boolean(entry.teenGiftCardSlots[index]);
            }
            return index === 0 ? Boolean(entry?.teenGiftCardCollected) : false;
        });

        return {
            toysCollected,
            teenGiftCardSlots,
        };
    };

    const save = (next: ChildProgressMap) => {
        try {
            if (Object.keys(next).length) localStorage.setItem(storageKey, JSON.stringify(next));
            else localStorage.removeItem(storageKey);
            setTemporary(null);
            window.dispatchEvent(new Event(`local_${storageKey}`));
        } catch {
            setTemporary(next);
        }
    };

    const setChildProgress = (childId: string, progress: ChildProgress) => {
        save({
            ...progressMap,
            [childId]: {
                toysCollected: progress.toysCollected,
                teenGiftCardCollected: progress.teenGiftCardSlots.length > 0 && progress.teenGiftCardSlots.every(Boolean),
                teenGiftCardSlots: progress.teenGiftCardSlots,
            },
        });
    };

    const incrementToys = (childId: string, requiredToys: number, requiredCards: number) => {
        const current = getChildProgress(childId, requiredToys, requiredCards);
        setChildProgress(childId, {
            ...current,
            toysCollected: Math.min(requiredToys, current.toysCollected + 1),
        });
    };

    const decrementToys = (childId: string, requiredToys: number, requiredCards: number) => {
        const current = getChildProgress(childId, requiredToys, requiredCards);
        setChildProgress(childId, {
            ...current,
            toysCollected: Math.max(0, current.toysCollected - 1),
        });
    };

    const toggleTeenGiftCardSlot = (
        childId: string,
        requiredToys: number,
        requiredCards: number,
        slotIndex: number,
    ) => {
        const current = getChildProgress(childId, requiredToys, requiredCards);
        const nextSlots = [...current.teenGiftCardSlots];
        nextSlots[slotIndex] = !nextSlots[slotIndex];
        setChildProgress(childId, {
            ...current,
            teenGiftCardSlots: nextSlots,
        });
    };

    const getGroceryGiftCardCollected = () => Boolean(progressMap[GROCERY_CARD_STORAGE_KEY]);

    const toggleGroceryGiftCard = () => {
        save({
            ...progressMap,
            [GROCERY_CARD_STORAGE_KEY]: !getGroceryGiftCardCollected(),
        });
    };

    return {
        getChildProgress,
        getGroceryGiftCardCollected,
        incrementToys,
        decrementToys,
        toggleTeenGiftCardSlot,
        toggleGroceryGiftCard,
        resetChecklist: () => save({}),
        temporary: temporary !== null,
    };
}

export default function ShopperChecklistClient({ data }: ShopperChecklistClientProps) {
    // A new ticket must start fresh even if this browser cannot save progress.
    return <Checklist key={data.ticketNumber} data={data} />;
}

function Checklist({ data }: ShopperChecklistClientProps) {
    const { ticketNumber, timeSlot, children } = data;
    const store = useChecklistStore(`hopes_holiday_shopper_${ticketNumber}`);
    // Assign numbers before grouping so the same child keeps their ticket number.
    const items = children.map((child, index) => {
        const age = resolveHolidayChildAge(child);
        const group = getHolidayAgeGroup(age);
        const requiredCards = timeSlot === HOLIDAY_WAITLIST_TIME_SLOT ? 0 : getTeenCardCountForAge(age);
        const toys = getToysForAgeGroup(group) ?? 0;
        const progress = store.getChildProgress(child.id, toys, requiredCards);
        const toysLeft = toys - progress.toysCollected;
        const cardsLeftForChild = progress.teenGiftCardSlots.filter((cardDone) => !cardDone).length;
        return {
            child, age, requiredCards, toys, progress, toysLeft, cardsLeftForChild,
            complete: toysLeft === 0 && cardsLeftForChild === 0,
            number: index + 1,
            table: age >= 13 ? 'teen' : group,
        };
    });

    const needsGroceryCard = timeSlot !== HOLIDAY_WAITLIST_TIME_SLOT && children.length > 0;
    const groceryCardCollected = needsGroceryCard && store.getGroceryGiftCardCollected();
    const groceryCardLeft = needsGroceryCard && !groceryCardCollected;
    const done = items.filter((item) => item.complete).length + Number(groceryCardCollected);
    const totalSections = items.length + Number(needsGroceryCard);
    const toysLeft = items.reduce((n, item) => n + item.toysLeft, 0);
    const cardsLeft = items.reduce((n, item) => n + item.cardsLeftForChild, 0) + Number(groceryCardLeft);
    const totalGifts = items.reduce((n, item) => n + item.toys + item.requiredCards, 0) + Number(needsGroceryCard);
    const collected = totalGifts - toysLeft - cardsLeft;
    const finished = totalGifts > 0 && collected === totalGifts;
    const remaining = [
        toysLeft && `${toysLeft} ${toysLeft === 1 ? 'toy' : 'toys'}`,
        cardsLeft && `${cardsLeft} gift ${cardsLeft === 1 ? 'card' : 'cards'}`,
    ].filter(Boolean).join(' · ');

    function renderChild({ child, number, age, requiredCards, toys, progress, complete }: typeof items[number]) {
        return (
            <section key={child.id} aria-label={`Child ${number}, age ${age}`}
                className={`scroll-mt-32 p-3 sm:p-4 ${complete ? 'bg-emerald-50' : 'bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h3 className="text-lg font-bold"><span>Child {number}</span> · <span>Age {age}</span></h3>
                        {child.gender && child.gender !== 'prefer_not_to_say' && child.gender !== 'unknown' && (
                            <div className="text-sm capitalize text-slate-600">{child.gender.replaceAll('_', ' ')}</div>
                        )}
                    </div>
                    {complete && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 text-sm font-bold text-white">
                            <Check className="size-4" /> Done
                        </span>
                    )}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                    <button type="button" aria-label={`Decrease toys for Child ${number}`}
                        onClick={() => store.decrementToys(child.id, toys, requiredCards)}
                        disabled={!progress.toysCollected}
                        className="grid size-12 place-items-center rounded-xl border border-slate-300 bg-white text-slate-800 disabled:opacity-40">
                        <Minus />
                    </button>
                    <div className="text-center text-base font-bold tabular-nums">
                        <span aria-live="polite">{progress.toysCollected}/{toys} toys</span>
                        <div className="mt-1 flex justify-center gap-1" aria-hidden="true">
                            {Array.from({ length: toys }, (_, i) => (
                                <span key={i} className={`h-1.5 w-6 rounded-full ${i < progress.toysCollected ? 'bg-emerald-600' : 'bg-slate-200'}`} />
                            ))}
                        </div>
                    </div>
                    <button type="button" aria-label={`Increase toys for Child ${number}`}
                        onClick={() => store.incrementToys(child.id, toys, requiredCards)}
                        disabled={progress.toysCollected >= toys}
                        className="grid size-12 place-items-center rounded-xl bg-emerald-700 text-white disabled:bg-emerald-100 disabled:text-emerald-800">
                        <Plus />
                    </button>
                </div>
                {requiredCards === 1 && (
                    <label className={`mt-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-bold ${progress.teenGiftCardSlots[0] ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'}`}>
                        <input type="checkbox" aria-label={`Gift card collected for Child ${number}`}
                            checked={Boolean(progress.teenGiftCardSlots[0])}
                            onChange={() => store.toggleTeenGiftCardSlot(child.id, toys, requiredCards, 0)}
                            className="size-5 accent-emerald-700" />
                        <CreditCard className="size-5" aria-hidden="true" />
                        {progress.teenGiftCardSlots[0] ? 'Gift card collected' : 'Teen Gift Card'}
                    </label>
                )}
                {requiredCards > 1 && (
                    <div className="mt-3 space-y-2">
                        {progress.teenGiftCardSlots.map((slotDone, slotIndex) => (
                            <label key={slotIndex} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-bold ${slotDone ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'}`}>
                                <input type="checkbox" aria-label={`Gift card ${slotIndex + 1} collected for Child ${number}`}
                                    checked={slotDone}
                                    onChange={() => store.toggleTeenGiftCardSlot(child.id, toys, requiredCards, slotIndex)}
                                    className="size-5 accent-emerald-700" />
                                <CreditCard className="size-5" aria-hidden="true" />
                                {slotDone ? `Gift card ${slotIndex + 1} collected` : `Teen Gift Card ${slotIndex + 1} ($25)`}
                            </label>
                        ))}
                    </div>
                )}
            </section>
        );
    }

    return (
        <main data-testid="shopper-checklist-page" className="min-h-dvh bg-slate-50 pb-10 text-slate-950">
            <div className="mx-auto max-w-xl">
                <header className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="flex items-center gap-1 text-sm font-bold text-emerald-950">
                        <AppLogo width={100} height={58} className="h-9 w-auto" />
                        Volunteer Shopper
                    </div>
                    <span className="text-right text-xs font-medium text-slate-600">{timeSlot}</span>
                </header>

                <section aria-label="Family progress" className="sticky top-0 z-10 bg-emerald-950 px-4 py-3 text-white shadow-sm sm:rounded-2xl sm:px-5">
                    <div className="flex items-center justify-between gap-2">
                        <h1 className="text-xl font-bold">Ticket <span>#{ticketNumber}</span></h1>
                        <span className="text-xl font-bold">{items.length} {items.length === 1 ? 'child' : 'children'}</span>
                    </div>
                    <div role="progressbar" aria-label="Gifts collected" aria-valuenow={collected} aria-valuemin={0}
                        aria-valuemax={totalGifts} className="my-2 h-2 overflow-hidden rounded-full bg-emerald-800">
                        <div className="h-full rounded-full bg-emerald-300"
                            style={{ width: totalGifts ? `${100 * collected / totalGifts}%` : '0%' }} />
                    </div>
                    <div role="status" className="flex flex-wrap justify-between gap-x-2 text-sm font-semibold">
                        <span>{done} of {totalSections} done</span>
                        <span className="text-emerald-200">
                            {finished ? 'All gifts collected' : remaining && `${remaining} left`}
                        </span>
                    </div>
                    {finished && (
                        <p data-testid="shopper-complete-card" className="mt-1 text-sm text-emerald-100">
                            Take the gifts to wrapping and checkout.
                        </p>
                    )}
                </section>

                <div className="space-y-3 px-3 pt-3 sm:px-0">
                    {!items.length && <p role="alert">No children listed. Please check with event staff.</p>}
                    {needsGroceryCard && (
                        <section aria-label="Family grocery gift card"
                            className={`scroll-mt-32 rounded-2xl border p-3 shadow-xs sm:p-4 ${groceryCardCollected ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-lg font-bold">Family Grocery Card</h2>
                                    <div className="text-sm text-slate-600">1 per family</div>
                                </div>
                                {groceryCardCollected && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 text-sm font-bold text-white">
                                        <Check className="size-4" /> Done
                                    </span>
                                )}
                            </div>
                            <label className={`mt-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-bold ${groceryCardCollected ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'}`}>
                                <input type="checkbox" aria-label="Grocery gift card collected for family"
                                    checked={groceryCardCollected}
                                    onChange={() => store.toggleGroceryGiftCard()}
                                    className="size-5 accent-emerald-700" />
                                <CreditCard className="size-5" aria-hidden="true" />
                                {groceryCardCollected ? 'Grocery card collected' : 'Grocery Gift Card'}
                            </label>
                        </section>
                    )}
                    {SHOPPER_TABLES.map(([table, label]) => {
                        const siblings = items.filter(item => item.table === table);
                        if (!siblings.length) return null;
                        const remainingToys = siblings.reduce((sum, item) => sum + item.toysLeft, 0);
                        return (
                            <section key={table} aria-labelledby={`table-${table}`}
                                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-emerald-100 px-3 py-2 text-emerald-950 sm:px-4">
                                    <h2 id={`table-${table}`} className="text-base font-bold">{label}</h2>
                                    <span className="text-sm font-semibold tabular-nums">
                                        {remainingToys ? `${remainingToys} ${remainingToys === 1 ? 'toy' : 'toys'} to pick` : 'Toys collected'}
                                    </span>
                                </div>
                                <div className="divide-y divide-slate-200">{siblings.map(renderChild)}</div>
                            </section>
                        );
                    })}
                    <div className="flex items-center justify-between gap-3 px-1 text-xs text-slate-600">
                        <p>{store.temporary ? 'Keep this page open. This browser can’t save progress.' : 'Progress stays in this browser only.'}</p>
                        {collected > 0 && (
                            <button type="button" className="inline-flex min-h-11 items-center gap-1 px-2 font-semibold"
                                onClick={() => {
                                    if (window.confirm(`Reset all progress for ticket #${ticketNumber}?`)) store.resetChecklist();
                                }}>
                                <RotateCcw className="size-4" /> Reset
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
}
