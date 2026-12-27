'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from 'react';
import { Heart, PartyPopper, X } from 'lucide-react';
import {
    BikeTabIcon,
    GiftTabIcon,
    GuestTabIcon,
    ShowerTabIcon,
    UtensilsTabIcon,
    WasherTabIcon,
} from '@/components/icons/TabIcons';
import {
    YEAR_IN_REVIEW_OPEN_EVENT,
    getYearInReviewDetails,
    subscribeToPacificDate,
} from '@/lib/seasonal';
import { getCachedYearInReviewStats, loadYearInReviewStats } from '@/lib/yearInReviewStats';
import { todayPacificDateString } from '@/lib/utils/date';
import type { YearInReviewStats } from '@/types/yearInReview';
import styles from './YearInReview.module.css';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const numberFormatter = new Intl.NumberFormat('en-US');

/** Same TabIcon props the Services tabs pass (see components/icons/TabIcons.tsx). */
type TabIconComponent = ComponentType<{
    size?: number;
    className?: string;
    active?: boolean;
    'data-testid'?: string;
}>;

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
    /** Animated Services-tab icon for the matching service. */
    icon: TabIconComponent;
    iconTestId: string;
    iconBoxClass: string;
    cardClass: string;
}

const STAT_CARDS: StatCardConfig[] = [
    {
        key: 'mealsServed',
        label: 'Meals served',
        caption: 'Hot & family meals',
        icon: UtensilsTabIcon,
        iconTestId: 'yir-icon-mealsServed',
        iconBoxClass: 'bg-amber-100 text-amber-700',
        cardClass: 'border-amber-200/80 bg-amber-50/60',
    },
    {
        key: 'showersGiven',
        label: 'Showers given',
        caption: 'Warm showers',
        icon: ShowerTabIcon,
        iconTestId: 'yir-icon-showersGiven',
        iconBoxClass: 'bg-sky-100 text-sky-700',
        cardClass: 'border-sky-200/80 bg-sky-50/60',
    },
    {
        key: 'laundryLoads',
        label: 'Laundry loads',
        caption: 'Loads washed & dried',
        icon: WasherTabIcon,
        iconTestId: 'yir-icon-laundryLoads',
        iconBoxClass: 'bg-cyan-100 text-cyan-700',
        cardClass: 'border-cyan-200/80 bg-cyan-50/60',
    },
    {
        key: 'bikesRepaired',
        label: 'Bikes repaired',
        caption: 'Back on the road',
        icon: BikeTabIcon,
        iconTestId: 'yir-icon-bikesRepaired',
        iconBoxClass: 'bg-emerald-100 text-emerald-700',
        cardClass: 'border-emerald-200/80 bg-emerald-50/60',
    },
    {
        key: 'holidayToys',
        label: 'Holiday toys',
        caption: 'Toys handed out',
        icon: GiftTabIcon,
        iconTestId: 'yir-icon-holidayToys',
        iconBoxClass: 'bg-rose-100 text-rose-700',
        cardClass: 'border-rose-200/80 bg-rose-50/60',
    },
    {
        key: 'holidayFamilies',
        label: 'Holiday families',
        caption: 'Families served',
        icon: GuestTabIcon,
        iconTestId: 'yir-icon-holidayFamilies',
        iconBoxClass: 'bg-violet-100 text-violet-700',
        cardClass: 'border-violet-200/80 bg-violet-50/60',
    },
];

/**
 * Optional year-end recap. It never opens on its own: the footer link
 * dispatches YEAR_IN_REVIEW_OPEN_EVENT. `autoOpen` is only for the lazy
 * mount in ProtectedOverlays, which renders this after the first click.
 * Stats are fetched on open (or earlier, on footer hover/focus) and
 * reused from a short-lived cache on reopen.
 */
export function YearInReview({ active, autoOpen = false }: { active?: boolean; autoOpen?: boolean }) {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const windowDetails = getYearInReviewDetails(date);
    const year = windowDetails?.year ?? (Number(date.slice(0, 4)) || new Date().getFullYear());
    const isActive = active ?? windowDetails !== null;

    const [isSessionOpen, setIsSessionOpen] = useState(autoOpen);
    const [iconRunId, setIconRunId] = useState(0);
    const [stats, setStats] = useState<YearInReviewStats | null>(() => getCachedYearInReviewStats(year));
    const [loading, setLoading] = useState(() => getCachedYearInReviewStats(year) === null);
    const [loadError, setLoadError] = useState(false);

    const titleId = useId();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const isOpen = isActive && isSessionOpen;

    const [fetchNonce, setFetchNonce] = useState(0);
    const forceNextFetchRef = useRef(false);

    const handleClose = useCallback(() => {
        setIsSessionOpen(false);
    }, []);

    useEffect(() => {
        const onOpen = () => {
            if (!isActive) return;
            // Remount the tab icons so their one-shot scenes replay, like
            // reselecting a Services tab.
            setIconRunId((prev) => prev + 1);
            setIsSessionOpen(true);
            if (getCachedYearInReviewStats(year) === null) setLoading(true);
            setLoadError(false);
        };
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
        return () => window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
    }, [isActive, year]);

    useEffect(() => {
        if (!isOpen) return;
        const force = forceNextFetchRef.current;
        forceNextFetchRef.current = false;
        let cancelled = false;
        loadYearInReviewStats({ force, year })
            .then((data) => {
                if (cancelled) return;
                setStats(data);
                setLoading(false);
                setLoadError(false);
            })
            .catch(() => {
                if (cancelled) return;
                setLoading(false);
                setLoadError(true);
            });
        return () => {
            cancelled = true;
        };
    }, [fetchNonce, isOpen, year]);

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
        forceNextFetchRef.current = true;
        setFetchNonce((prev) => prev + 1);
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
                                            <Icon
                                                key={iconRunId}
                                                data-testid={card.iconTestId}
                                                size={22}
                                                active={stats !== null}
                                            />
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
                        <div className="rounded-2xl border border-amber-300/70 bg-gradient-to-r from-emerald-800 via-emerald-600 to-emerald-500 px-4 py-3 text-center text-white shadow-sm shadow-emerald-700/20 short:py-2">
                            <p className="text-sm font-bold short:text-xs">
                                Thank you to our staff, volunteers, and donors. We hope to keep this going together next year.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </dialog>
    );
}