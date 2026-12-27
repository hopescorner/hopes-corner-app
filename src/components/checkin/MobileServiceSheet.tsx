'use client';

import { useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
    X,
    Utensils,
    ShowerHead,
    WashingMachine,
    Check,
    Loader2,
    ChevronDown,
    RotateCcw,
    Clock,
    Scissors,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { formatSlotLabel, formatSlotStartTime } from '@/lib/utils/serviceSlots';
import { displayHaircutSlotTime, type NextAvailableHaircutSlot } from '@/lib/utils/haircutSlots';
import type { NextAvailableShowerSlot, NextAvailableLaundrySlot } from '@/lib/utils/nextAvailableSlot';
import { MAX_LAUNDRY_LOADS_PER_WEEK } from '@/lib/constants/constants';
import { GuestBanNotice } from '@/components/guests/GuestBanNotice';

interface Guest {
    id: string;
    name: string;
    preferredName?: string;
    shelterGuest?: boolean;
    shelter_guest?: boolean;
    isBanned?: boolean;
    bannedUntil?: string | null;
    banReason?: string | null;
    bannedFromMeals?: boolean;
    bannedFromShower?: boolean;
    bannedFromLaundry?: boolean;
    bannedFromBicycle?: boolean;
}

interface MobileServiceSheetProps {
    isOpen: boolean;
    onClose: () => void;
    guest: Guest | null;
    // Meal props
    onMealSelect: (guestId: string, count: number) => void;
    hasMealToday?: boolean;
    mealCount?: number;
    isPendingMeal?: boolean;
    isBannedFromMeals?: boolean;
    onMealUndo?: () => void;
    // Shower props
    onShowerSelect: (guest: Guest) => void;
    onQuickShowerSelect?: (guest: Guest) => void;
    hasShowerToday?: boolean;
    isBannedFromShower?: boolean;
    onShowerUndo?: () => void;
    nextAvailableShowerSlot?: NextAvailableShowerSlot | null;
    bookedShowerTime?: string | null;
    bookedShowerStatus?: string | null;
    isPendingShower?: boolean;
    // Laundry props
    onLaundrySelect: (guest: Guest) => void;
    onQuickLaundrySelect?: (guest: Guest) => void;
    hasLaundryToday?: boolean;
    isBannedFromLaundry?: boolean;
    onLaundryUndo?: () => void;
    nextAvailableLaundrySlot?: NextAvailableLaundrySlot | null;
    laundryLimitReached?: boolean;
    bookedLaundryTime?: string | null;
    bookedLaundryStatus?: string | null;
    isPendingLaundry?: boolean;
    // Haircut props
    onHaircutSelect?: (guest: Guest) => void;
    hasHaircutToday?: boolean;
    isBannedFromAllServices?: boolean;
    onHaircutUndo?: () => void;
    nextAvailableHaircutSlot?: NextAvailableHaircutSlot | null;
    bookedHaircutTime?: string | null;
    bookedHaircutStatus?: string | null;
    bookedHaircutStylist?: string | null;
    isPendingHaircut?: boolean;
}

/**
 * MobileServiceSheet - A bottom sheet component for mobile/tablet service actions
 * 
 * Provides large, thumb-friendly touch targets for assigning meals, showers, and laundry.
 * Features swipe-to-dismiss and backdrop tap-to-close for intuitive mobile UX.
 */
export function MobileServiceSheet({
    isOpen,
    onClose,
    guest,
    // Meal props
    onMealSelect,
    hasMealToday = false,
    mealCount = 0,
    isPendingMeal = false,
    isBannedFromMeals = false,
    onMealUndo,
    // Shower props
    onShowerSelect,
    onQuickShowerSelect,
    hasShowerToday = false,
    isBannedFromShower = false,
    onShowerUndo,
    nextAvailableShowerSlot,
    bookedShowerTime,
    bookedShowerStatus,
    isPendingShower = false,
    // Laundry props
    onLaundrySelect,
    onQuickLaundrySelect,
    hasLaundryToday = false,
    isBannedFromLaundry = false,
    onLaundryUndo,
    nextAvailableLaundrySlot,
    laundryLimitReached = false,
    bookedLaundryTime,
    bookedLaundryStatus,
    isPendingLaundry = false,
    // Haircut props
    onHaircutSelect,
    hasHaircutToday = false,
    isBannedFromAllServices = false,
    onHaircutUndo,
    nextAvailableHaircutSlot,
    bookedHaircutTime,
    bookedHaircutStatus,
    bookedHaircutStylist,
    isPendingHaircut = false,
}: MobileServiceSheetProps) {
    const sheetRef = useRef<HTMLDivElement>(null);
    const startY = useRef(0);
    const currentY = useRef(0);
    const isDragging = useRef(false);
    const prefersReducedMotion = useReducedMotion();

    // Handle escape key
    useEffect(() => {
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                onClose();
            }
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [isOpen, onClose]);

    // Lock body scroll when open
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    // Touch handlers for swipe-to-dismiss
    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        startY.current = e.touches[0].clientY;
        isDragging.current = true;
    }, []);

    const handleTouchMove = useCallback((e: React.TouchEvent) => {
        if (!isDragging.current) return;
        currentY.current = e.touches[0].clientY;
        const diff = currentY.current - startY.current;

        // Only allow dragging down
        if (diff > 0 && sheetRef.current) {
            sheetRef.current.style.transform = `translateY(${diff}px)`;
        }
    }, []);

    const handleTouchEnd = useCallback(() => {
        if (!isDragging.current) return;
        isDragging.current = false;

        const diff = currentY.current - startY.current;

        // If dragged more than 100px down, close
        if (diff > 100) {
            onClose();
        }

        // Reset transform
        if (sheetRef.current) {
            sheetRef.current.style.transform = '';
        }
    }, [onClose]);

    if (!guest) return null;

    const guestName = guest.preferredName || guest.name || 'Guest';
    const isShelterGuest = Boolean((guest as any).shelterGuest || (guest as any).shelter_guest);
    const nextShowerTime = formatSlotStartTime(
        nextAvailableShowerSlot?.label || nextAvailableShowerSlot?.slotTime
    );
    const nextLaundryTime = formatSlotStartTime(
        nextAvailableLaundrySlot?.label || nextAvailableLaundrySlot?.slotLabel
    );
    const showerBookedHeading =
        bookedShowerStatus === 'waitlisted'
            ? 'On Shower Waitlist'
            : bookedShowerStatus === 'done'
              ? 'Shower Done Today'
              : 'Shower Booked Today';
    const laundryBookedHeading =
        bookedLaundryStatus === 'waitlisted'
            ? 'On Laundry Waitlist'
            : bookedLaundryStatus === 'done' || bookedLaundryStatus === 'picked_up' || bookedLaundryStatus === 'offsite_picked_up'
              ? 'Laundry Done Today'
              : 'Laundry Booked Today';
    const nextHaircutTime = nextAvailableHaircutSlot
        ? displayHaircutSlotTime(nextAvailableHaircutSlot.slotTime)
        : '';
    const haircutBookedHeading =
        bookedHaircutStatus === 'done'
            ? 'Haircut Done Today'
            : bookedHaircutStatus === 'waiting'
              ? 'Waiting for Haircut'
              : 'Haircut Booked Today';
    const formattedBookedHaircutTime = displayHaircutSlotTime(bookedHaircutTime);

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        initial={prefersReducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                        className="fixed inset-0 bg-black/50 z-40"
                        onClick={onClose}
                        aria-hidden="true"
                    />

                    {/* Bottom Sheet */}
                    <motion.div
                        ref={sheetRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="mobile-service-sheet-title"
                        initial={prefersReducedMotion ? false : { y: '100%' }}
                        animate={{ y: 0 }}
                        exit={prefersReducedMotion ? undefined : { y: '100%' }}
                        transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 300 }}
                        className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-slate-900 rounded-t-3xl shadow-xl max-h-[85vh] max-h-[85dvh] overflow-y-auto"
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                    >
                        {/* Drag Handle */}
                        <div className="flex justify-center py-3 cursor-grab active:cursor-grabbing">
                            <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full" />
                        </div>

                        {/* Header */}
                        <div className="px-5 pb-4 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center justify-between">
                                <h2
                                    id="mobile-service-sheet-title"
                                    className="text-xl font-bold text-slate-900 dark:text-slate-50"
                                >
                                    Quick Add for {guestName}
                                </h2>
                                <button
                                    onClick={onClose}
                                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors touch-manipulation"
                                    aria-label="Close"
                                >
                                    <X size={20} className="text-slate-700 dark:text-slate-200" />
                                </button>
                            </div>
                        </div>

                        {/* Content */}
                        <div className="px-5 py-5 space-y-4 pb-safe">
                            {guest.isBanned && (
                                <GuestBanNotice guest={guest} compact />
                            )}

                            {/* Meal Section */}
                            <div className="space-y-3">
                                <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                                    Meals
                                </h3>
                                {hasMealToday ? (
                                    <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200 text-emerald-800 font-bold dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-100">
                                        <div className="flex items-center gap-3">
                                            <Check size={24} className="text-emerald-700 dark:text-emerald-300" />
                                            <span>
                                                {mealCount} Meal{mealCount > 1 ? 's' : ''} Today
                                            </span>
                                        </div>
                                        {onMealUndo && (
                                            <button
                                                onClick={() => {
                                                    onMealUndo();
                                                    onClose();
                                                }}
                                                className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-orange-100 border border-orange-200 text-orange-800 font-semibold active:scale-95 transition-transform touch-manipulation dark:bg-orange-950 dark:border-orange-800 dark:text-orange-200"
                                                title="Undo meals"
                                            >
                                                <RotateCcw size={16} />
                                                <span className="text-sm">Undo</span>
                                            </button>
                                        )}
                                    </div>
                                ) : isBannedFromMeals ? (
                                    <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-red-50 border-2 border-red-200 text-red-700 font-bold dark:bg-red-950/60 dark:border-red-800 dark:text-red-200">
                                        <span>Banned from Meals</span>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-2 gap-3">
                                        {[1, 2].map((count) => (
                                            <button
                                                key={count}
                                                onClick={() => {
                                                    onMealSelect(guest.id, count);
                                                    onClose();
                                                }}
                                                disabled={isPendingMeal}
                                                className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-white border-2 border-emerald-200 text-emerald-800 font-bold hover:bg-emerald-50 active:bg-emerald-100 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all touch-manipulation dark:bg-slate-800 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                                            >
                                                {isPendingMeal ? (
                                                    <Loader2 size={24} className="animate-spin" />
                                                ) : (
                                                    <Utensils size={24} />
                                                )}
                                                <span className="text-lg">
                                                    {count} Meal{count > 1 ? 's' : ''}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Divider */}
                            <div className="border-t border-slate-100 dark:border-slate-800" />

                            {isShelterGuest && (
                                <div className="rounded-2xl border-2 border-cyan-200 bg-cyan-50 p-4 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                                    <p className="font-bold">Shelter Guest</p>
                                    <p className="text-sm font-medium">Shower and laundry services provided at shelter.</p>
                                </div>
                            )}
                            {/* Shower Section */}
                            <div className="space-y-3">
                                <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                                    Shower
                                </h3>
                                {hasShowerToday ? (
                                    <div className={cn(
                                        "flex items-center justify-between gap-3 p-4 rounded-2xl border-2 font-bold",
                                        bookedShowerStatus === 'waitlisted'
                                            ? "bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-100"
                                            : "bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-950/60 dark:border-sky-800 dark:text-sky-100"
                                    )}>
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Check size={24} className={bookedShowerStatus === 'waitlisted' ? "text-amber-700 dark:text-amber-300 shrink-0" : "text-sky-700 dark:text-sky-300 shrink-0"} />
                                            <div className="flex flex-col min-w-0">
                                                <span className="truncate">{showerBookedHeading}</span>
                                                {bookedShowerTime && bookedShowerStatus !== 'waitlisted' && (
                                                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 truncate">
                                                        Slot: {formatSlotLabel(bookedShowerTime)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        {onShowerUndo && (
                                            <button
                                                onClick={() => {
                                                    onShowerUndo();
                                                    onClose();
                                                }}
                                                className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-orange-100 border border-orange-200 text-orange-800 font-semibold active:scale-95 transition-transform touch-manipulation shrink-0 dark:bg-orange-950 dark:border-orange-800 dark:text-orange-200"
                                                title="Undo shower"
                                                aria-label="Undo shower"
                                            >
                                                <RotateCcw size={16} />
                                                <span className="text-sm">Undo</span>
                                            </button>
                                        )}
                                    </div>
                                ) : isBannedFromShower ? (
                                    <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-red-50 border-2 border-red-200 text-red-700 font-bold dark:bg-red-950/60 dark:border-red-800 dark:text-red-200">
                                        <span>Banned from Showers</span>
                                    </div>
                                ) : isShelterGuest ? (
                                    <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-cyan-50 border-2 border-cyan-200 text-cyan-900 font-bold dark:bg-cyan-950/50 dark:border-cyan-800 dark:text-cyan-200">
                                        <span>Shower provided at shelter</span>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => {
                                                if (onQuickShowerSelect) {
                                                    onQuickShowerSelect(guest);
                                                } else {
                                                    onShowerSelect(guest);
                                                }
                                                onClose();
                                            }}
                                            disabled={isPendingShower}
                                            className={cn(
                                                "flex items-center gap-3 flex-1 min-w-0 h-16 px-4 rounded-2xl bg-white dark:bg-slate-800 border-2 text-left transition-all active:scale-[0.98] touch-manipulation disabled:opacity-50",
                                                nextAvailableShowerSlot === null
                                                    ? "border-amber-200 text-amber-800 hover:bg-amber-50 active:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-950/50"
                                                    : "border-sky-200 text-sky-800 hover:bg-sky-50 active:bg-sky-100 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/50"
                                            )}
                                        >
                                            {isPendingShower ? (
                                                <Loader2 size={24} className="animate-spin shrink-0" />
                                            ) : (
                                                <ShowerHead size={24} className="shrink-0" />
                                            )}
                                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                                <span className="text-base font-bold truncate">
                                                    {nextAvailableShowerSlot === null ? 'Join Waitlist' : 'Book Shower'}
                                                </span>
                                                {nextAvailableShowerSlot ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-900 shrink-0 dark:bg-sky-900 dark:text-sky-100">
                                                        {nextShowerTime}
                                                    </span>
                                                ) : nextAvailableShowerSlot === null ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 shrink-0 dark:bg-amber-900 dark:text-amber-100">
                                                        Waitlist
                                                    </span>
                                                ) : null}
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onShowerSelect(guest);
                                                onClose();
                                            }}
                                            disabled={isPendingShower}
                                            className="flex flex-col items-center justify-center w-16 h-16 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 active:scale-95 transition-all touch-manipulation shrink-0 disabled:opacity-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:border-sky-700"
                                            title="Choose specific shower time"
                                            aria-label="Choose specific shower time"
                                        >
                                            <Clock size={20} />
                                            <span className="text-[10px] font-bold mt-0.5">Time</span>
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Divider */}
                            <div className="border-t border-slate-100 dark:border-slate-800" />

                            {/* Laundry Section */}
                            <div className="space-y-3">
                                <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                                    Laundry
                                </h3>
                                {hasLaundryToday ? (
                                    <div className={cn(
                                        "flex items-center justify-between gap-3 p-4 rounded-2xl border-2 font-bold",
                                        bookedLaundryStatus === 'waitlisted'
                                            ? "bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-100"
                                            : "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-100"
                                    )}>
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Check size={24} className={bookedLaundryStatus === 'waitlisted' ? "text-amber-700 dark:text-amber-300 shrink-0" : "text-emerald-700 dark:text-emerald-300 shrink-0"} />
                                            <div className="flex flex-col min-w-0">
                                                <span className="truncate">{laundryBookedHeading}</span>
                                                {bookedLaundryTime && (
                                                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                                                        Slot: {formatSlotLabel(bookedLaundryTime)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        {onLaundryUndo && (
                                            <button
                                                onClick={() => {
                                                    onLaundryUndo();
                                                    onClose();
                                                }}
                                                className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-orange-100 border border-orange-200 text-orange-800 font-semibold active:scale-95 transition-transform touch-manipulation shrink-0 dark:bg-orange-950 dark:border-orange-800 dark:text-orange-200"
                                                title="Undo laundry"
                                                aria-label="Undo laundry"
                                            >
                                                <RotateCcw size={16} />
                                                <span className="text-sm">Undo</span>
                                            </button>
                                        )}
                                    </div>
                                ) : isBannedFromLaundry ? (
                                    <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-red-50 border-2 border-red-200 text-red-700 font-bold dark:bg-red-950/60 dark:border-red-800 dark:text-red-200">
                                        <span>Banned from Laundry</span>
                                    </div>
                                ) : isShelterGuest ? (
                                    <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-cyan-50 border-2 border-cyan-200 text-cyan-900 font-bold dark:bg-cyan-950/50 dark:border-cyan-800 dark:text-cyan-200">
                                        <span>Laundry provided at shelter</span>
                                    </div>
                                ) : laundryLimitReached ? (
                                    <div className="flex flex-col items-center justify-center h-16 rounded-2xl bg-slate-100 border-2 border-slate-300 text-slate-700 font-bold dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                                        <span>Weekly laundry limit reached</span>
                                        <span className="text-sm font-semibold">{MAX_LAUNDRY_LOADS_PER_WEEK}/{MAX_LAUNDRY_LOADS_PER_WEEK} this week, back Monday</span>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => {
                                                if (nextAvailableLaundrySlot && onQuickLaundrySelect) {
                                                    onQuickLaundrySelect(guest);
                                                } else {
                                                    onLaundrySelect(guest);
                                                }
                                                onClose();
                                            }}
                                            disabled={isPendingLaundry}
                                            className={cn(
                                                "flex items-center gap-3 flex-1 min-w-0 h-16 px-4 rounded-2xl bg-white dark:bg-slate-800 border-2 text-left transition-all active:scale-[0.98] touch-manipulation disabled:opacity-50",
                                                nextAvailableLaundrySlot === null
                                                    ? "border-amber-200 text-amber-800 hover:bg-amber-50 active:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-950/50"
                                                    : "border-emerald-200 text-emerald-800 hover:bg-emerald-50 active:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
                                            )}
                                        >
                                            {isPendingLaundry ? (
                                                <Loader2 size={24} className="animate-spin shrink-0" />
                                            ) : (
                                                <WashingMachine size={24} className="shrink-0" />
                                            )}
                                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                                <span className="text-base font-bold truncate">
                                                    {nextAvailableLaundrySlot === null ? 'Laundry Options' : 'Book Laundry'}
                                                </span>
                                                {nextAvailableLaundrySlot ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 shrink-0 dark:bg-emerald-900 dark:text-emerald-100">
                                                        {nextLaundryTime}
                                                    </span>
                                                ) : nextAvailableLaundrySlot === null ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 shrink-0 dark:bg-amber-900 dark:text-amber-100">
                                                        Off-site / Full
                                                    </span>
                                                ) : null}
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onLaundrySelect(guest);
                                                onClose();
                                            }}
                                            disabled={isPendingLaundry}
                                            className="flex flex-col items-center justify-center w-16 h-16 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 active:scale-95 transition-all touch-manipulation shrink-0 disabled:opacity-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:border-emerald-700"
                                            title="Choose laundry options"
                                            aria-label="Choose laundry options"
                                        >
                                            <Clock size={20} />
                                            <span className="text-[10px] font-bold mt-0.5">Options</span>
                                        </button>
                                    </div>
                                )}
                            </div>

                            {(onHaircutSelect || hasHaircutToday) && (
                                <>
                                    <div className="border-t border-slate-100 dark:border-slate-800" />
                                    <div className="space-y-3">
                                        <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                                            Haircut
                                        </h3>
                                        {hasHaircutToday ? (
                                            <div
                                                className={cn(
                                                    'flex items-center justify-between gap-3 p-4 rounded-2xl border-2 font-bold',
                                                    bookedHaircutStatus === 'waiting'
                                                        ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-100'
                                                        : 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-100',
                                                )}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Check
                                                        size={24}
                                                        className={
                                                            bookedHaircutStatus === 'waiting'
                                                                ? 'text-amber-700 dark:text-amber-300 shrink-0'
                                                                : 'text-emerald-700 dark:text-emerald-300 shrink-0'
                                                        }
                                                    />
                                                    <div className="flex flex-col min-w-0">
                                                        <span className="truncate">{haircutBookedHeading}</span>
                                                        {(formattedBookedHaircutTime || bookedHaircutStylist) && (
                                                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                                                                {[formattedBookedHaircutTime, bookedHaircutStylist].filter(Boolean).join(' · ')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                {onHaircutUndo && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onHaircutUndo();
                                                            onClose();
                                                        }}
                                                        className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-orange-100 border border-orange-200 text-orange-800 font-semibold active:scale-95 transition-transform touch-manipulation shrink-0 dark:bg-orange-950 dark:border-orange-800 dark:text-orange-200"
                                                        title="Undo haircut"
                                                        aria-label="Undo haircut"
                                                    >
                                                        <RotateCcw size={16} />
                                                        <span className="text-sm">Undo</span>
                                                    </button>
                                                )}
                                            </div>
                                        ) : isBannedFromAllServices ? (
                                            <div className="flex items-center justify-center gap-3 h-16 rounded-2xl bg-red-50 border-2 border-red-200 text-red-700 font-bold dark:bg-red-950/60 dark:border-red-800 dark:text-red-200">
                                                <span>Banned from Services</span>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onHaircutSelect?.(guest);
                                                    onClose();
                                                }}
                                                disabled={isPendingHaircut}
                                                className="w-full flex items-center gap-3 h-16 px-4 rounded-2xl bg-white dark:bg-slate-800 border-2 border-emerald-200 text-emerald-800 hover:bg-emerald-50 active:bg-emerald-100 active:scale-[0.98] transition-all touch-manipulation disabled:opacity-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
                                            >
                                                {isPendingHaircut ? (
                                                    <Loader2 size={24} className="animate-spin shrink-0" />
                                                ) : (
                                                    <Scissors size={24} className="shrink-0" />
                                                )}
                                                <div className="flex items-center gap-2 flex-1 min-w-0 text-left">
                                                    <span className="text-base font-bold truncate">Book Haircut</span>
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 shrink-0 dark:bg-emerald-900 dark:text-emerald-100">
                                                        {nextHaircutTime || 'Waitlist'}
                                                    </span>
                                                </div>
                                            </button>
                                        )}
                                    </div>
                                </>
                            )}

                            {/* Close hint */}
                            <div className="pt-4 flex justify-center">
                                <button
                                    onClick={onClose}
                                    className="flex items-center gap-2 min-h-[44px] px-3 text-sm text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-slate-100 transition-colors"
                                >
                                    <ChevronDown size={16} />
                                    <span>Swipe down or tap to close</span>
                                </button>
                            </div>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}

export default MobileServiceSheet;
