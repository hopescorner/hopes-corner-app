'use client';

import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { useGuestsStore } from '@/stores/useGuestsStore';

export const WARNING_SEVERITY_META: Record<number, { label: string; pill: string; dot: string }> = {
    1: { label: 'Low', pill: 'bg-yellow-100 text-yellow-900 border-yellow-300 dark:bg-yellow-950/60 dark:text-yellow-200 dark:border-yellow-700', dot: 'bg-yellow-500' },
    2: { label: 'Med', pill: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700', dot: 'bg-amber-500' },
    3: { label: 'High', pill: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-200 dark:border-red-700', dot: 'bg-red-500' },
};

export function getActiveWarnings(warnings: any[], guestId: string) {
    return (warnings || []).filter((w: any) => w.guestId === guestId && w.active !== false);
}

export function getMaxWarningSeverity(activeWarnings: any[]): number {
    let max = 0;
    for (const w of activeWarnings) {
        const s = typeof w.severity === 'number' ? w.severity : 1;
        if (s > max) max = s;
    }
    return max;
}

export function GuestWarningBadge({
    guestId,
    fallbackCount,
    onExpand,
}: {
    guestId: string;
    fallbackCount: number;
    onExpand: () => void;
}) {
    const warnings = useGuestsStore((s) => s.warnings);
    const activeWarnings = useMemo(() => getActiveWarnings(warnings || [], guestId), [warnings, guestId]);
    const count = Math.max(activeWarnings.length, fallbackCount ?? 0);
    const maxSeverity = useMemo(() => getMaxWarningSeverity(activeWarnings), [activeWarnings]);

    if (count <= 0) return null;

    const tooltip =
        activeWarnings.length > 0
            ? activeWarnings
                  .slice(0, 3)
                  .map((w: any) => `• [${WARNING_SEVERITY_META[w.severity || 1]?.label || 'Low'}] ${w.message}`)
                  .join('\n') + (activeWarnings.length > 3 ? `\n+${activeWarnings.length - 3} more — tap to view` : '\nTap to view')
            : `${count} active warning${count === 1 ? '' : 's'} — tap to view`;

    const severityStyle =
        maxSeverity >= 3
            ? 'bg-red-100 text-red-800 border-red-300 hover:bg-red-200 dark:bg-red-950 dark:text-red-200 dark:border-red-800 dark:hover:bg-red-900'
            : maxSeverity === 2
              ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800 dark:hover:bg-amber-900'
              : 'bg-yellow-50 text-yellow-900 border-yellow-300 hover:bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-200 dark:border-yellow-800 dark:hover:bg-yellow-900';

    return (
        <button
            type="button"
            data-testid="warning-badge"
            title={tooltip}
            aria-label={`${count} active warning${count === 1 ? '' : 's'}${maxSeverity >= 3 ? ', includes high severity' : ''}. Activate to view warnings.`}
            onClick={(e) => {
                e.stopPropagation();
                onExpand();
            }}
            className={cn(
                'inline-flex min-h-7 items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer',
                severityStyle,
                maxSeverity >= 3 && 'animate-pulse'
            )}
        >
            <AlertTriangle size={11} aria-hidden="true" />
            <span>{count}</span>
            <span>{count === 1 ? 'warning' : 'warnings'}</span>
            {maxSeverity >= 3 && <span className="uppercase tracking-wide">• high</span>}
        </button>
    );
}

export function GuestWarningsPanel({ guestId, onManage }: { guestId: string; onManage?: () => void }) {
    const warnings = useGuestsStore((s) => s.warnings);
    const activeWarnings = useMemo(() => getActiveWarnings(warnings || [], guestId), [warnings, guestId]);

    if (activeWarnings.length === 0) return null;

    const maxSeverity = getMaxWarningSeverity(activeWarnings);
    const containerStyle =
        maxSeverity >= 3
            ? 'bg-red-50/70 border-red-200 dark:bg-red-950/40 dark:border-red-800'
            : maxSeverity === 2
              ? 'bg-amber-50/70 border-amber-200 dark:bg-amber-950/40 dark:border-amber-800'
              : 'bg-yellow-50/70 border-yellow-200 dark:bg-yellow-950/40 dark:border-yellow-800';

    return (
        <div id={`warnings-${guestId}`} data-testid="warnings-panel" className={cn('p-3 rounded-xl border mx-4 my-3', containerStyle)}>
            <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle size={13} aria-hidden="true" className={maxSeverity >= 3 ? 'text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'} />
                    Warnings ({activeWarnings.length})
                </p>
                {onManage && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onManage();
                        }}
                        className="text-xs font-bold text-amber-800 hover:text-amber-950 hover:underline dark:text-amber-200 dark:hover:text-amber-100"
                    >
                        Manage
                    </button>
                )}
            </div>
            <ul className="space-y-2">
                {activeWarnings.map((warning: any) => {
                    const meta = WARNING_SEVERITY_META[warning.severity || 1] || WARNING_SEVERITY_META[1];
                    return (
                        <li key={warning.id} className="flex items-start gap-2 rounded-lg bg-white/90 border border-black/5 px-2.5 py-2 dark:bg-slate-900/80 dark:border-slate-700">
                            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', meta.dot)} aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className={cn('rounded-full border px-1.5 py-px text-[9px] font-extrabold uppercase', meta.pill)}>
                                        {meta.label}
                                    </span>
                                    {warning.createdAt && (
                                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                            {new Date(warning.createdAt).toLocaleDateString()}
                                        </span>
                                    )}
                                </div>
                                <p className="text-sm text-slate-800 dark:text-slate-100 mt-0.5 break-words">{warning.message}</p>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
