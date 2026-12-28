'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { CreditCard, Heart, House, Soup, Sparkles, X } from 'lucide-react';
import {
    BikeTabIcon,
    GiftTabIcon,
    GuestTabIcon,
    ScissorsTabIcon,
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

type Metric = {
    key: Exclude<keyof YearInReviewStats, 'year' | 'startDate' | 'endDate'>;
    label: string;
    icon: TabIconComponent;
};

const SERVICES: Metric[] = [
    { key: 'mealsServed', label: 'Meals served', icon: UtensilsTabIcon },
    { key: 'showersGiven', label: 'Showers given', icon: ShowerTabIcon },
    { key: 'laundryLoads', label: 'Laundry loads', icon: WasherTabIcon },
    { key: 'haircutsGiven', label: 'Haircuts given', icon: ScissorsTabIcon },
    { key: 'bikesRepaired', label: 'Bikes repaired', icon: BikeTabIcon },
];

const PROGRAMS = [
    {
        title: 'Family Meal Program',
        metrics: [
            { key: 'familyMeals', label: 'Family meals', icon: ({ size }) => <Soup size={size} aria-hidden="true" /> },
            { key: 'familyHouseholds', label: 'Unique households', icon: ({ size }) => <House size={size} aria-hidden="true" /> },
        ],
        note: 'Family meals are included in Meals served.',
    },
    {
        title: 'Holiday giving',
        metrics: [
            { key: 'holidayFamilies', label: 'Families served', icon: GuestTabIcon },
            { key: 'holidayToys', label: 'Toys distributed', icon: GiftTabIcon },
            { key: 'holidayGiftCards', label: 'Gift cards distributed', icon: ({ size }) => <CreditCard size={size} aria-hidden="true" /> },
        ],
    },
] satisfies Array<{ title: string; metrics: Metric[]; note?: string }>;

function WarmMealIcon() {
    return (
        <svg aria-hidden="true" viewBox="0 0 156 112" fill="none" stroke="currentColor" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round" className="w-20 shrink-0 text-emerald-800 sm:w-36 short:hidden">
            <ellipse cx="78" cy="98" rx="57" ry="5" stroke="none" fill="var(--color-emerald-100)" />
            <path d="M63 41c7-9-9-12-1-21M78 36c9-10-10-14 0-26M93 41c7-9-9-12-1-21" stroke="var(--color-emerald-500)" />
            <path d="M109 52l20-23q7-6 10 0t-4 9l-22 17" fill="white" />
            <path d="M59 87v8q19 4 38 0v-8" fill="white" />
            <path d="M33 53C40 107 116 107 123 53Z" fill="var(--color-emerald-200)" />
            <rect x="30" y="48" width="96" height="8" rx="4" fill="white" />
            <path d="M78 82C52 66 75 59 78 68C81 59 104 66 78 82Z" fill="currentColor" stroke="none" />
            <path d="M32 18q1 11 10 12-9 1-10 12-1-11-10-12 9-1 10-12ZM135 63q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" fill="var(--color-emerald-400)" stroke="none" />
            <path d="M16 63v8m-4-4h8m89-55v6m-3-3h6" />
        </svg>
    );
}

// ProtectedOverlays mounts the recap on the first header click. Later clicks
// replay the service icons and reuse the short-lived stats cache.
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
            className={`${styles.dialog} m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl open:flex open:flex-col`}
        >
            <header className="flex shrink-0 items-center justify-between border-b border-slate-100 py-1 pr-2 pl-5 sm:py-2 sm:pr-4 sm:pl-7">
                <h1 id={titleId} className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Sparkles size={17} className="text-emerald-700" aria-hidden="true" />
                    {year} Year in Review
                </h1>
                <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close year in review"
                    className="grid size-11 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                    <X size={19} aria-hidden="true" />
                </button>
            </header>

            <div className="min-h-0 overflow-y-auto overscroll-contain">
                <div className="flex items-center justify-between gap-2 bg-emerald-50/70 px-5 py-5 sm:px-7 short:py-3">
                    <div>
                        <h2 className="max-w-[15ch] text-xl leading-tight font-bold tracking-tight text-balance text-green-950 sm:text-3xl short:max-w-none short:text-xl">
                            A year of showing up, together
                        </h2>
                        {stats && (
                            <p className="mt-2 text-xs text-slate-600 sm:text-sm">
                                {formatShortDate(stats.startDate)} – {formatShortDate(stats.endDate)}, {stats.year}
                            </p>
                        )}
                    </div>
                    <WarmMealIcon />
                </div>

                {loadError && !stats ? (
                    <div
                        role="alert"
                        className="flex flex-col items-center gap-3 px-4 py-8 text-center"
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
                    <div aria-busy={loading && !stats} className="px-5 py-4 sm:px-7 sm:py-5">
                        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-5">
                            {SERVICES.map(({ key, label, icon: Icon }) => (
                                <div key={key} className="flex flex-col items-center bg-white px-1 py-3 first:col-span-2 sm:py-5 sm:first:col-span-1">
                                    <dt className="contents">
                                        <span className="text-emerald-700">
                                            <Icon key={iconRunId} data-testid={`yir-icon-${key}`} size={23} active={!!stats} />
                                        </span>
                                        <span className="order-last text-center text-xs font-medium text-slate-600">{label}</span>
                                    </dt>
                                    <dd data-testid={stats ? `yir-value-${key}` : undefined} className="mt-1 font-metric text-2xl font-semibold tracking-tight sm:text-[1.6rem]">
                                        {stats ? numberFormatter.format(stats[key]) : '—'}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2 sm:gap-8">
                            {PROGRAMS.map(({ title, metrics, note }) => (
                                <section key={title}>
                                    <h2 className="mb-1 text-base font-semibold tracking-tight text-slate-900">{title}</h2>
                                    <dl className="divide-y divide-slate-100">
                                        {metrics.map(({ key, label, icon: Icon }) => (
                                            <div key={key} className="flex items-center justify-between gap-3 py-2">
                                                <dt className="flex items-center gap-3 text-sm text-slate-700">
                                                    <span className="text-emerald-700">
                                                        <Icon key={iconRunId} data-testid={`yir-icon-${key}`} size={19} active={!!stats} />
                                                    </span>
                                                    {label}
                                                </dt>
                                                <dd data-testid={stats ? `yir-value-${key}` : undefined} className="font-metric text-lg font-semibold">
                                                    {stats ? numberFormatter.format(stats[key]) : '—'}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                    {note && <p className="mt-1 text-xs leading-relaxed text-slate-500">{note}</p>}
                                </section>
                            ))}
                        </div>
                    </div>
                )}

                {stats && (
                    <p className="flex items-center gap-3 border-t border-slate-100 px-5 py-4 text-sm text-slate-600 sm:px-7">
                        <Heart size={18} aria-hidden="true" className="shrink-0 fill-emerald-100 text-emerald-700" />
                        Thank you to the staff, volunteers, and donors who made this possible.
                    </p>
                )}
            </div>
        </dialog>
    );
}
