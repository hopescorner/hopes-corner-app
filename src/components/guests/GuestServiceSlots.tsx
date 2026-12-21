'use client';

import React from 'react';
import { ShowerHead, WashingMachine, Bike, Clock, Scissors, Gift, Home, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { formatSlotStartTime } from '@/lib/utils/serviceSlots';
import { displayHaircutSlotTime, type NextAvailableHaircutSlot } from '@/lib/utils/haircutSlots';
import { formatDateForDisplay } from '@/lib/utils/date';
import { MAX_LAUNDRY_LOADS_PER_WEEK } from '@/lib/constants/constants';
import { DisabledAction, CompletedActionPill } from './GuestActionControls';
import type { NextAvailableShowerSlot, NextAvailableLaundrySlot } from '@/lib/utils/nextAvailableSlot';
import type { TodayServiceStatus } from '@/stores/selectors/todayStatusSelectors';

function getShowerDisplayState(status?: string | null): { label: string; tone: 'success' | 'warning' } {
    if (status === 'done') return { label: 'Shower done', tone: 'success' };
    if (status === 'waitlisted') return { label: 'On waitlist', tone: 'warning' };
    return { label: 'Shower booked', tone: 'success' };
}

function getLaundryDisplayState(status?: string | null): { label: string; tone: 'success' | 'warning' } {
    if (status === 'done' || status === 'picked_up' || status === 'offsite_picked_up') {
        return { label: 'Laundry done', tone: 'success' };
    }
    if (status === 'waitlisted') return { label: 'Laundry waitlist', tone: 'warning' };
    return { label: 'Laundry booked', tone: 'success' };
}

function getBicycleDisplayState(status?: string | null): { label: string; tone: 'success' | 'warning' } {
    if (status === 'done') return { label: 'Bicycle done', tone: 'success' };
    if (status === 'in_progress') return { label: 'Bicycle in progress', tone: 'warning' };
    return { label: 'Bicycle logged', tone: 'success' };
}

function getHaircutDisplayState(status?: string | null): { label: string; tone: 'success' | 'warning' } {
    if (status === 'done') return { label: 'Haircut done', tone: 'success' };
    if (status === 'waiting') return { label: 'Haircut waiting', tone: 'warning' };
    return { label: 'Haircut booked', tone: 'success' };
}

export interface GuestQuickServiceSlotsProps {
    guest: any;
    isPending: boolean;
    todayShower: boolean;
    todayLaundry: boolean;
    todayHaircut?: boolean;
    isBannedFromShower: boolean;
    isBannedFromLaundry: boolean;
    isBannedFromAllServices?: boolean;
    isShelterGuest?: boolean;
    serviceStatus?: TodayServiceStatus;
    showerAction?: { id: string };
    laundryAction?: { id: string };
    haircutAction?: { id: string };
    nextAvailableShowerSlot?: NextAvailableShowerSlot | null;
    nextAvailableLaundrySlot?: NextAvailableLaundrySlot | null;
    nextAvailableHaircutSlot?: NextAvailableHaircutSlot | null;
    laundryLimitReached?: boolean;
    onQuickShower: (e?: React.MouseEvent | React.KeyboardEvent) => void;
    onQuickLaundry: (e?: React.MouseEvent | React.KeyboardEvent) => void;
    onOpenHaircutPicker?: () => void;
    onUndo: (e: React.MouseEvent | undefined, actionId: string, label: string) => void;
}

export function GuestQuickServiceSlots({
    isPending,
    todayShower,
    todayLaundry,
    todayHaircut = false,
    isBannedFromShower,
    isBannedFromLaundry,
    isBannedFromAllServices = false,
    isShelterGuest,
    serviceStatus,
    showerAction,
    laundryAction,
    haircutAction,
    nextAvailableShowerSlot,
    nextAvailableLaundrySlot,
    nextAvailableHaircutSlot,
    laundryLimitReached = false,
    onQuickShower,
    onQuickLaundry,
    onOpenHaircutPicker,
    onUndo,
}: GuestQuickServiceSlotsProps) {
    const shelterWithoutBookings = Boolean(isShelterGuest) && !todayShower && !todayLaundry;

    const showerState = getShowerDisplayState(serviceStatus?.showerRecord?.status);
    const bookedShowerTime = formatSlotStartTime(serviceStatus?.showerRecord?.time);
    const nextShowerTime = formatSlotStartTime(
        nextAvailableShowerSlot?.label || nextAvailableShowerSlot?.slotTime
    );

    const laundryState = getLaundryDisplayState(serviceStatus?.laundryRecord?.status);
    const bookedLaundryTime = formatSlotStartTime(serviceStatus?.laundryRecord?.time);
    const nextLaundryTime = formatSlotStartTime(
        nextAvailableLaundrySlot?.label || nextAvailableLaundrySlot?.slotLabel
    );

    const haircutState = getHaircutDisplayState(serviceStatus?.haircutRecord?.status);
    const bookedHaircutTime = displayHaircutSlotTime(serviceStatus?.haircutRecord?.time);
    const nextHaircutTime = nextAvailableHaircutSlot
        ? displayHaircutSlotTime(nextAvailableHaircutSlot.slotTime)
        : '';

    return (
        <div className="hidden md:flex items-center flex-wrap gap-2">
            {shelterWithoutBookings ? (
                <div
                    role="note"
                    title="Shower and laundry services provided at shelter."
                    className="flex min-h-[44px] items-center gap-2 rounded-xl border border-dashed border-cyan-300 bg-cyan-50/80 px-3 py-2 text-cyan-900 select-none dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200"
                >
                    <Home size={15} className="shrink-0 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
                    <span className="text-xs font-bold leading-tight whitespace-nowrap">Shelter guest</span>
                    <span className="text-xs font-medium leading-tight text-cyan-800 dark:text-cyan-300">Shower & laundry at shelter</span>
                </div>
            ) : (
                <>
                    {todayShower ? (
                        <CompletedActionPill
                            tone={showerState.tone}
                            label={showerState.label}
                            detail={showerState.tone === 'warning' ? undefined : bookedShowerTime || undefined}
                            undoLabel={showerAction ? 'Undo shower' : undefined}
                            onUndo={showerAction ? (e) => onUndo(e, showerAction.id, 'Shower booking') : undefined}
                            disabled={isPending}
                        />
                    ) : isBannedFromShower ? (
                        <DisabledAction label="Shower" reason="Banned" tone="restriction" />
                    ) : isShelterGuest ? (
                        <DisabledAction
                            label="Shower"
                            reason="Shelter guest"
                            title="Shower and laundry services provided at shelter."
                            tone="shelter"
                        />
                    ) : nextAvailableShowerSlot ? (
                        <button
                            type="button"
                            onClick={onQuickShower}
                            disabled={isPending}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left transition-all hover:border-sky-300 hover:bg-sky-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-sky-600 dark:hover:bg-sky-950/50"
                            title={`Quick book shower @ ${nextShowerTime}`}
                        >
                            <ShowerHead size={16} className="shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                            <span className="flex flex-col leading-tight">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Shower</span>
                                <span className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">{nextShowerTime}</span>
                            </span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onQuickShower}
                            disabled={isPending}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-left text-amber-900 transition-all hover:bg-amber-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-900/60"
                            title="Join shower waitlist"
                        >
                            <ShowerHead size={16} className="shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                            <span className="flex flex-col leading-tight">
                                <span className="text-xs font-bold">Shower</span>
                                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">Join waitlist</span>
                            </span>
                        </button>
                    )}

                    {todayLaundry ? (
                        <CompletedActionPill
                            tone={laundryState.tone}
                            label={laundryState.label}
                            detail={bookedLaundryTime || undefined}
                            undoLabel={laundryAction ? 'Undo laundry' : undefined}
                            onUndo={laundryAction ? (e) => onUndo(e, laundryAction.id, 'Laundry booking') : undefined}
                            disabled={isPending}
                        />
                    ) : isBannedFromLaundry ? (
                        <DisabledAction label="Laundry" reason="Banned" tone="restriction" />
                    ) : isShelterGuest ? (
                        <DisabledAction
                            label="Laundry"
                            reason="Shelter guest"
                            title="Shower and laundry services provided at shelter."
                            tone="shelter"
                        />
                    ) : laundryLimitReached ? (
                        <DisabledAction
                            label="Laundry"
                            reason={`${MAX_LAUNDRY_LOADS_PER_WEEK}/${MAX_LAUNDRY_LOADS_PER_WEEK} this week, back Monday`}
                            title="Weekly laundry limit reached. This guest can book again on Monday."
                            tone="neutral"
                        />
                    ) : nextAvailableLaundrySlot ? (
                        <button
                            type="button"
                            onClick={onQuickLaundry}
                            disabled={isPending}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left transition-all hover:border-emerald-300 hover:bg-emerald-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/50"
                            title={`Quick book on-site laundry @ ${nextAvailableLaundrySlot.label}`}
                        >
                            <WashingMachine size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span className="flex flex-col leading-tight">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Laundry</span>
                                <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">{nextLaundryTime}</span>
                            </span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onQuickLaundry}
                            disabled={isPending}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-left text-amber-900 transition-all hover:bg-amber-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-900/60"
                            title="Book laundry"
                        >
                            <WashingMachine size={16} className="shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                            <span className="flex flex-col leading-tight">
                                <span className="text-xs font-bold">Laundry</span>
                                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">Options</span>
                            </span>
                        </button>
                    )}
                </>
            )}

            {(onOpenHaircutPicker || todayHaircut) && (
                todayHaircut ? (
                    <CompletedActionPill
                        tone={haircutState.tone}
                        label={haircutState.label}
                        detail={bookedHaircutTime || undefined}
                        undoLabel={haircutAction ? 'Undo haircut' : undefined}
                        onUndo={haircutAction ? (e) => onUndo(e, haircutAction.id, 'Haircut') : undefined}
                        disabled={isPending}
                    />
                ) : isBannedFromAllServices ? (
                    <DisabledAction label="Haircut" reason="Banned" tone="restriction" />
                ) : (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpenHaircutPicker?.();
                        }}
                        disabled={isPending}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left transition-all hover:border-emerald-300 hover:bg-emerald-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/50"
                        title={nextAvailableHaircutSlot ? `Book haircut (${nextAvailableHaircutSlot.label})` : 'Book haircut or join waitlist'}
                    >
                        <Scissors size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span className="flex flex-col leading-tight">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Haircut</span>
                            <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                {nextHaircutTime || 'Waitlist'}
                            </span>
                        </span>
                    </button>
                )
            )}
        </div>
    );
}

