'use client';

import { useMemo } from 'react';
import {
    Activity,
    AlertTriangle,
    Clock,
    Languages,
    ShieldCheck,
    Timer,
    TrendingUp,
    Users,
} from 'lucide-react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { MAX_PARENTS_PER_HOLIDAY_SLOT } from '@/lib/holiday/constants';
import { computeHolidayEventAnalytics } from '@/lib/holiday/eventAnalytics';
import type { HolidayRegistration } from '@/types/holiday';

export interface HolidayEventAnalyticsReportProps {
    registrations: HolidayRegistration[];
    variant?: 'staff' | 'board';
    referenceDate?: string;
}

const INSIGHT_STYLES = {
    emerald: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
    sky: 'border-sky-200 bg-sky-50/70 text-sky-950',
    amber: 'border-amber-200 bg-amber-50/70 text-amber-950',
    rose: 'border-rose-200 bg-rose-50/70 text-rose-950',
} as const;

function formatSignedMinutes(value: number | null): string {
    if (value === null) return '—';
    if (value === 0) return '0 min';
    return value > 0 ? `+${value} min` : `${value} min`;
}

function formatDuration(value: number | null): string {
    if (value === null) return '—';
    return `${value} min`;
}

export function HolidayEventAnalyticsReport({
    registrations,
    variant = 'board',
    referenceDate,
}: HolidayEventAnalyticsReportProps) {
    const isStaff = variant === 'staff';
    const analytics = useMemo(
        () =>
            computeHolidayEventAnalytics(registrations, {
                includeIdentifiers: isStaff,
                referenceDate,
            }),
        [registrations, isStaff, referenceDate]
    );

    if (analytics.checkedInCount === 0) {
        return (
            <section
                data-testid={`holiday-event-analytics-${variant}`}
                className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-2"
            >
                <Activity className="mx-auto size-8 text-slate-300" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">Event Operations &amp; Timing Analytics</h3>
                <p className="text-sm text-slate-500">
                    Timing metrics will appear once families begin checking in.
                </p>
            </section>
        );
    }

    const { arrival, duration, attendance, waitlist, peakConcurrency, peakWave, waves, languages, insights } = analytics;

    return (
        <section
            data-testid={`holiday-event-analytics-${variant}`}
            className="space-y-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <Activity className="size-5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <h3 className="text-lg font-extrabold tracking-tight text-slate-900">
                            Event Operations &amp; Timing Analytics
                        </h3>
                        {!isStaff && (
                            <span
                                data-testid="analytics-deidentified-badge"
                                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
                            >
                                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                                De-identified
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-500">
                        {isStaff
                            ? 'Arrival punctuality, check-in to gift card timing, throughput waves, and outliers across checked-in families.'
                            : 'Aggregate arrival punctuality, service flow, throughput waves, and planning insights. Names, ticket numbers, phones, notes, and card serials are omitted.'}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-800">
                        <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Arrival Punctuality</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {formatSignedMinutes(arrival.medianDeltaFromStartMins)}
                    </div>
                    <p className="text-xs font-semibold text-sky-900">
                        Median vs slot start · {arrival.earlyPct}% early · {arrival.onTimePct}% in window · {arrival.latePct}% late
                    </p>
                    <p className="text-[11px] text-slate-600">
                        {arrival.lateCount} late (avg {formatDuration(arrival.avgLateMins)} past slot end)
                    </p>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        <Timer className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Check-In → GC Time</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {formatDuration(duration.medianMins)}
                    </div>
                    <p className="text-xs font-semibold text-emerald-900">
                        Median · P90 {formatDuration(duration.p90Mins)} · Typical avg {formatDuration(duration.typicalAvgMins)}
                    </p>
                    <p className="text-[11px] text-slate-600">
                        {duration.sampleCount} families with cards · {duration.postEditCount} over 30 min
                    </p>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                        <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Peak Floor Load</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {peakConcurrency.peakFamilies}
                    </div>
                    <p className="text-xs font-semibold text-amber-900">
                        Families shopping at once{peakConcurrency.peakTimeLabel ? ` (${peakConcurrency.peakTimeLabel})` : ''}
                    </p>
                    <p className="text-[11px] text-slate-600">
                        {peakWave ? `Peak 20-min wave: ${peakWave.count} check-ins at ${peakWave.label}` : 'No wave data yet'}
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                        <Users className="size-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                        <span>Attendance &amp; Waitlist</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {attendance.overallAttendanceRate}%
                    </div>
                    <p className="text-xs font-semibold text-slate-800">
                        {attendance.totalScheduledCheckedIn}/{attendance.totalScheduledBooked} scheduled · {attendance.totalNoShows} no-shows
                    </p>
                    <p className="text-[11px] text-slate-600">
                        Waitlist: {waitlist.checkedIn}/{waitlist.total} served ({waitlist.remaining} remaining)
                    </p>
                </div>
            </div>

            {insights.length > 0 && (
                <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Insights for Future Events
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {insights.map((insight) => (
                            <div
                                key={insight.title}
                                className={`rounded-xl border p-3 text-xs space-y-1 ${INSIGHT_STYLES[insight.tone]}`}
                            >
                                <div className="font-bold">{insight.title}</div>
                                <p className="leading-snug opacity-90">{insight.detail}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div>
                        <h4 className="text-sm font-bold text-slate-900">Arrival Timing vs Assigned Slot</h4>
                        <p className="text-xs text-slate-500">
                            Scheduled families (n={arrival.sampleCount}). Early means checked in before slot start; late means after slot end.
                        </p>
                    </div>
                    <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={arrival.buckets} margin={{ top: 8, right: 8, left: -20, bottom: 16 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} interval={0} angle={-15} textAnchor="end" />
                                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                                <Tooltip formatter={(value) => [`${value ?? 0} families`, 'Count']} />
                                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                                    {arrival.buckets.map((bucket) => (
                                        <Cell key={bucket.label} fill={bucket.color} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div>
                        <h4 className="text-sm font-bold text-slate-900">Check-In to Gift Card Duration</h4>
                        <p className="text-xs text-slate-500">
                            Time from check-in to last card save. Durations over 30 min may include later card edits.
                        </p>
                    </div>
                    <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={duration.buckets} margin={{ top: 8, right: 8, left: -20, bottom: 16 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                                <Tooltip formatter={(value) => [`${value ?? 0} families`, 'Count']} />
                                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                                    {duration.buckets.map((bucket) => (
                                        <Cell key={bucket.label} fill={bucket.color} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div>
                        <h4 className="text-sm font-bold text-slate-900">Shopping-to-GC Time by Family Size</h4>
                        <p className="text-xs text-slate-500">
                            Typical sessions (45 min or less) comparing median and average duration.
                        </p>
                    </div>
                    {duration.byFamilySize.length === 0 ? (
                        <div className="h-56 flex items-center justify-center text-xs text-slate-600">
                            No typical-duration sessions recorded yet.
                        </div>
                    ) : (
                        <div className="h-56 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={duration.byFamilySize} margin={{ top: 8, right: 8, left: -20, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <Tooltip formatter={(value, name) => [`${value ?? 0} min`, name === 'medianMins' ? 'Median' : 'Average']} />
                                    <Legend formatter={(value) => (value === 'medianMins' ? 'Median' : 'Average')} wrapperStyle={{ fontSize: '11px' }} />
                                    <Bar dataKey="medianMins" fill="#10B981" radius={[6, 6, 0, 0]} />
                                    <Bar dataKey="avgMins" fill="#0EA5E9" radius={[6, 6, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div>
                        <h4 className="text-sm font-bold text-slate-900">Actual Check-In Waves (20-Min Windows)</h4>
                        <p className="text-xs text-slate-500">
                            All check-ins including waitlist vs the {MAX_PARENTS_PER_HOLIDAY_SLOT}-family slot capacity line.
                        </p>
                    </div>
                    <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={waves} margin={{ top: 8, right: 8, left: -20, bottom: 16 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748B' }} interval={1} angle={-25} textAnchor="end" />
                                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                                <Tooltip formatter={(value) => [`${value ?? 0} check-ins`, 'Actual']} />
                                <ReferenceLine y={MAX_PARENTS_PER_HOLIDAY_SLOT} stroke="#E11D48" strokeDasharray="4 4" />
                                <Bar dataKey="actualCheckIns" fill="#6366F1" radius={[6, 6, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900">Slot Attendance &amp; No-Shows</h4>
                        <span className="text-xs font-semibold text-slate-600">
                            Morning (&lt;11:20 AM): {attendance.morningNoShows} · Afternoon (≥11:20 AM): {attendance.afternoonNoShows}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                        {attendance.slots.map((slot) => (
                            <div
                                key={slot.slotId}
                                className={`rounded-lg border p-2 text-xs ${
                                    slot.noShows > 0
                                        ? 'border-amber-200 bg-amber-50/60'
                                        : 'border-slate-200 bg-slate-50'
                                }`}
                            >
                                <div className="font-bold text-slate-800">{slot.label}</div>
                                <div className="mt-0.5 tabular-nums text-slate-700">
                                    {slot.checkedIn}/{slot.booked} ({slot.attendanceRate}%)
                                </div>
                                {slot.noShows > 0 && (
                                    <div className="text-[10px] font-bold text-amber-800">
                                        {slot.noShows} no-show{slot.noShows === 1 ? '' : 's'}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center gap-1.5">
                        <Languages className="size-4 text-slate-500 shrink-0" aria-hidden="true" />
                        <h4 className="text-sm font-bold text-slate-900">Registration Languages</h4>
                    </div>
                    <div className="space-y-2.5">
                        {languages.map((lang) => (
                            <div key={lang.code} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-slate-700">{lang.label}</span>
                                    <span className="font-bold text-slate-900 tabular-nums">
                                        {lang.count} ({lang.pct}%)
                                    </span>
                                </div>
                                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-emerald-600"
                                        style={{ width: `${lang.pct}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {isStaff ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                        <h4 className="text-sm font-bold text-slate-900">Arrival Outliers (Staff View)</h4>
                        {arrival.earliestOutliers.length === 0 && arrival.latestOutliers.length === 0 ? (
                            <p className="text-xs text-slate-600">No notable arrival outliers recorded.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-slate-500">
                                            <th className="py-1.5 pr-2">Ticket / Family</th>
                                            <th className="py-1.5 pr-2">Slot</th>
                                            <th className="py-1.5 pr-2">Checked In</th>
                                            <th className="py-1.5 text-right">Offset</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {arrival.earliestOutliers.map((entry) => (
                                            <tr key={`early-${entry.ticketNumber}`}>
                                                <td className="py-1.5 pr-2 font-medium text-slate-900">
                                                    #{entry.ticketNumber} · {entry.parentName}
                                                </td>
                                                <td className="py-1.5 pr-2 text-slate-600">{entry.timeSlot}</td>
                                                <td className="py-1.5 pr-2 tabular-nums text-slate-700">{entry.checkedInLabel}</td>
                                                <td className="py-1.5 text-right font-bold tabular-nums text-sky-700">
                                                    {Math.abs(entry.deltaFromStartMins)}m early
                                                </td>
                                            </tr>
                                        ))}
                                        {arrival.latestOutliers.map((entry) => (
                                            <tr key={`late-${entry.ticketNumber}`}>
                                                <td className="py-1.5 pr-2 font-medium text-slate-900">
                                                    #{entry.ticketNumber} · {entry.parentName}
                                                </td>
                                                <td className="py-1.5 pr-2 text-slate-600">{entry.timeSlot}</td>
                                                <td className="py-1.5 pr-2 tabular-nums text-slate-700">{entry.checkedInLabel}</td>
                                                <td className="py-1.5 text-right font-bold tabular-nums text-rose-700">
                                                    {entry.deltaFromEndMins}m late
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                        <h4 className="text-sm font-bold text-slate-900">Gift Card Timing Outliers (Staff View)</h4>
                        {duration.fastestOutliers.length === 0 && duration.longestOutliers.length === 0 ? (
                            <p className="text-xs text-slate-600">No gift card durations recorded yet.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-slate-500">
                                            <th className="py-1.5 pr-2">Ticket / Family</th>
                                            <th className="py-1.5 pr-2">Kids / Cards</th>
                                            <th className="py-1.5 text-right">Duration</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {duration.longestOutliers.map((entry) => (
                                            <tr key={`long-${entry.ticketNumber}`}>
                                                <td className="py-1.5 pr-2 font-medium text-slate-900">
                                                    #{entry.ticketNumber} · {entry.parentName}
                                                    {entry.likelyPostEdit && (
                                                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                                            <AlertTriangle className="size-2.5" aria-hidden="true" />
                                                            Likely post-edit
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-1.5 pr-2 text-slate-600 tabular-nums">
                                                    {entry.childrenCount} kids · {entry.cardCount} cards
                                                </td>
                                                <td className="py-1.5 text-right font-bold tabular-nums text-rose-700">
                                                    {entry.durationMins} min
                                                </td>
                                            </tr>
                                        ))}
                                        {duration.fastestOutliers.map((entry) => (
                                            <tr key={`fast-${entry.ticketNumber}`}>
                                                <td className="py-1.5 pr-2 font-medium text-slate-900">
                                                    #{entry.ticketNumber} · {entry.parentName}
                                                </td>
                                                <td className="py-1.5 pr-2 text-slate-600 tabular-nums">
                                                    {entry.childrenCount} kids · {entry.cardCount} cards
                                                </td>
                                                <td className="py-1.5 text-right font-bold tabular-nums text-emerald-700">
                                                    {entry.durationMins} min
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <div
                    data-testid="analytics-deidentified-outliers"
                    className="grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-xs">
                        <h4 className="text-sm font-bold text-slate-900">Arrival Timing Range (De-identified)</h4>
                        <p className="text-slate-700">
                            Earliest check-in:{' '}
                            <span className="font-bold tabular-nums">
                                {arrival.earliestOutliers[0]
                                    ? `${Math.abs(arrival.earliestOutliers[0].deltaFromStartMins)} min before slot`
                                    : '—'}
                            </span>
                        </p>
                        <p className="text-slate-700">
                            Latest check-in:{' '}
                            <span className="font-bold tabular-nums">
                                {arrival.latestOutliers[0]
                                    ? `${arrival.latestOutliers[0].deltaFromEndMins} min after slot end`
                                    : '—'}
                            </span>
                        </p>
                        <p className="text-slate-600">
                            Notable early (≥10 min): {arrival.earliestOutliers.length} · Past slot end: {arrival.lateCount}
                        </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-xs">
                        <h4 className="text-sm font-bold text-slate-900">Gift Card Timing Range (De-identified)</h4>
                        <p className="text-slate-700">
                            Fastest recorded:{' '}
                            <span className="font-bold tabular-nums">{formatDuration(duration.minMins)}</span>
                            {' · '}Longest recorded:{' '}
                            <span className="font-bold tabular-nums">{formatDuration(duration.maxMins)}</span>
                        </p>
                        <p className="text-slate-600">
                            Typical avg (≤45 min): {formatDuration(duration.typicalAvgMins)} · Overall avg: {formatDuration(duration.overallAvgMins)}
                        </p>
                        <p className="text-slate-600">
                            Sessions over 30 min (likely post-event edits): {duration.postEditCount}
                        </p>
                    </div>
                </div>
            )}
        </section>
    );
}
