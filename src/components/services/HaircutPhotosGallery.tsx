'use client';

import { useCallback, useDeferredValue, useEffect, useState } from 'react';
import {
    Calendar,
    Camera,
    Download,
    FileCheck2,
    Loader2,
    RefreshCw,
    Search,
    X,
} from 'lucide-react';
import type { HaircutRecord } from '@/stores/useServicesStore';
import type { HaircutMediaDateSummary, HaircutMediaGalleryItem } from '@/lib/haircuts/mediaApi';
import { buildHaircutPhotoFilename, displayHaircutSlotTime } from '@/lib/utils/haircutSlots';

interface HaircutPhotosGalleryProps {
    readOnly?: boolean;
    refreshKey?: number;
    onOpenMedia: (record: HaircutRecord, guestName: string) => void;
    onJumpToDate?: (date: string) => void;
}

interface GalleryResponse {
    items: HaircutMediaGalleryItem[];
    total: number;
    hasMore: boolean;
    dates: HaircutMediaDateSummary[];
    error?: string;
}

const PAGE_SIZE = 8;

function formatGalleryDate(dateStr: string): string {
    return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

function toSyntheticHaircutRecord(item: HaircutMediaGalleryItem): HaircutRecord {
    return {
        id: item.haircutVisitId,
        guestId: item.guestId,
        date: `${item.serviceDate}T12:00:00.000Z`,
        dateKey: item.serviceDate,
        serviceDate: item.serviceDate,
        slotTime: item.slotTime ?? undefined,
        stylistName: item.stylistName ?? undefined,
        status: item.visitStatus || 'done',
        photoWaiverSignedAt: item.signedAt,
        beforePhotoCaptured: Boolean(item.beforePhotoDataUrl || item.beforePhotoCapturedAt),
        afterPhotoCaptured: Boolean(item.afterPhotoDataUrl || item.afterPhotoCapturedAt),
        type: 'haircut',
    };
}

export function HaircutPhotosGallery({
    readOnly = false,
    refreshKey = 0,
    onOpenMedia,
    onJumpToDate,
}: HaircutPhotosGalleryProps) {
    const [selectedDateFilter, setSelectedDateFilter] = useState<string>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery.trim());

    const [items, setItems] = useState<HaircutMediaGalleryItem[]>([]);
    const [dates, setDates] = useState<HaircutMediaDateSummary[]>([]);
    const [total, setTotal] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [manualReloadTick, setManualReloadTick] = useState(0);

    const buildQueryUrl = useCallback(
        (offset: number) => {
            const params = new URLSearchParams({
                limit: String(PAGE_SIZE),
                offset: String(offset),
            });
            if (selectedDateFilter && selectedDateFilter !== 'all') {
                params.set('date', selectedDateFilter);
            }
            if (deferredSearch) {
                params.set('q', deferredSearch);
            }
            return `/api/haircuts/media?${params.toString()}`;
        },
        [selectedDateFilter, deferredSearch],
    );

    useEffect(() => {
        const controller = new AbortController();
        setIsLoading(true);
        setError(null);

        fetch(buildQueryUrl(0), { signal: controller.signal })
            .then(async (response) => {
                const body = (await response.json()) as GalleryResponse;
                if (!response.ok) {
                    throw new Error(body.error || 'Failed to load haircut photo archive');
                }
                if (controller.signal.aborted) return;
                setItems(body.items ?? []);
                setDates(body.dates ?? []);
                setTotal(body.total ?? 0);
                setHasMore(Boolean(body.hasMore));
            })
            .catch((err: any) => {
                if (controller.signal.aborted || err?.name === 'AbortError') return;
                setError(err?.message || 'Failed to load haircut photo archive');
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            });

        return () => controller.abort();
    }, [buildQueryUrl, refreshKey, manualReloadTick]);

    const handleLoadMore = async () => {
        if (isLoadingMore || !hasMore) return;
        setIsLoadingMore(true);
        setError(null);
        try {
            const response = await fetch(buildQueryUrl(items.length));
            const body = (await response.json()) as GalleryResponse;
            if (!response.ok) {
                throw new Error(body.error || 'Failed to load more haircut photos');
            }
            setItems((prev) => {
                const seen = new Set(prev.map((item) => item.id));
                const additions = (body.items ?? []).filter((item) => !seen.has(item.id));
                return [...prev, ...additions];
            });
            setDates(body.dates ?? []);
            setTotal(body.total ?? 0);
            setHasMore(Boolean(body.hasMore));
        } catch (err: any) {
            setError(err?.message || 'Failed to load more haircut photos');
        } finally {
            setIsLoadingMore(false);
        }
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between dark:border-slate-700 dark:bg-slate-900">
                <div className="flex flex-1 flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <Calendar size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span className="sr-only">Filter photos by haircut day</span>
                        <select
                            aria-label="Filter photos by haircut day"
                            value={selectedDateFilter}
                            onChange={(e) => setSelectedDateFilter(e.target.value)}
                            className="bg-transparent text-[16px] font-bold focus:outline-none dark:bg-slate-800"
                        >
                            <option value="all">All Haircut Days</option>
                            {dates.map((summary) => (
                                <option key={summary.date} value={summary.date}>
                                    {formatGalleryDate(summary.date)} — {summary.waiverCount} waiver
                                    {summary.waiverCount === 1 ? '' : 's'} · {summary.photoCount} photo
                                    {summary.photoCount === 1 ? '' : 's'}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="relative flex-1 min-w-[220px] max-w-md">
                        <Search
                            size={15}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="text"
                            aria-label="Search photos by guest name"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by guest name or filename…"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-[16px] font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                aria-label="Clear photo search"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700"
                            >
                                <X size={13} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>

                <div className="flex items-center justify-between gap-3 lg:justify-end">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {total} signed waiver{total === 1 ? '' : 's'}
                    </span>
                    <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => setManualReloadTick((prev) => prev + 1)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                        <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
                        Refresh
                    </button>
                </div>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 size={18} className="animate-spin text-emerald-600" aria-hidden="true" />
                    Loading haircut photos and waivers…
                </div>
            ) : error && items.length === 0 ? (
                <div
                    role="alert"
                    className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
                >
                    <p className="font-bold">{error}</p>
                    <button
                        type="button"
                        onClick={() => setManualReloadTick((prev) => prev + 1)}
                        className="mt-3 rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                        Retry
                    </button>
                </div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
                    <Camera size={32} className="mx-auto mb-3 text-slate-400" aria-hidden="true" />
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                        No signed photo waivers found
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {selectedDateFilter !== 'all' || deferredSearch
                            ? 'Try switching back to All Haircut Days or clearing your search filter.'
                            : 'Signed photo waivers and before/after haircut photos will appear here for easy lookup.'}
                    </p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                        {items.map((item) => {
                            const photoCount =
                                Number(Boolean(item.beforePhotoDataUrl)) + Number(Boolean(item.afterPhotoDataUrl));
                            const syntheticRecord = toSyntheticHaircutRecord(item);
                            const beforeFilename =
                                item.beforePhotoFilename ||
                                buildHaircutPhotoFilename(
                                    item.guestPrintedName || item.guestName,
                                    item.serviceDate,
                                    'before',
                                    item.beforePhotoDataUrl,
                                );
                            const afterFilename =
                                item.afterPhotoFilename ||
                                buildHaircutPhotoFilename(
                                    item.guestPrintedName || item.guestName,
                                    item.serviceDate,
                                    'after',
                                    item.afterPhotoDataUrl,
                                );

                            return (
                                <article
                                    key={item.id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4 dark:border-slate-700 dark:bg-slate-900"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                                                    {item.guestName}
                                                </h3>
                                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                                                    <FileCheck2 size={11} aria-hidden="true" />
                                                    {photoCount}/2 photos
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                                {onJumpToDate ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => onJumpToDate(item.serviceDate)}
                                                        className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-300"
                                                        title="Open this date on the Haircut Schedule board"
                                                    >
                                                        <Calendar size={12} aria-hidden="true" />
                                                        {formatGalleryDate(item.serviceDate)}
                                                    </button>
                                                ) : (
                                                    <span>{formatGalleryDate(item.serviceDate)}</span>
                                                )}
                                                {item.slotTime && (
                                                    <span>· {displayHaircutSlotTime(item.slotTime)}</span>
                                                )}
                                                {item.stylistName && <span>· {item.stylistName}</span>}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => onOpenMedia(syntheticRecord, item.guestName)}
                                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                            <Camera size={13} aria-hidden="true" />
                                            Waiver & Manage
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {(
                                            [
                                                {
                                                    stage: 'before' as const,
                                                    label: 'Before',
                                                    photoUrl: item.beforePhotoDataUrl,
                                                    filename: beforeFilename,
                                                },
                                                {
                                                    stage: 'after' as const,
                                                    label: 'After',
                                                    photoUrl: item.afterPhotoDataUrl,
                                                    filename: afterFilename,
                                                },
                                            ] as const
                                        ).map(({ stage, label, photoUrl, filename }) => (
                                            <div
                                                key={stage}
                                                className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 dark:border-slate-700 dark:bg-slate-800/50"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                                        {label}
                                                    </span>
                                                    {photoUrl && (
                                                        <a
                                                            href={photoUrl}
                                                            download={filename}
                                                            aria-label={`Download ${label.toLowerCase()} photo for ${item.guestName}`}
                                                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                                        >
                                                            <Download size={11} aria-hidden="true" />
                                                            Download
                                                        </a>
                                                    )}
                                                </div>

                                                {photoUrl ? (
                                                    <>
                                                        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                                                            <img
                                                                src={photoUrl}
                                                                alt={`${item.guestName} ${stage} haircut`}
                                                                loading="lazy"
                                                                className="h-44 w-full object-cover"
                                                            />
                                                        </div>
                                                        <p
                                                            title={filename}
                                                            className="truncate font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300"
                                                        >
                                                            {filename}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/70 p-3 text-center dark:border-slate-700 dark:bg-slate-900/40">
                                                        <Camera size={18} className="mb-1.5 text-slate-400" aria-hidden="true" />
                                                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                                            Not taken yet
                                                        </span>
                                                        {!readOnly && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onOpenMedia(syntheticRecord, item.guestName)}
                                                                className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                                                            >
                                                                Take / Add Photo
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {error && (
                        <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                            {error}
                        </p>
                    )}

                    {hasMore && (
                        <div className="flex justify-center pt-2">
                            <button
                                type="button"
                                disabled={isLoadingMore}
                                onClick={() => void handleLoadMore()}
                                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                                {isLoadingMore && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                                Load More Photos
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
