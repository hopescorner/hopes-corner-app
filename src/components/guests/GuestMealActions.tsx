'use client';

import React from 'react';
import { Utensils, Loader2, Plus } from 'lucide-react';
import { UndoButton, DisabledAction, CompletedActionPill } from './GuestActionControls';
import { MAX_TOTAL_MEALS_PER_DAY } from '@/lib/constants/constants';

export interface GuestMealActionsProps {
    guest: any;
    pendingSync?: boolean;
    todayMeal: boolean;
    baseMealCount: number;
    extraMealsCount: number;
    totalMeals: number;
    hasReachedMealLimit: boolean;
    hasReachedExtraMealLimit: boolean;
    isBannedFromMeals: boolean;
    isPending: boolean;
    mealAction?: { id: string };
    extraMealAction?: { id: string };
    onMealAdd: (e: React.MouseEvent, count: number) => void;
    onExtraMealAdd: (e: React.MouseEvent) => void;
    onUndo: (e: React.MouseEvent | undefined, actionId: string, label: string) => void;
}

export function GuestMealActions({
    pendingSync,
    todayMeal,
    baseMealCount,
    extraMealsCount,
    totalMeals,
    hasReachedMealLimit,
    hasReachedExtraMealLimit,
    isBannedFromMeals,
    isPending,
    mealAction,
    extraMealAction,
    onMealAdd,
    onExtraMealAdd,
    onUndo,
}: GuestMealActionsProps) {
    if (isBannedFromMeals) {
        return <DisabledAction label="Meals" reason="Banned" title="Banned from meals" tone="restriction" />;
    }

    if (pendingSync) {
        return <DisabledAction label="Meals" reason="Pending sync" title="Waiting for the queued meal to sync" tone="neutral" />;
    }

    if (!todayMeal) {
        return (
            <div className="inline-flex max-sm:w-full max-sm:[&>button]:flex-1 [&>button:first-child]:rounded-r-none [&>button:last-child]:rounded-l-none [&>button+button]:-ml-px [&>button:focus-visible]:z-10">
                {[1, 2].map((count) => (
                    <button
                        key={count}
                        data-meal-count={count}
                        type="button"
                        onClick={(e) => onMealAdd(e, count)}
                        disabled={isPending}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                        title={`Log ${count} meal${count > 1 ? 's' : ''}`}
                        aria-label={`Log ${count} meal${count > 1 ? 's' : ''}`}
                    >
                        {isPending ? (
                            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                        ) : (
                            <Utensils size={15} className="text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                        )}
                        <span>{count} Meal{count > 1 ? 's' : ''}</span>
                    </button>
                ))}
            </div>
        );
    }

    const mealLabel = `${baseMealCount} meal${baseMealCount === 1 ? '' : 's'} logged`;
    const extraDetail = extraMealsCount > 0 ? `+${extraMealsCount}` : undefined;

    return (
        <div className="flex items-center gap-2 flex-wrap">
            <CompletedActionPill
                tone="success"
                label={mealLabel}
                detail={extraDetail}
                title="Meal logged"
                undoLabel={mealAction ? 'Undo meal' : undefined}
                onUndo={mealAction ? (e) => onUndo(e, mealAction.id, 'Check-in') : undefined}
                disabled={isPending}
            />

            <div className="hidden md:inline-flex items-center gap-1.5">
                {hasReachedMealLimit || hasReachedExtraMealLimit ? (
                    <DisabledAction
                        label="Limit"
                        reason={`${totalMeals}/${MAX_TOTAL_MEALS_PER_DAY}`}
                        title={`Daily meal limit reached (${totalMeals}/${MAX_TOTAL_MEALS_PER_DAY})`}
                        tone="neutral"
                    />
                ) : (
                    <button
                        type="button"
                        onClick={onExtraMealAdd}
                        disabled={isPending}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-orange-300 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 transition-all hover:bg-orange-100 hover:border-orange-400 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-orange-700 dark:bg-orange-950/50 dark:text-orange-200 dark:hover:bg-orange-900/60"
                        title="Add extra meal (requires confirmation)"
                    >
                        <Plus size={14} aria-hidden="true" />
                        <span>Extra</span>
                    </button>
                )}
                {extraMealAction && (
                    <UndoButton
                        title="Undo extra meal"
                        label="Undo extra meal"
                        disabled={isPending}
                        onClick={(e) => onUndo(e, extraMealAction.id, 'Extra meal')}
                    />
                )}
            </div>
        </div>
    );
}

export interface GuestExtraMealSectionProps {
    todayMeal: boolean;
    extraMealAction?: { id: string };
    hasReachedMealLimit: boolean;
    hasReachedExtraMealLimit: boolean;
    totalMeals: number;
    extraMealsCount: number;
    isPending: boolean;
    isBannedFromMeals: boolean;
    onExtraMealAdd: (e: React.MouseEvent) => void;
    onUndo: (e: React.MouseEvent | undefined, actionId: string, label: string) => void;
}

export function GuestExtraMealSection({
    todayMeal,
    extraMealAction,
    hasReachedMealLimit,
    hasReachedExtraMealLimit,
    totalMeals,
    extraMealsCount,
    isPending,
    isBannedFromMeals,
    onExtraMealAdd,
    onUndo,
}: GuestExtraMealSectionProps) {
    if (!todayMeal) return null;

    return (
        <div className="pt-2 border-t border-dashed border-orange-200 dark:border-orange-800/70">
            <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">Extra Meals</p>
                {extraMealAction && (
                    <UndoButton
                        title="Undo extra meal"
                        label="Undo extra meal"
                        disabled={isPending}
                        onClick={(e) => onUndo(e, extraMealAction.id, 'Extra meal')}
                    />
                )}
            </div>
            {hasReachedMealLimit || hasReachedExtraMealLimit ? (
                <div className="w-full flex items-center justify-center gap-2 min-h-[44px] p-3 rounded-xl bg-slate-100 border border-dashed border-slate-300 text-slate-700 font-bold text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                    <span>Daily meal limit reached ({totalMeals}/{MAX_TOTAL_MEALS_PER_DAY})</span>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={onExtraMealAdd}
                    disabled={isPending || isBannedFromMeals}
                    className="w-full flex items-center justify-center gap-2 min-h-[44px] p-3 rounded-xl bg-orange-50 border border-dashed border-orange-300 text-orange-800 font-bold text-sm hover:bg-orange-100 hover:border-orange-400 transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:bg-orange-950/50 dark:border-orange-700 dark:text-orange-200 dark:hover:bg-orange-900/60"
                >
                    <Plus size={16} aria-hidden="true" />
                    <span>Add Extra Meal</span>
                    {extraMealsCount > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 bg-orange-200 text-orange-900 rounded-full text-[11px] font-extrabold dark:bg-orange-900 dark:text-orange-100">{extraMealsCount} added</span>
                    )}
                </button>
            )}
        </div>
    );
}