export interface GuestServiceSlotsProps {
    guest: any;
    todayShower: boolean;
    todayLaundry: boolean;
    todayBicycle: boolean;
    isBannedFromShower: boolean;
    isBannedFromLaundry: boolean;
    isBannedFromBicycle: boolean;
    isShelterGuest?: boolean;
    serviceStatus?: TodayServiceStatus;
    showerAction?: { id: string };
    laundryAction?: { id: string };
    bicycleAction?: { id: string };
    nextAvailableShowerSlot?: NextAvailableShowerSlot | null;
    nextAvailableLaundrySlot?: NextAvailableLaundrySlot | null;
    onQuickShower: (e?: React.MouseEvent | React.KeyboardEvent) => void;
    onQuickLaundry: (e?: React.MouseEvent | React.KeyboardEvent) => void;
    onOpenShowerPicker: () => void;
    onOpenLaundryPicker: () => void;
    onOpenBicyclePicker: () => void;
    onUndo: (e: React.MouseEvent | undefined, actionId: string, label: string) => void;
}

export function GuestServiceSlots({
    todayShower,
    todayLaundry,
    todayBicycle,
    isBannedFromShower,
    isBannedFromLaundry,
    isBannedFromBicycle,
    isShelterGuest,
    serviceStatus,
    bicycleAction,
    onOpenShowerPicker,
    onOpenLaundryPicker,
    onOpenBicyclePicker,
    onUndo,
}: GuestServiceSlotsProps) {
    const showerState = getShowerDisplayState(serviceStatus?.showerRecord?.status);
    const bookedShowerTime = formatSlotStartTime(serviceStatus?.showerRecord?.time);
    const laundryState = getLaundryDisplayState(serviceStatus?.laundryRecord?.status);
    const bookedLaundryTime = formatSlotStartTime(serviceStatus?.laundryRecord?.time);
    const bicycleState = getBicycleDisplayState(serviceStatus?.bicycleRecord?.status);

    return (
        <>
            {todayShower ? (
                <CompletedActionPill
                    tone={showerState.tone}
                    label={showerState.label}
                    detail={showerState.tone === 'warning' ? undefined : bookedShowerTime || undefined}
                />
            ) : isBannedFromShower ? (
                <DisabledAction label="Shower" reason="Banned" tone="restriction" />
            ) : isShelterGuest ? (
                <DisabledAction label="Shower" reason="At shelter" tone="shelter" />
            ) : (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpenShowerPicker();
                    }}
                    title="Choose specific shower time"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition-all hover:border-sky-300 hover:bg-sky-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-sky-600 dark:hover:bg-sky-950/50"
                >
                    <Clock size={15} className="shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    <span>Choose shower time</span>
                </button>
            )}

            {todayLaundry ? (
                <CompletedActionPill
                    tone={laundryState.tone}
                    label={laundryState.label}
                    detail={bookedLaundryTime || undefined}
                />
            ) : isBannedFromLaundry ? (
                <DisabledAction label="Laundry" reason="Banned" tone="restriction" />
            ) : isShelterGuest ? (
                <DisabledAction label="Laundry" reason="At shelter" tone="shelter" />
            ) : (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpenLaundryPicker();
                    }}
                    title="Choose laundry options"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition-all hover:border-emerald-300 hover:bg-emerald-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/50"
                >
                    <WashingMachine size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Laundry options</span>
                </button>
            )}

            {todayBicycle ? (
                <CompletedActionPill
                    tone={bicycleState.tone}
                    label={bicycleState.label}
                    undoLabel={bicycleAction ? 'Undo bicycle' : undefined}
                    onUndo={bicycleAction ? (e) => onUndo(e, bicycleAction.id, 'Bicycle booking') : undefined}
                />
            ) : isBannedFromBicycle ? (
                <DisabledAction label="Bicycle" reason="Banned" tone="restriction" />
            ) : (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpenBicyclePicker();
                    }}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition-all hover:border-amber-300 hover:bg-amber-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-amber-600 dark:hover:bg-amber-950/50"
                >
                    <Bike size={15} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>Bicycle</span>
                </button>
            )}
        </>
    );
}

