'use client';

import { useEffect, useState } from 'react';
import { ChartNoAxesColumn, ChevronDown, RefreshCw } from 'lucide-react';
import { formatDateForDisplay } from '@/lib/utils/date';

interface ShowerReport {
    start: string;
    end: string;
    guests: { name: string; count: number }[];
}

export function TopShowerGuests() {
    const [expanded, setExpanded] = useState(false);
    const [revision, setRevision] = useState(0);

    return (
        <section className="rounded-xl border border-slate-200 bg-white">
            <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
                className="group flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm text-slate-700 hover:bg-slate-50"
            >
                <ChartNoAxesColumn size={18} aria-hidden="true" className="shrink-0 text-sky-700" />
                <span className="flex flex-1 flex-wrap items-baseline gap-x-3">
                    <span className="font-semibold">Top 30 shower guests</span>
                    <span className="text-slate-600">Last 90 days</span>
                </span>
                <ChevronDown size={16} aria-hidden="true" className="shrink-0 group-aria-expanded:rotate-180" />
            </button>
            {expanded && <ShowerTotals key={revision} onRefresh={() => setRevision(n => n + 1)} />}
        </section>
    );
}

function ShowerTotals({ onRefresh }: { onRefresh: () => void }) {
    const [report, setReport] = useState<ShowerReport | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const response = await fetch('/api/showers/top-guests', { signal: controller.signal, cache: 'no-store' });
                if (!response.ok) throw new Error('Could not load shower totals');
                const data: ShowerReport = await response.json();
                if (!controller.signal.aborted) setReport(data);
            } catch {
                if (!controller.signal.aborted) setFailed(true);
            }
        }
        void load();
        return () => controller.abort();
    }, []);

    if (!report && !failed) {
        return <p role="status" className="px-4 pb-4 text-sm text-slate-600">Loading shower totals…</p>;
    }

    const dateFormat = { month: 'short', day: 'numeric', year: 'numeric' } as const;
    return (
        <div className="border-t border-slate-200 text-sm text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-x-2 px-4 py-1">
                {report ? (
                    <p>{formatDateForDisplay(report.start, dateFormat)} – {formatDateForDisplay(report.end, dateFormat)}</p>
                ) : (
                    <p role="alert">Couldn’t load shower totals.</p>
                )}
                <button type="button" onClick={onRefresh} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-sky-700 hover:underline">
                    <RefreshCw size={14} aria-hidden="true" />
                    {failed ? 'Try again' : 'Refresh'}
                </button>
            </div>
            {report && (report.guests.length === 0 ? (
                <p className="px-4 pb-4">No completed showers in the last 90 days.</p>
            ) : (
                <table className="w-full text-left tabular-nums">
                    <caption className="sr-only">Completed showers by guest in the last 90 days</caption>
                    <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                            <th scope="col" className="w-10 px-3 py-2 text-center">#</th>
                            <th scope="col" className="py-2">Guest</th>
                            <th scope="col" className="px-3 py-2 text-right">Showers</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {report.guests.map(({ name, count }, index) => (
                            <tr key={index}>
                                <td className="px-3 py-2 text-center text-slate-600">{index + 1}</td>
                                <th scope="row" className="py-2 font-medium text-slate-900 wrap-anywhere">{name}</th>
                                <td className="px-3 py-2 text-right font-semibold text-sky-800">{count}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ))}
        </div>
    );
}
