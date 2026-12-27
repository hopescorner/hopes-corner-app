'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import {
    Bike,
    Gift,
    Heart,
    PartyPopper,
    ShowerHead,
    Utensils,
    Users,
    WashingMachine,
    X,
    type LucideIcon,
} from 'lucide-react';
import {
    YEAR_IN_REVIEW_OPEN_EVENT,
    getYearInReviewDetails,
    subscribeToPacificDate,
} from '@/lib/seasonal';
import { todayPacificDateString } from '@/lib/utils/date';
import type { YearInReviewStats } from '@/types/yearInReview';
import styles from './YearInReview.module.css';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const numberFormatter = new Intl.NumberFormat('en-US');

const seenListeners = new Set<() => void>();

function subscribeSeenToKey(storageKey: string, notify: () => void) {
    seenListeners.add(notify);
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) notify();
    };
    window.addEventListener('storage', onStorage);
    return () => {
        seenListeners.delete(notify);
        window.removeEventListener('storage', onStorage);
    };
}

function readSeenForKey(storageKey: string): boolean {
    try {
        return window.localStorage.getItem(storageKey) === 'seen';
    } catch {
        return false;
    }
}

function markSeenForKey(storageKey: string) {
    try {
        window.localStorage.setItem(storageKey, 'seen');
    } catch {
        return;
    }
    for (const listener of seenListeners) listener();
}

function formatShortDate(iso: string): string {
    const [, month, day] = iso.split('-').map(Number);
    if (!month || !day || !MONTHS_SHORT[month - 1]) return iso;
    return `${MONTHS_SHORT[month - 1]} ${day}`;
}

interface StatCardConfig {
    key: keyof Pick<
        YearInReviewStats,
        'mealsServed' | 'showersGiven' | 'laundryLoads' | 'bikesRepaired' | 'holidayToys' | 'holidayFamilies'
    >;
    label: string;
    caption: string;
    icon: LucideIcon;
    iconBoxClass: string;
    cardClass: string;
}

const STAT_CARDS: StatCardConfig[] = [
    {
        key: 'mealsServed',
        label: 'Meals served',
        caption: 'Hot & family meals',
        icon: Utensils,
        iconBoxClass: 'bg-amber-100 text-amber-700',
        cardClass: 'border-amber-200/80 bg-amber-50/60',
    },
    {
        key: 'showersGiven',
        label: 'Showers given',
        caption: 'Warm showers',
        icon: ShowerHead,
        iconBoxClass: 'bg-sky-100 text-sky-700',
        cardClass: 'border-sky-200/80 bg-sky-50/60',
    },
    {
        key: 'laundryLoads',
        label: 'Laundry loads',
        caption: 'Loads washed & dried',
        icon: WashingMachine,
        iconBoxClass: 'bg-cyan-100 text-cyan-700',
        cardClass: 'border-cyan-200/80 bg-cyan-50/60',
    },
    {
        key: 'bikesRepaired',
        label: 'Bikes repaired',
        caption: 'Back on the road',
        icon: Bike,
        iconBoxClass: 'bg-emerald-100 text-emerald-700',
        cardClass: 'border-emerald-200/80 bg-emerald-50/60',
    },
    {
        key: 'holidayToys',
        label: 'Holiday toys',
        caption: 'Toys handed out',
        icon: Gift,
        iconBoxClass: 'bg-rose-100 text-rose-700',
        cardClass: 'border-rose-200/80 bg-rose-50/60',
    },
    {
        key: 'holidayFamilies',
        label: 'Holiday families',
        caption: 'Families served',
        icon: Users,
        iconBoxClass: 'bg-violet-100 text-violet-700',
        cardClass: 'border-violet-200/80 bg-violet-50/60',
    },
];