export interface GuestAdditionalServicesProps {
    guestId: string;
    todayHaircut: boolean;
    todayHoliday: boolean;
    isPending: boolean;
    isBannedFromAllServices: boolean;
    hasHaircutForSelectedDate: boolean;
    haircutDate: string;
    today: string;
    serviceStatus?: TodayServiceStatus;
    haircutAction?: { id: string };
    holidayAction?: { id: string };
    onHaircutDateChange: (date: string) => void;
    onHaircutAdd: (e: React.MouseEvent) => void;
    onOpenHaircutPicker?: () => void;
    onHolidayAdd: (e: React.MouseEvent) => void;
    onUndo: (e: React.MouseEvent | undefined, actionId: string, label: string) => void;
}

export function GuestAdditionalServices({
    guestId,
    todayHaircut,
    todayHoliday,
    isPending,
    isBannedFromAllServices,
    hasHaircutForSelectedDate,
    haircutDate,
    today,
    serviceStatus,
    haircutAction,
    holidayAction,
    onHaircutDateChange,
    onHaircutAdd,
    onOpenHaircutPicker,
    onHolidayAdd,
    onUndo,
}: GuestAdditionalServicesProps) {
    const haircutDateLabel =
        haircutDate === today
            ? 'Today'
            : formatDateForDisplay(haircutDate, { month: 'short', day: 'numeric' });
    const haircutState = getHaircutDisplayState(serviceStatus?.haircutRecord?.status);
    const bookedHaircutTime = displayHaircutSlotTime(serviceStatus?.haircutRecord?.time);

    return (
        <>
            {todayHaircut ? (
                <CompletedActionPill
                    tone={haircutState.tone}
                    label={haircutState.label}
                    detail={bookedHaircutTime || undefined}
                    undoLabel={haircutAction ? 'Undo haircut' : undefined}
                    onUndo={haircutAction ? (e) => onUndo(e, haircutAction.id, 'Haircut') : undefined}
                    disabled={isPending}
                />
            ) : isBannedFromAllServices ? (
                <DisabledAction
                    label="Haircut"
                    reason="Banned"
                    title="Banned from all programs"
                    tone="restriction"
                />
            ) : (
                <div className="inline-flex min-h-[44px] items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-800">
                    <button
                        type="button"
                        onClick={(e) => {
                            if (haircutDate === today && onOpenHaircutPicker) {
                                e.stopPropagation();
                                onOpenHaircutPicker();
                            } else {
                                onHaircutAdd(e);
                            }
                        }}
                        disabled={isPending || hasHaircutForSelectedDate}
                        className={cn(
                            'inline-flex min-h-[44px] items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-600 touch-manipulation',
                            hasHaircutForSelectedDate
                                ? 'text-emerald-800 bg-emerald-50 cursor-not-allowed dark:text-emerald-200 dark:bg-emerald-950/50'
                                : 'text-slate-800 hover:bg-emerald-50 dark:text-slate-100 dark:hover:bg-emerald-950/50'
                        )}
                    >
                        <Scissors size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>{hasHaircutForSelectedDate ? 'Haircut logged' : 'Haircut'}</span>
                    </button>
                    <span className="w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                    <div className="relative inline-flex min-h-[44px] items-center gap-1 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-inset focus-within:ring-emerald-500 dark:text-slate-200 dark:hover:bg-slate-700">
                        <span aria-hidden="true">{haircutDateLabel}</span>
                        <ChevronDown size={14} className="text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        <label htmlFor={`haircut-date-${guestId}`} className="sr-only">Haircut date</label>
                        <input
                            id={`haircut-date-${guestId}`}
                            aria-label="Haircut date"
                            type="date"
                            value={haircutDate}
                            max={today}
                            onChange={(e) => onHaircutDateChange(e.target.value)}
                            onClick={(e) => {
                                e.stopPropagation();
                                try {
                                    e.currentTarget.showPicker?.();
                                } catch {
                                    // showPicker is unavailable in jsdom and some browsers
                                }
                            }}
                            disabled={isPending || isBannedFromAllServices}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                    </div>
                </div>
            )}

            {todayHoliday ? (
                <CompletedActionPill
                    tone="success"
                    label="Holiday logged"
                    undoLabel={holidayAction ? 'Undo holiday visit' : undefined}
                    onUndo={holidayAction ? (e) => onUndo(e, holidayAction.id, 'Holiday visit') : undefined}
                    disabled={isPending}
                />
            ) : isBannedFromAllServices ? (
                <DisabledAction
                    label="Holiday"
                    reason="Banned"
                    title="Banned from all programs"
                    tone="restriction"
                />
            ) : (
                <button
                    type="button"
                    onClick={onHolidayAdd}
                    disabled={isPending}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition-all hover:border-emerald-300 hover:bg-emerald-50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/50"
                >
                    <Gift size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Holiday Service</span>
                </button>
            )}
        </>
    );
}
