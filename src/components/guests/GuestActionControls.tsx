'use client';

import React from 'react';
import { RotateCcw, Ban, Check, Home } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export interface UndoButtonProps {
    title: string;
    label: string;
    onClick: (event: React.MouseEvent) => void;
    disabled?: boolean;
    className?: string;
}

export function UndoButton({
    title,
    label,
    onClick,
    disabled = false,
    className,
}: UndoButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={title}
            aria-label={label}
            className={cn(
                'flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-2.5 text-orange-800 transition-all hover:bg-orange-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200 dark:hover:bg-orange-900/70',
                className
            )}
        >
            <RotateCcw size={16} aria-hidden="true" />
        </button>
    );
}

export interface CompletedActionPillProps {
    label: string;
    detail?: string;
    tone?: 'success' | 'warning';
    undoLabel?: string;
    onUndo?: (event: React.MouseEvent) => void;
    disabled?: boolean;
    title?: string;
    className?: string;
}

export function CompletedActionPill({
    label,
    detail,
    tone = 'success',
    undoLabel,
    onUndo,
    disabled = false,
    title,
    className,
}: CompletedActionPillProps) {
    const isWarning = tone === 'warning';

    return (
        <div
            title={title}
            className={cn(
                'inline-flex min-h-[44px] items-center overflow-hidden rounded-xl border text-xs font-bold shadow-xs',
                isWarning
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100',
                className
            )}
        >
            <span className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2">
                <Check
                    size={15}
                    strokeWidth={2.5}
                    aria-hidden="true"
                    className={cn(
                        'shrink-0',
                        isWarning ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                    )}
                />
                <span>{label}</span>
                {detail && (
                    <>
                        <span aria-hidden="true" className="opacity-60">·</span>
                        <span className="font-bold">{detail}</span>
                    </>
                )}
            </span>
            {onUndo && undoLabel && (
                <>
                    <span
                        aria-hidden="true"
                        className={cn(
                            'h-6 w-px shrink-0',
                            isWarning ? 'bg-amber-200 dark:bg-amber-800' : 'bg-emerald-200 dark:bg-emerald-800'
                        )}
                    />
                    <button
                        type="button"
                        onClick={onUndo}
                        disabled={disabled}
                        title={undoLabel}
                        aria-label={undoLabel}
                        className={cn(
                            'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 px-2.5 py-2 text-xs font-bold transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50',
                            isWarning
                                ? 'text-amber-900 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900/60'
                                : 'text-emerald-900 hover:bg-emerald-100 dark:text-emerald-100 dark:hover:bg-emerald-900/60'
                        )}
                    >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Undo</span>
                    </button>
                </>
            )}
        </div>
    );
}

export interface DisabledActionProps {
    label: string;
    reason: string;
    tone?: 'restriction' | 'shelter' | 'neutral';
    title?: string;
    className?: string;
}

export function DisabledAction({
    label,
    reason,
    tone = 'restriction',
    title,
    className,
}: DisabledActionProps) {
    const toneStyle =
        tone === 'shelter'
            ? 'border-cyan-200 bg-cyan-50 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200'
            : tone === 'neutral'
              ? 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200';

    const Icon = tone === 'shelter' ? Home : Ban;

    return (
        <div
            title={title}
            role="note"
            className={cn(
                'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2 cursor-not-allowed select-none',
                toneStyle,
                className
            )}
        >
            <Icon size={15} aria-hidden="true" />
            <span className="text-xs font-bold leading-tight">{label}</span>
            <span className="text-xs font-semibold leading-tight">· {reason}</span>
        </div>
    );
}