export function YearInReview({ active }: { active?: boolean }) {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const windowDetails = getYearInReviewDetails(date);
    const year = windowDetails?.year ?? (Number(date.slice(0, 4)) || new Date().getFullYear());
    const storageKey = windowDetails?.storageKey ?? `hopes-corner:year-in-review:${year}`;
    const isActive = active ?? windowDetails !== null;

    const subscribeSeen = useCallback(
        (notify: () => void) => subscribeSeenToKey(storageKey, notify),
        [storageKey],
    );
    const readSeen = useCallback(() => readSeenForKey(storageKey), [storageKey]);
    const hasSeen = useSyncExternalStore(subscribeSeen, readSeen, () => true);

    const [sessionMode, setSessionMode] = useState<'auto' | 'open' | 'closed'>('auto');
    const [stats, setStats] = useState<YearInReviewStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [retryToken, setRetryToken] = useState(0);

    const titleId = useId();
    const dialogRef = useRef<HTMLDialogElement>(null);

    // Reset when the calendar rolls into another year so that year's recap auto-opens.
    const [lastStorageKey, setLastStorageKey] = useState(storageKey);
    if (lastStorageKey !== storageKey) {
        setLastStorageKey(storageKey);
        setSessionMode('auto');
        setStats(null);
        setLoading(true);
        setLoadError(false);
    }

    const isOpen = isActive && (sessionMode === 'open' || (sessionMode === 'auto' && !hasSeen));

    const handleClose = useCallback(() => {
        markSeenForKey(storageKey);
        setSessionMode('closed');
    }, [storageKey]);

    useEffect(() => {
        const onOpen = () => {
            if (!isActive) return;
            setLoading(true);
            setLoadError(false);
            setRetryToken((prev) => prev + 1);
            setSessionMode('open');
        };
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
        return () => window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
    }, [isActive]);

    useEffect(() => {
        if (!isOpen) return;
        const controller = new AbortController();

        fetch('/api/year-in-review', { signal: controller.signal, cache: 'no-store' })
            .then((response) => {
                if (!response.ok) throw new Error('Request failed');
                return response.json() as Promise<YearInReviewStats>;
            })
            .then((data) => {
                if (controller.signal.aborted) return;
                setStats(data);
                setLoading(false);
                setLoadError(false);
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
                setLoading(false);
                setLoadError(true);
            });

        return () => controller.abort();
    }, [isOpen, retryToken]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const previousFocus = document.activeElement as HTMLElement | null;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }

        const needsLightDismissFallback = !('closedBy' in HTMLDialogElement.prototype);
        let pressedOutside = false;
        const isOutside = (event: globalThis.PointerEvent) => {
            const rect = dialog.getBoundingClientRect();
            return (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
            );
        };
        const onPointerDown = (event: globalThis.PointerEvent) => {
            pressedOutside = isOutside(event);
        };
        const onPointerUp = (event: globalThis.PointerEvent) => {
            if (!pressedOutside || !isOutside(event)) return;
            if (typeof dialog.close === 'function') dialog.close();
            else handleClose();
        };

        if (needsLightDismissFallback) {
            dialog.addEventListener('pointerdown', onPointerDown);
            dialog.addEventListener('pointerup', onPointerUp);
        }

        return () => {
            if (needsLightDismissFallback) {
                dialog.removeEventListener('pointerdown', onPointerDown);
                dialog.removeEventListener('pointerup', onPointerUp);
            }
            if (typeof dialog.close === 'function') dialog.close();
            else dialog.removeAttribute('open');
            if (previousFocus?.isConnected) previousFocus.focus();
        };
    }, [handleClose, isOpen]);

    if (!isOpen) return null;

    const handleRetry = () => {
        setLoading(true);
        setLoadError(false);
        setRetryToken((prev) => prev + 1);
    };

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            {...({ closedby: 'any' } as Record<string, string>)}
            onCancel={(event) => {
                event.preventDefault();
                handleClose();
            }}
            onClose={() => {
                if (!dialogRef.current?.open) handleClose();
            }}
            className={`${styles.dialog} m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50 via-white to-amber-50 p-0 shadow-2xl open:flex open:flex-col`}
        >
            <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-50/60 px-5 pt-4 pb-2 short:px-4 short:pt-2.5 short:pb-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                    <PartyPopper size={14} aria-hidden="true" />
                    {year} Year in Review
                </span>
                <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close year in review"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-amber-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-4 short:px-4 short:pb-2">
                <div className="mb-4 text-center short:mb-2">
                    <h1
                        id={titleId}
                        className="font-heading text-2xl font-extrabold tracking-tight text-emerald-950 sm:text-3xl short:text-xl"
                    >
                        A year of showing up, together
                    </h1>
                    <p className="mt-1 text-sm font-medium text-slate-600 short:text-xs">
                        {stats
                            ? `Jan 1 – ${formatShortDate(stats.endDate)}, ${stats.year} • Every number is a neighbor cared for.`
                            : `January through today in ${year} • Every number is a neighbor cared for.`}
                    </p>
                </div>

                {loadError && !stats ? (
                    <div
                        role="alert"
                        className="flex flex-col items-center gap-3 rounded-2xl border border-amber-200 bg-white/90 px-4 py-8 text-center"
                    >
                        <p className="text-sm font-semibold text-slate-700">
                            We couldn&apos;t load this year&apos;s numbers right now.
                        </p>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            Try again
                        </button>
                    </div>
                ) : (
                    <div
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3 short:gap-2"
                        aria-busy={loading && !stats ? 'true' : 'false'}
                    >
                        {STAT_CARDS.map((card, index) => {
                            const Icon = card.icon;
                            return (
                                <div
                                    key={card.key}
                                    className={`${styles.cardEnter} rounded-2xl border p-3.5 shadow-sm short:p-2.5 ${card.cardClass}`}
                                    style={{ '--delay': `${index * 55}ms` } as CSSProperties}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span
                                            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl short:h-7 short:w-7 ${card.iconBoxClass}`}
                                        >
                                            <Icon size={19} aria-hidden="true" />
                                        </span>
                                    </div>
                                    {stats ? (
                                        <p
                                            data-testid={`yir-value-${card.key}`}
                                            className="mt-2 font-metric text-3xl font-black leading-tight text-slate-900 sm:text-4xl short:mt-1 short:text-2xl"
                                        >
                                            {numberFormatter.format(stats[card.key])}
                                        </p>
                                    ) : (
                                        <div className="mt-3 mb-1 h-8 w-24 animate-pulse rounded-lg bg-white/80 motion-reduce:animate-none" />
                                    )}
                                    <p className="mt-1 text-sm font-bold text-slate-800 short:text-xs">{card.label}</p>
                                    <p className="text-xs font-medium text-slate-500 short:hidden">{card.caption}</p>
                                </div>
                            );
                        })}
                    </div>
                )}

                {stats && (
                    <div className={`${styles.bannerEnter} mt-4 space-y-2 short:mt-2`}>
                        {stats.holidayGiftCards > 0 && (
                            <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-800">
                                <Heart size={14} aria-hidden="true" className="text-rose-500" />
                                Plus {numberFormatter.format(stats.holidayGiftCards)} holiday gift cards handed out
                            </p>
                        )}
                        <div className="rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 px-4 py-3 text-center text-white shadow-sm short:py-2">
                            <p className="text-sm font-bold short:text-xs">
                                Thank you to our staff, volunteers, and donors — here&apos;s to another year of community.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </dialog>
    );
}