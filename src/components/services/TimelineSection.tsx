'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { scaleLinear } from 'd3-scale';
import { max } from 'd3-array';
import {
    ShowerHead,
    WashingMachine,
    Bike,
    Scissors,
    History,
    Clock,
    CheckCircle2,
    Activity,
    CalendarRange,
    TrendingUp,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { ServiceDatePicker } from './ServiceDatePicker';
import { useServicesDateLoad } from '@/hooks/useDateLoad';
import { DateLoadStatus } from './DateLoadStatus';
import { useServiceViewDate, useServiceViewState } from '@/hooks/useServiceViewState';
import { usePacificServiceDate, useServiceClock } from '@/hooks/useServiceClock';
import { isPrivilegedServiceRole } from '@/lib/auth/types';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import {
    TIMELINE_SERVICES,
    TIMELINE_SERVICE_META,
    buildTimelineItems,
    filterTimelineItems,
    summarizeTimelineItems,
    computeTimeDomain,
    packSubRows,
    buildServiceHistogram,
    findPeakBin,
    pacificMinutesFromTimestamp,
    formatMinutesClock,
    formatMinutesRange,
    type TimelineFilter,
    type TimelineService,
    type TimelineStatusGroup,
} from '@/lib/services/timelineData';

const SERVICE_ICONS: Record<TimelineService, typeof ShowerHead> = {
    shower: ShowerHead,
    laundry: WashingMachine,
    haircut: Scissors,
    bicycle: Bike,
};

const STATUS_BADGE_CLASSES: Record<TimelineStatusGroup, string> = {
    completed: 'bg-emerald-100 text-emerald-800',
    active: 'bg-sky-100 text-sky-800',
    scheduled: 'bg-slate-100 text-slate-700',
    attention: 'bg-amber-100 text-amber-800',
    cancelled: 'bg-rose-50 text-rose-600',
};

const FILTER_OPTIONS: readonly TimelineFilter[] = ['all', 'shower', 'laundry', 'haircut', 'bicycle'];
const LIST_PAGE_SIZE = 30;

interface BarGeometry {
    x: number;
    y: number;
    width: number;
    height: number;
    hitX: number;
    hitWidth: number;
    hitY: number;
    hitHeight: number;
    color: string;
    statusGroup: TimelineStatusGroup;
    label: string;
    timeText: string | null;
}

function formatHourTick(minutes: number): string {
    const h24 = Math.floor(minutes / 60) % 24;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12} ${period}`;
}

function shiftDateString(selectedDate: string, days: number): string {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return pacificDateStringFrom(d);
}

export function TimelineSection() {
    const { showerRecords, laundryRecords, bicycleRecords, haircutRecords } = useServicesStore(useShallow((s) => ({
        showerRecords: s.showerRecords,
        laundryRecords: s.laundryRecords,
        bicycleRecords: s.bicycleRecords,
        haircutRecords: s.haircutRecords,
    })));
    const guests = useGuestsStore((s) => s.guests);
    const { data: session } = useSession();
    const userRole = (session?.user as { role?: string } | undefined)?.role || '';
    const canUseCalendarPicker = isPrivilegedServiceRole(userRole);

    const today = usePacificServiceDate();
    const nowMs = useServiceClock();
    const [selectedDate, setSelectedDate] = useServiceViewDate('timeline-date', today);
    const dateLoad = useServicesDateLoad(selectedDate, today);
    const [filter, setFilter] = useServiceViewState<TimelineFilter>(
        'timeline-filter',
        'all',
        FILTER_OPTIONS
    );
    const [showCancelled, setShowCancelled] = useServiceViewState<boolean>('timeline-show-cancelled', false);
    const [showAllRows, setShowAllRows] = useState(false);

    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [pinnedId, setPinnedId] = useState<string | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const update = () => setWidth(Math.max(260, el.clientWidth || 760));
        update();
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(update);
            observer.observe(el);
            return () => observer.disconnect();
        }
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);

    useEffect(() => {
        if (!pinnedId) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { setPinnedId(null); setHoveredId(null); }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [pinnedId]);

    const allItems = useMemo(() => buildTimelineItems({
        selectedDate,
        guests,
        showerRecords,
        laundryRecords,
        haircutRecords,
        bicycleRecords,
    }), [selectedDate, guests, showerRecords, laundryRecords, haircutRecords, bicycleRecords]);

    const visibleItems = useMemo(
        () => filterTimelineItems(allItems, filter, showCancelled),
        [allItems, filter, showCancelled]
    );

    const serviceCounts = useMemo(() => {
        const counts: Record<TimelineService, number> = { shower: 0, laundry: 0, haircut: 0, bicycle: 0 };
        for (const item of allItems) {
            if (!showCancelled && item.statusGroup === 'cancelled') continue;
            counts[item.service]++;
        }
        return counts;
    }, [allItems, showCancelled]);

    const totalUnfiltered = showCancelled ? allItems.length : allItems.filter((i) => i.statusGroup !== 'cancelled').length;

    const timedItems = useMemo(() => visibleItems.filter((i) => i.startMinutes !== null), [visibleItems]);
    const queueItems = useMemo(() => visibleItems.filter((i) => i.startMinutes === null), [visibleItems]);
    const stats = useMemo(() => summarizeTimelineItems(visibleItems), [visibleItems]);
    const domain = useMemo(() => computeTimeDomain(timedItems), [timedItems]);
    const bins = useMemo(() => buildServiceHistogram(timedItems, domain, 30), [timedItems, domain]);
    const peakBin = useMemo(() => findPeakBin(bins), [bins]);

    const isToday = selectedDate === today;
    const nowMinutes = useMemo(() => pacificMinutesFromTimestamp(new Date(nowMs).toISOString()), [nowMs]);
    const nowInDomain = isToday && nowMinutes !== null && nowMinutes >= domain[0] && nowMinutes <= domain[1];

    const chartGeometry = useMemo(() => {
        if (width <= 0) return null;
        const compact = width < 520;
        const labelWidth = compact ? 64 : 116;
        const edgeInset = compact ? 18 : 20;
        const plotLeft = labelWidth;
        const plotRight = Math.max(labelWidth + 120, width - edgeInset);
        const plotWidth = plotRight - plotLeft;
        const x = scaleLinear().domain(domain).range([plotLeft, plotRight]);

        const topAxisHeight = 28;
        const rowHeight = compact ? 24 : 30;
        const barHeight = compact ? 16 : 21;

        const lanes: Array<{
            service: TimelineService;
            count: number;
            top: number;
            height: number;
            bars: Array<{ geom: BarGeometry; key: string }>;
        }> = [];

        let cursorY = topAxisHeight;
        const barsById = new Map<string, BarGeometry>();
        const itemsById = new Map<string, (typeof timedItems)[number]>();

        for (const service of TIMELINE_SERVICES) {
            const laneItems = timedItems.filter((i) => i.service === service);
            if (laneItems.length === 0) continue;
            const { positioned, rowCount } = packSubRows(laneItems);
            const laneHeight = rowCount * rowHeight + 14;
            const color = TIMELINE_SERVICE_META[service].color;

            // Compute bars first so each bar gets a non-overlapping touch hit box covering its cell
            const rawBars = positioned.map(({ item, subRow }) => {
                const start = item.startMinutes!;
                const end = item.endMinutes ?? start + 20;
                const rawLeft = x(start);
                const rawRight = x(end);
                const left = Math.min(plotRight - 4, Math.max(plotLeft, rawLeft));
                const right = Math.min(plotRight, Math.max(left + 4, rawRight - (rawRight - left > 6 ? 2.5 : 0)));
                const barWidth = Math.max(4, right - left);
                const barY = cursorY + 7 + subRow * rowHeight + (rowHeight - barHeight) / 2;
                const h12 = start % 720 === 0 ? 12 : Math.floor((start % 720) / 60);
                const timeText = barWidth >= 28 ? `${h12}:${String(start % 60).padStart(2, '0')}` : null;
                return {
                    item,
                    subRow,
                    left,
                    width: barWidth,
                    right: left + barWidth,
                    y: barY,
                    timeText,
                };
            });

            const bySubRow = new Map<number, typeof rawBars>();
            for (const b of rawBars) {
                const list = bySubRow.get(b.subRow) || [];
                list.push(b);
                bySubRow.set(b.subRow, list);
            }

            const bars = rawBars.map((b) => {
                const siblings = (bySubRow.get(b.subRow) || []).slice().sort((p, q) => p.left - q.left);
                const idx = siblings.findIndex((s) => s.item.id === b.item.id);
                const prev = idx > 0 ? siblings[idx - 1] : null;
                const next = idx < siblings.length - 1 ? siblings[idx + 1] : null;
                const hitX = prev ? Math.max(plotLeft, Math.min(b.left, (prev.right + b.left) / 2)) : plotLeft;
                const hitRight = next ? Math.min(plotRight, Math.max(b.right, (b.right + next.left) / 2)) : plotRight;
                const geom: BarGeometry = {
                    x: b.left,
                    y: b.y,
                    width: b.width,
                    height: barHeight,
                    hitX,
                    hitWidth: Math.max(4, hitRight - hitX),
                    hitY: b.y - (rowHeight - barHeight) / 2,
                    hitHeight: rowHeight,
                    color,
                    statusGroup: b.item.statusGroup,
                    label: `${b.item.guestName} · ${TIMELINE_SERVICE_META[b.item.service].singular} · ${b.item.rangeLabel} · ${b.item.statusLabel}`,
                    timeText: b.timeText,
                };
                barsById.set(b.item.id, geom);
                itemsById.set(b.item.id, b.item);
                return { geom, key: b.item.id };
            });

            lanes.push({ service, count: laneItems.length, top: cursorY, height: laneHeight, bars });
            cursorY += laneHeight;
        }

        const lanesBottom = cursorY > topAxisHeight ? cursorY : topAxisHeight + 24;
        const histTop = lanesBottom + 14;
        const histHeight = 40;
        const histBottom = histTop + histHeight;
        const axisLabelY = histBottom + 18;
        const svgHeight = axisLabelY + 10;

        const pixelsPerHour = plotWidth / ((domain[1] - domain[0]) / 60);
        const stepMinutes = pixelsPerHour >= (compact ? 35 : 56) ? 60 : 120;
        const firstTick = Math.ceil(domain[0] / stepMinutes) * stepMinutes;
        const ticks: number[] = [];
        for (let t = firstTick; t <= domain[1]; t += stepMinutes) ticks.push(t);

        return {
            compact,
            plotLeft,
            plotRight,
            topAxisHeight,
            lanesBottom,
            lanes,
            barsById,
            itemsById,
            histTop,
            histBottom,
            axisLabelY,
            svgHeight,
            x,
            ticks,
        };
    }, [width, domain, timedItems]);

    const maxBinTotal = max(bins, (b) => b.total) ?? 0;
    const yHist = useMemo(
        () => scaleLinear().domain([0, Math.max(1, maxBinTotal)]).range([chartGeometry?.histBottom ?? 0, chartGeometry?.histTop ?? 0]),
        [maxBinTotal, chartGeometry?.histBottom, chartGeometry?.histTop]
    );

    // Hover previews temporarily; pinned click selection stays until unpinned or Esc.
    const activeId = hoveredId ?? pinnedId;
    const activeTooltip = useMemo(() => {
        if (!activeId || !chartGeometry) return null;
        const geom = chartGeometry.barsById.get(activeId);
        const item = chartGeometry.itemsById.get(activeId);
        if (!geom || !item) return null;
        return { geom, item };
    }, [activeId, chartGeometry]);

    const handleDateChange = (date: string) => {
        setSelectedDate(date);
        setPinnedId(null);
        setHoveredId(null);
        setShowAllRows(false);
    };

    const handleFilterChange = (nextFilter: TimelineFilter) => {
        setFilter(nextFilter);
        setPinnedId(null);
        setHoveredId(null);
        setShowAllRows(false);
    };

    const dateLabel = new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });

    const displayedRows = showAllRows ? timedItems : timedItems.slice(0, LIST_PAGE_SIZE);

    return (
        <div className="space-y-4 md:space-y-6" data-testid="timeline-section">
            {/* Toolbar */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-col gap-3 short:flex-row short:items-center short:justify-between md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="shrink-0 rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
                            <CalendarRange size={22} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-lg font-bold tracking-tight text-slate-900">Daily Timeline</h2>
                            <p className="text-xs font-medium text-slate-500">
                                {dateLabel} · {isToday ? 'Today’s service day' : 'Historical service day'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {canUseCalendarPicker ? (
                            <ServiceDatePicker
                                selectedDate={selectedDate}
                                onDateChange={handleDateChange}
                                isAdmin={canUseCalendarPicker}
                            />
                        ) : (
                            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                                <button
                                    type="button"
                                    onClick={() => handleDateChange(shiftDateString(selectedDate, -1))}
                                    aria-label="Previous day"
                                    className="min-h-10 rounded-lg px-3 text-xs font-bold text-slate-600 hover:bg-white"
                                >
                                    Prev
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDateChange(shiftDateString(selectedDate, 1))}
                                    aria-label="Next day"
                                    disabled={isToday}
                                    className="min-h-10 rounded-lg px-3 text-xs font-bold text-slate-600 hover:bg-white disabled:opacity-40"
                                >
                                    Next
                                </button>
                            </div>
                        )}
                        {isToday && nowMinutes !== null && (
                            <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-rose-50 px-3 text-xs font-bold text-rose-700">
                                <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                                Now {formatMinutesClock(nowMinutes)}
                            </span>
                        )}
                    </div>
                </div>

                {/* Service filters */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 sm:gap-2">
                    {FILTER_OPTIONS.map((option) => {
                        const isActive = filter === option;
                        const label = option === 'all' ? 'All' : TIMELINE_SERVICE_META[option].label;
                        const count = option === 'all' ? totalUnfiltered : serviceCounts[option];
                        const dotColor = option === 'all' ? undefined : TIMELINE_SERVICE_META[option].color;
                        return (
                            <button
                                key={option}
                                type="button"
                                onClick={() => handleFilterChange(option)}
                                aria-pressed={isActive}
                                className={cn(
                                    'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors',
                                    isActive
                                        ? 'bg-emerald-700 text-white shadow-sm'
                                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                )}
                            >
                                {dotColor && (
                                    <span
                                        className="h-2 w-2 shrink-0 rounded-full"
                                        style={{ backgroundColor: isActive ? '#ffffff' : dotColor }}
                                        aria-hidden="true"
                                    />
                                )}
                                <span>{label}</span>
                                <span className={cn('text-[11px]', isActive ? 'text-emerald-100' : 'text-slate-400')}>
                                    {dateLoad.isReady ? count : '…'}
                                </span>
                            </button>
                        );
                    })}

                    <button
                        type="button"
                        onClick={() => { setShowCancelled(!showCancelled); setPinnedId(null); setHoveredId(null); setShowAllRows(false); }}
                        aria-pressed={showCancelled}
                        className={cn(
                            'inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
                            showCancelled
                                ? 'border-slate-300 bg-slate-100 text-slate-800'
                                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                        )}
                    >
                        {showCancelled ? 'Showing cancelled' : 'Cancelled hidden'}
                    </button>
                </div>
            </div>

            <DateLoadStatus status={dateLoad.status} label="services" onRetry={dateLoad.retry} />

            {/* Hidden, not unmounted, so the chart keeps measuring its width */}
            <div hidden={!dateLoad.isReady} className="space-y-4 md:space-y-6">
            {/* KPI summary cards */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3 short:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 short:p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 sm:text-xs">
                        <Activity size={14} className="text-emerald-600" /> Total items
                    </div>
                    <p className="mt-1 text-xl font-extrabold sm:text-2xl text-slate-900" data-testid="timeline-kpi-total">{stats.total}</p>
                    <p className="text-[11px] text-slate-500">{stats.timedCount} timed · {stats.unscheduledCount} queue</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 short:p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 sm:text-xs">
                        <CheckCircle2 size={14} className="text-emerald-600" /> Completed
                    </div>
                    <p className="mt-1 text-xl font-extrabold sm:text-2xl text-emerald-700" data-testid="timeline-kpi-completed">{stats.completed}</p>
                    <p className="text-[11px] text-slate-500">{stats.completionRate}% complete</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 short:p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 sm:text-xs">
                        <Clock size={14} className="text-sky-600" /> In progress
                    </div>
                    <p className="mt-1 text-xl font-extrabold sm:text-2xl text-sky-700" data-testid="timeline-kpi-active">{stats.active}</p>
                    <p className="text-[11px] text-slate-500">{stats.scheduled + stats.attention} ahead or waiting</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 short:p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 sm:text-xs">
                        <TrendingUp size={14} className="text-amber-600" /> Busiest window
                    </div>
                    <p className="mt-1 text-xl font-extrabold sm:text-2xl text-slate-900" data-testid="timeline-kpi-peak">
                        {peakBin ? formatMinutesClock(peakBin.start) : '—'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                        {peakBin ? `${peakBin.total} items in 30 min` : 'No timed items'}
                    </p>
                </div>
            </div>

            {/* Swimlane timeline chart card */}
            <div data-testid="timeline-chart-card" className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Service schedule</h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block h-3 w-3 rounded-sm bg-slate-700" aria-hidden="true" /> Done / active
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block h-3 w-3 rounded-sm border border-slate-500 bg-slate-200" aria-hidden="true" /> Scheduled
                        </span>
                        {showCancelled && (
                            <span className="inline-flex items-center gap-1.5">
                                <span className="inline-block h-3 w-3 rounded-sm border border-dashed border-slate-500 bg-slate-100" aria-hidden="true" /> Cancelled
                            </span>
                        )}
                    </div>
                </div>

                <div ref={containerRef} className="relative" data-testid="timeline-chart-wrapper">
                    {width <= 0 ? (
                        <div className="h-64 w-full animate-pulse rounded-xl bg-slate-50" />
                    ) : visibleItems.length === 0 ? (
                        <div className="py-12 text-center">
                            <History size={36} className="mx-auto mb-3 text-slate-300" />
                            <p className="text-sm font-bold text-slate-700">No services for this view</p>
                            <p className="mt-1 text-xs text-slate-500">Try another service filter, show cancelled items, or pick a different date.</p>
                        </div>
                    ) : timedItems.length === 0 && chartGeometry ? (
                        <div className="py-10 text-center">
                            <Clock size={32} className="mx-auto mb-3 text-amber-400" />
                            <p className="text-sm font-bold text-slate-700">No timed slots for this filter</p>
                            <p className="mt-1 text-xs text-slate-500">All matching items are in the unscheduled queue below.</p>
                        </div>
                    ) : chartGeometry ? (
                        <>
                            <svg
                                width={width}
                                height={chartGeometry.svgHeight}
                                viewBox={`0 0 ${width} ${chartGeometry.svgHeight}`}
                                role="img"
                                aria-label={`Service timeline chart for ${dateLabel}`}
                                data-testid="timeline-chart-svg"
                                className="block max-w-full select-none"
                            >
                                {/* Lane row bands */}
                                {chartGeometry.lanes.map((lane, idx) => (
                                    <rect
                                        key={`band-${lane.service}`}
                                        x={0}
                                        y={lane.top}
                                        width={width}
                                        height={lane.height}
                                        fill={idx % 2 === 0 ? '#ffffff' : '#f8fafc'}
                                    />
                                ))}

                                {/* Plot backdrop */}
                                <rect
                                    x={chartGeometry.plotLeft}
                                    y={chartGeometry.topAxisHeight}
                                    width={chartGeometry.plotRight - chartGeometry.plotLeft}
                                    height={chartGeometry.lanesBottom - chartGeometry.topAxisHeight}
                                    fill="#f8fafc"
                                    rx={8}
                                />

                                {/* Vertical hour gridlines */}
                                {chartGeometry.ticks.map((t) => {
                                    const tx = chartGeometry.x(t);
                                    return (
                                        <line
                                            key={`grid-${t}`}
                                            x1={tx}
                                            x2={tx}
                                            y1={chartGeometry.topAxisHeight}
                                            y2={chartGeometry.histBottom}
                                            stroke="#e2e8f0"
                                            strokeWidth={1}
                                        />
                                    );
                                })}

                                {/* Top clock ticks */}
                                {chartGeometry.ticks.map((t) => {
                                    const tx = chartGeometry.x(t);
                                    return (
                                        <text
                                            key={`label-${t}`}
                                            data-axis-tick="top"
                                            x={tx}
                                            y={19}
                                            textAnchor="middle"
                                            fontSize={chartGeometry.compact ? 10 : 11}
                                            fontWeight={600}
                                            fill="#475569"
                                        >
                                            {formatHourTick(t)}
                                        </text>
                                    );
                                })}

                                {/* Lanes: labels + bars */}
                                {chartGeometry.lanes.map((lane) => {
                                    const meta = TIMELINE_SERVICE_META[lane.service];
                                    const centerY = lane.top + lane.height / 2;
                                    return (
                                        <g key={lane.service} data-testid={`timeline-lane-${lane.service}`}>
                                            <line
                                                x1={0}
                                                x2={width}
                                                y1={lane.top + lane.height}
                                                y2={lane.top + lane.height}
                                                stroke="#f1f5f9"
                                                strokeWidth={1}
                                            />
                                            <circle cx={chartGeometry.compact ? 8 : 14} cy={centerY} r={3.5} fill={meta.color} />
                                            <text
                                                x={chartGeometry.compact ? 15 : 24}
                                                y={centerY + 4}
                                                fontSize={chartGeometry.compact ? 10.5 : 12}
                                                fontWeight={700}
                                                fill="#1e293b"
                                            >
                                                {meta.label}
                                            </text>
                                            {!chartGeometry.compact && (
                                                <text
                                                    x={chartGeometry.plotLeft - 10}
                                                    y={centerY + 4}
                                                    textAnchor="end"
                                                    fontSize={11}
                                                    fontWeight={700}
                                                    fill="#64748b"
                                                >
                                                    {lane.count}
                                                </text>
                                            )}

                                            {lane.bars.map(({ geom, key }) => {
                                                const isActive = activeId === key;
                                                const isSolid = geom.statusGroup === 'completed' || geom.statusGroup === 'active';
                                                const isCancelled = geom.statusGroup === 'cancelled';
                                                return (
                                                    <g
                                                        key={key}
                                                        data-testid={`timeline-bar-${key}`}
                                                        role="button"
                                                        tabIndex={0}
                                                        aria-label={geom.label}
                                                        onMouseEnter={() => { if (width >= 640) setHoveredId(key); }}
                                                        onMouseLeave={() => { if (width >= 640) setHoveredId((prev) => (prev === key ? null : prev)); }}
                                                        onClick={() => setPinnedId((prev) => (prev === key ? null : key))}
                                                        onFocus={() => { if (width >= 640) setHoveredId(key); }}
                                                        onBlur={() => { if (width >= 640) setHoveredId((prev) => (prev === key ? null : prev)); }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                setPinnedId((prev) => (prev === key ? null : key));
                                                            } else if (e.key === 'Escape') {
                                                                setPinnedId(null);
                                                                setHoveredId(null);
                                                            }
                                                        }}
                                                        className="cursor-pointer focus:outline-none"
                                                    >
                                                        <rect
                                                            x={geom.x}
                                                            y={geom.y}
                                                            width={geom.width}
                                                            height={geom.height}
                                                            rx={Math.min(5, geom.width / 2)}
                                                            fill={geom.color}
                                                            fillOpacity={isSolid ? 0.95 : isCancelled ? 0.06 : 0.14}
                                                            stroke={isActive ? '#0f172a' : geom.color}
                                                            strokeOpacity={isActive ? 1 : isSolid ? 0 : isCancelled ? 0.5 : 0.85}
                                                            strokeWidth={isActive ? 1.8 : isSolid ? 0 : 1.2}
                                                            strokeDasharray={isCancelled ? '3 2' : undefined}
                                                        />

                                                        {geom.timeText && !isCancelled && (
                                                            <text
                                                                x={geom.x + geom.width / 2}
                                                                y={geom.y + geom.height / 2 + 3.5}
                                                                textAnchor="middle"
                                                                fontSize={10}
                                                                fontWeight={700}
                                                                fill={isSolid ? '#ffffff' : geom.color}
                                                                pointerEvents="none"
                                                            >
                                                                {geom.timeText}
                                                            </text>
                                                        )}
                                                        <rect
                                                            x={geom.hitX}
                                                            y={geom.hitY}
                                                            width={geom.hitWidth}
                                                            height={geom.hitHeight}
                                                            fill="transparent"
                                                        />
                                                    </g>
                                                );
                                            })}
                                        </g>
                                    );
                                })}

                                {/* Now line (today only) */}
                                {nowInDomain && nowMinutes !== null && (
                                    <g pointerEvents="none">
                                        <line
                                            x1={chartGeometry.x(nowMinutes)}
                                            x2={chartGeometry.x(nowMinutes)}
                                            y1={chartGeometry.topAxisHeight}
                                            y2={chartGeometry.histBottom}
                                            stroke="#e11d48"
                                            strokeWidth={1.5}
                                            strokeDasharray="4 3"
                                        />
                                        <circle cx={chartGeometry.x(nowMinutes)} cy={chartGeometry.topAxisHeight} r={3.5} fill="#e11d48" />
                                    </g>
                                )}

                                {/* Stacked 30-minute volume strip */}
                                <text
                                    x={chartGeometry.compact ? 8 : 14}
                                    y={(chartGeometry.histTop + chartGeometry.histBottom) / 2 + 4}
                                    fontSize={chartGeometry.compact ? 10 : 11}
                                    fontWeight={700}
                                    fill="#64748b"
                                >
                                    Volume
                                </text>
                                {bins.map((b) => {
                                    const bx = chartGeometry.x(b.start) + 1;
                                    const bw = Math.max(1, chartGeometry.x(b.end) - chartGeometry.x(b.start) - 2);
                                    let cumulative = 0;
                                    const nonZeroServices = TIMELINE_SERVICES.filter((s) => b.byService[s] > 0)
                                        .map((s) => `${TIMELINE_SERVICE_META[s].label} ${b.byService[s]}`)
                                        .join(', ');
                                    return (
                                        <g key={`bin-${b.start}`}>
                                            <title>{`${formatMinutesRange(b.start, b.end)}: ${b.total} items${nonZeroServices ? ` (${nonZeroServices})` : ''}`}</title>
                                            {TIMELINE_SERVICES.map((s) => {
                                                const count = b.byService[s];
                                                if (count === 0) return null;
                                                const y1 = yHist(cumulative + count);
                                                const y2 = yHist(cumulative);
                                                cumulative += count;
                                                return (
                                                    <rect
                                                        key={`${b.start}-${s}`}
                                                        x={bx}
                                                        y={y1}
                                                        width={bw}
                                                        height={Math.max(0, y2 - y1)}
                                                        fill={TIMELINE_SERVICE_META[s].color}
                                                        fillOpacity={0.85}
                                                    />
                                                );
                                            })}
                                        </g>
                                    );
                                })}

                                {/* Bottom axis labels */}
                                {chartGeometry.ticks.map((t) => (
                                    <text
                                        key={`bottom-${t}`}
                                        data-axis-tick="bottom"
                                        x={chartGeometry.x(t)}
                                        y={chartGeometry.axisLabelY}
                                        textAnchor="middle"
                                        fontSize={10}
                                        fill="#64748b"
                                    >
                                        {formatHourTick(t)}
                                    </text>
                                ))}
                            </svg>

                            {/* Detail inspector below chart: updates on hover (desktop) or tap (all devices) */}
                            <div
                                className={cn(
                                    'mt-3 min-h-[74px] rounded-xl border px-3 py-2.5 transition-colors sm:px-3.5',
                                    activeTooltip ? 'border-slate-200 bg-slate-50' : 'border-dashed border-slate-200 bg-slate-50/50'
                                )}
                            >
                                {activeTooltip ? (
                                    <div data-testid="timeline-tooltip" role="status">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: TIMELINE_SERVICE_META[activeTooltip.item.service].color }}>
                                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeTooltip.geom.color }} aria-hidden="true" />
                                                {TIMELINE_SERVICE_META[activeTooltip.item.service].singular}
                                            </span>
                                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', STATUS_BADGE_CLASSES[activeTooltip.item.statusGroup])}>
                                                {activeTooltip.item.statusLabel}
                                            </span>
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                            <p className="text-sm font-extrabold text-slate-900">{activeTooltip.item.guestName}</p>
                                            <p className="text-xs font-bold text-slate-700">{activeTooltip.item.rangeLabel}</p>
                                        </div>
                                        <p className="mt-0.5 text-xs text-slate-500">{activeTooltip.item.detail}</p>
                                    </div>
                                ) : (
                                    <div className="flex min-h-[52px] items-center justify-center text-center text-xs font-medium text-slate-400">
                                        {width >= 640
                                            ? 'Tap or hover a bar to preview · click to pin'
                                            : 'Tap any bar above to see guest, time, and status'}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : null}
                </div>
            </div>

            {/* Chronological schedule list */}
            {visibleItems.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="timeline-list-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                        <h3 className="text-sm font-bold text-slate-900">Schedule &amp; activity</h3>
                        <span className="text-xs font-medium text-slate-500">{timedItems.length} timed items · sorted by time</span>
                    </div>

                    {queueItems.length > 0 && (
                        <div className="border-b border-amber-100 bg-amber-50/60 px-4 py-3" data-testid="timeline-queue">
                            <p className="text-xs font-bold text-amber-900">Queue &amp; unscheduled ({queueItems.length})</p>
                            <ul className="mt-2 flex flex-wrap gap-1.5">
                                {queueItems.map((item) => (
                                    <li
                                        key={item.id}
                                        className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                                    >
                                        <span className="font-bold">{item.guestName}</span>
                                        <span className="text-slate-400">·</span>
                                        <span className="text-slate-600">{TIMELINE_SERVICE_META[item.service].singular}</span>
                                        <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', STATUS_BADGE_CLASSES[item.statusGroup])}>
                                            {item.statusLabel}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {timedItems.length > 0 && (
                        <>
                            <ol className="divide-y divide-slate-100" data-testid="timeline-rows">
                                {displayedRows.map((item) => {
                                    const meta = TIMELINE_SERVICE_META[item.service];
                                    const Icon = SERVICE_ICONS[item.service];
                                    return (
                                        <li key={item.id} data-testid={`timeline-row-${item.id}`} className="flex items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-4">
                                            <div className="w-16 shrink-0 whitespace-nowrap text-xs font-bold text-slate-900 sm:text-sm">
                                                {item.timeLabel}
                                            </div>
                                            <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.iconBgClass)}>
                                                <Icon size={17} aria-hidden="true" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="break-words text-sm font-bold text-slate-900">{item.guestName}</p>
                                                <p className="truncate text-xs text-slate-500" title={item.detail}>{item.detail}</p>
                                            </div>
                                            <span className={cn('shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-bold sm:text-[11px]', STATUS_BADGE_CLASSES[item.statusGroup])}>
                                                {item.statusLabel}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ol>
                            {timedItems.length > LIST_PAGE_SIZE && (
                                <button
                                    type="button"
                                    onClick={() => setShowAllRows((prev) => !prev)}
                                    className="min-h-11 w-full border-t border-slate-100 bg-slate-50 py-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-slate-100"
                                >
                                    {showAllRows ? 'Show fewer items' : `Show all ${timedItems.length} items`}
                                </button>
                            )}
                        </>
                    )}
                </div>
            )}
            </div>
        </div>
    );
}
