'use client';

import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { holidayRosterQuery, normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import {
    Gift,
    Clock,
    Search,
    UserCheck,
    Users,
    Download,
    Printer,
    Plus,
    ClipboardClock,
    CheckCircle2,
    RotateCcw,
    MapPin,
    Phone,
    Share2,
    X,
    Edit3,
    QrCode,
    ShoppingBag,
    AlertTriangle,
    ArrowDown,
    ArrowDownWideNarrow,
    ArrowUpNarrowWide,
    Trash2,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
    useHolidayStore,
    selectHolidayMetrics,
    selectSlotCounts,
} from '@/stores/useHolidayStore';
import { csvCell } from '@/lib/utils/csv';
import { formatTimeInPacific } from '@/lib/utils/date';
import {
    holidayAllocationDate,
    holidayCardOverAllocation,
    holidayRosterProgress,
    holidayToyCount,
    type HolidayCardOverAllocation,
} from '@/lib/holiday/distribution';
import { HolidayFraudFlag, HolidayRegistration } from '@/types/holiday';
import {
    readHolidayTicketSort,
    saveHolidayTicketSort,
    subscribeHolidayTicketSort,
    type HolidayTicketSortDirection,
} from '@/lib/holiday/rosterSortPreference';
import {
    HOLIDAY_STATUS_FILTERS,
    readHolidayStatusFilter,
    saveHolidayStatusFilter,
    subscribeHolidayStatusFilter,
    type HolidayStatusFilter,
} from '@/lib/holiday/rosterStatusFilterPreference';
import {
    HOLIDAY_TIME_SLOTS,
    HOLIDAY_WAITLIST_TIME_SLOT,
    MAX_PARENTS_PER_HOLIDAY_SLOT,
} from '@/lib/holiday/constants';
import {
    calculateRecommendedCards,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
} from '@/lib/holiday/ageGroups';
import { formatHolidaySchoolLabel } from '@/lib/holiday/display';
import {
    analyzeHolidayChildrenSuspicion,
    type HolidaySuspicionReport,
} from '@/lib/holiday/suspiciousEntries';
import { usePacificServiceDate } from '@/hooks/useServiceClock';
import {
    HolidayCheckInModal,
    HolidayEditRegistrationModal,
    HolidayShareModal,
    HolidayWalkInModal,
} from '@/components/services/HolidayProgramModals';
import { HolidayQRScannerModal } from '@/components/services/HolidayQRScannerModal';
import { CardProgress, HolidayCardReport } from './HolidayGiftCards';
import { HolidayEventAnalyticsReport } from './HolidayEventAnalyticsReport';
import { HolidayShopperQRModal } from '@/components/services/HolidayShopperQRModal';
import { HolidaySleigh } from './HolidaySleigh';
import toast from 'react-hot-toast';

const OFFSCREEN_CARD_START_INDEX = 12;
export const HOLIDAY_ROSTER_PAGE_SIZE = 50;
const DESKTOP_LG_BREAKPOINT = 1024; // Tailwind `lg`

function subscribeDesktopLg(callback: () => void) {
    if (typeof window === 'undefined') return () => {};
    const mql =
        typeof window.matchMedia === 'function'
            ? window.matchMedia(`(min-width: ${DESKTOP_LG_BREAKPOINT}px)`)
            : null;
    if (mql?.addEventListener) {
        mql.addEventListener('change', callback);
    }
    window.addEventListener('resize', callback);
    return () => {
        if (mql?.removeEventListener) {
            mql.removeEventListener('change', callback);
        }
        window.removeEventListener('resize', callback);
    };
}

function getDesktopLgSnapshot(): boolean {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= DESKTOP_LG_BREAKPOINT;
}

function getDesktopLgServerSnapshot(): boolean {
    return true;
}

function useIsDesktopLg(): boolean {
    return useSyncExternalStore(
        subscribeDesktopLg,
        getDesktopLgSnapshot,
        getDesktopLgServerSnapshot
    );
}

interface HolidayChildDisplayItem {
    key: string;
    name: string;
    age: number;
    schoolLabel: string;
    isFlagged: boolean;
}

interface HolidayRegistrationViewModel {
    registration: HolidayRegistration;
    isCheckedIn: boolean;
    progress: ReturnType<typeof holidayRosterProgress>;
    cardAudit: HolidayCardOverAllocation;
    displayTeenCards: number;
    checkedInTimeLabel: string;
    suspicion: HolidaySuspicionReport;
    fraudFlags: HolidayFraudFlag[];
    needsReview: boolean;
    childrenDisplay: HolidayChildDisplayItem[];
    parentNameLower: string;
    cityLower: string;
    notesLower: string;
    childSearchTerms: string[];
}

const viewModelCache = new WeakMap<
    HolidayRegistration,
    { dateKey: string; vm: HolidayRegistrationViewModel }
>();

function getRegistrationViewModel(
    reg: HolidayRegistration,
    todayIso: string
): HolidayRegistrationViewModel {
    const cached = viewModelCache.get(reg);
    if (cached && cached.dateKey === todayIso) {
        return cached.vm;
    }

    const isCheckedIn = reg.status === 'checked_in';
    const isWaitlisted = reg.status === 'waitlisted';
    const children = reg.children || [];
    const allocationDate = holidayAllocationDate(reg, todayIso);
    const suspicion = analyzeHolidayChildrenSuspicion(children);
    const fraudFlags = reg.fraudFlags || [];
    const needsReview = reg.reviewStatus === 'needs_review' && fraudFlags.length > 0;
    const displayTeenCards = isWaitlisted
        ? 0
        : isCheckedIn
            ? reg.teenCards
            : Math.max(reg.teenCards || 0, calculateRecommendedCards(children, todayIso).teenCards);

    const childSearchTerms: string[] = [];
    const childrenDisplay: HolidayChildDisplayItem[] = children.map((child, cIdx) => {
        if (child.name) childSearchTerms.push(child.name.toLowerCase());
        if (child.school) childSearchTerms.push(child.school.toLowerCase());
        return {
            key: child.id || String(cIdx),
            name: child.name,
            age: resolveHolidayChildAge(child, allocationDate),
            schoolLabel: child.school ? formatHolidaySchoolLabel(child.school) : '',
            isFlagged: suspicion.flaggedChildIndices.has(cIdx),
        };
    });

    const vm: HolidayRegistrationViewModel = {
        registration: reg,
        progress: holidayRosterProgress(reg, todayIso),
        cardAudit: holidayCardOverAllocation(reg, todayIso),
        isCheckedIn,
        displayTeenCards,
        checkedInTimeLabel: isCheckedIn ? formatTimeInPacific(reg.checkedInAt) : '',
        suspicion,
        fraudFlags,
        needsReview,
        childrenDisplay,
        parentNameLower: (reg.parentName || '').toLowerCase(),
        cityLower: (reg.city || '').toLowerCase(),
        notesLower: reg.notes ? reg.notes.toLowerCase() : '',
        childSearchTerms,
    };

    viewModelCache.set(reg, { dateKey: todayIso, vm });
    return vm;
}

interface HolidayRosterRowActions {
    onOpenShopperQR: (reg: HolidayRegistration) => void;
    onOpenCheckIn: (reg: HolidayRegistration) => void;
    onMarkComplete: (reg: HolidayRegistration) => void;
    onApproveReview: (reg: HolidayRegistration) => void;
    onCancelReview: (reg: HolidayRegistration) => void;
    onOpenEdit: (reg: HolidayRegistration) => void;
    onUndoCheckIn: (reg: HolidayRegistration) => void;
    onDeleteRegistration: (reg: HolidayRegistration) => void;
}

interface HolidayDesktopRowProps extends HolidayRosterRowActions {
    vm: HolidayRegistrationViewModel;
}

const HolidayDesktopRow = memo(function HolidayDesktopRow({
    vm,
    onOpenShopperQR,
    onOpenCheckIn,
    onMarkComplete,
    onApproveReview,
    onCancelReview,
    onOpenEdit,
    onUndoCheckIn,
    onDeleteRegistration,
}: HolidayDesktopRowProps) {
    const { registration: reg, isCheckedIn, cardAudit, displayTeenCards, checkedInTimeLabel, suspicion, fraudFlags, needsReview, childrenDisplay } = vm;

    return (
        <tr
            className={`align-top hover:bg-slate-50/80 transition-colors ${
                cardAudit.isOverLimit || needsReview ? 'bg-rose-50/50' : isCheckedIn ? 'bg-emerald-50/30' : ''
            }`}
        >
            {/* Col 1: Ticket #, Status & Time Slot */}
            <td className="py-3.5 px-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-extrabold text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                        #{reg.ticketNumber}
                    </span>
                    {isCheckedIn ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold text-[11px] px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                            <span>Checked In</span>
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 font-semibold text-[11px] px-2 py-0.5 rounded-full">
                            {reg.status === 'waitlisted' ? 'Waitlisted' : 'Registered'}
                        </span>
                    )}
                    {needsReview && (
                        <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-900 border border-rose-300 font-bold text-[11px] px-2 py-0.5 rounded-full">
                            <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                            <span>Needs Review</span>
                        </span>
                    )}
                    {!needsReview && reg.reviewStatus === 'approved' && fraudFlags.length > 0 && (
                        <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[10px] px-2 py-0.5 rounded-full">
                            Approved
                        </span>
                    )}
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md">
                    <Clock className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                    <span>{reg.timeSlot}</span>
                </div>
                {isCheckedIn && checkedInTimeLabel && (
                    <div className="text-[10px] text-slate-500 leading-tight">
                        {checkedInTimeLabel}
                        {reg.checkedInBy ? ` · ${reg.checkedInBy}` : ''}
                    </div>
                )}
            </td>

            {/* Col 2: Parent Name, Phone & City */}
            <td className="py-3.5 px-4 space-y-1 min-w-0">
                <div className="font-bold text-slate-900 leading-snug wrap-break-word">
                    {reg.parentName}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-700">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <a
                        href={`tel:${reg.phone}`}
                        className="hover:text-emerald-700 hover:underline"
                    >
                        {reg.phone}
                    </a>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="wrap-break-word">{reg.city}</span>
                </div>
            </td>

            {/* Col 3: Children Details, Suspicion Reasons & Notes */}
            <td className="py-3.5 px-4 text-xs min-w-0">
                <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                        {childrenDisplay.map((child) => (
                            <span
                                key={child.key}
                                className={`inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-md font-medium text-[11px] border ${
                                    child.isFlagged
                                        ? 'bg-amber-50 text-amber-950 border-amber-300'
                                        : 'bg-emerald-50 text-emerald-950 border-emerald-200'
                                }`}
                                title={`${child.name} (Age ${child.age})${child.schoolLabel ? ` - ${child.schoolLabel}` : ''}`}
                            >
                                {child.isFlagged && (
                                    <AlertTriangle
                                        className="w-3 h-3 text-amber-600 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                                <span>{child.name}</span>
                                <span
                                    className={`font-bold ${
                                        child.isFlagged ? 'text-amber-700' : 'text-emerald-700'
                                    }`}
                                >
                                    ({child.age}y)
                                </span>
                                {child.schoolLabel && (
                                    <span
                                        className={`text-[10px] pl-1 border-l ${
                                            child.isFlagged
                                                ? 'text-amber-800/90 border-amber-300'
                                                : 'text-emerald-800/80 border-emerald-200'
                                        }`}
                                    >
                                        {child.schoolLabel}
                                    </span>
                                )}
                            </span>
                        ))}
                    </div>
                    {needsReview && (
                        <div className="rounded-lg border border-rose-300 bg-rose-50/90 px-2.5 py-2 text-[11px] leading-snug text-rose-950 space-y-1.5 wrap-break-word">
                            <div className="font-bold text-rose-900">Flagged for staff review</div>
                            <div className="space-y-0.5">
                                {fraudFlags.map((flag, fIdx) => (
                                    <div key={fIdx} className="flex items-start gap-1.5">
                                        <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>{flag.message}</span>
                                    </div>
                                ))}
                            </div>
                            {!isCheckedIn && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <button
                                        type="button"
                                        onClick={() => onApproveReview(reg)}
                                        aria-label={`Approve Ticket #${reg.ticketNumber}`}
                                        className="min-h-7 inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                                    >
                                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        <span>Approve</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onCancelReview(reg)}
                                        aria-label={`Cancel Ticket #${reg.ticketNumber}`}
                                        className="min-h-7 inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
                                    >
                                        <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        <span>Cancel Ticket</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                    {cardAudit.isOverLimit && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[11px] leading-snug text-rose-950 flex items-start gap-1.5 wrap-break-word">
                            <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{cardAudit.summary}</span>
                        </div>
                    )}
                    {!needsReview && suspicion.isSuspicious && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] leading-snug text-amber-950 space-y-0.5 wrap-break-word">
                            {suspicion.reasons.map((reason, rIdx) => (
                                <div key={rIdx} className="flex items-start gap-1.5">
                                    <AlertTriangle
                                        className="w-3 h-3 text-amber-600 shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <span>{reason.message}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    {reg.notes && (
                        <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-snug text-slate-700 wrap-break-word">
                            <span className="font-semibold text-slate-500">Note: </span>
                            {reg.notes}
                        </div>
                    )}
                </div>
            </td>

            {/* Col 4: Cards */}
            <td className="py-3.5 px-3 text-xs">
                <div className="flex flex-col items-start gap-1">
                    {reg.status === 'waitlisted' ? (
                        <span className="inline-block bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded text-[11px]">
                            No GC guaranteed
                        </span>
                    ) : isCheckedIn && reg.groceryCards === 0 && displayTeenCards === 0 ? (
                        <span className="inline-block bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded text-[11px]">
                            No GC
                        </span>
                    ) : (
                        <>
                            {(reg.groceryCards > 0 || !isCheckedIn) && (
                                <span className="inline-block bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                    {reg.groceryCards} Grocery
                                </span>
                            )}
                            {displayTeenCards > 0 && (
                                <span className="inline-block bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                    {displayTeenCards} Teen
                                </span>
                            )}
                            {cardAudit.isOverLimit && (
                                <span
                                    title={cardAudit.summary}
                                    className="inline-flex items-center gap-1 bg-rose-100 text-rose-900 border border-rose-300 font-bold px-2 py-0.5 rounded text-[11px]"
                                >
                                    <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                                    Over GC (+{cardAudit.totalOver})
                                </span>
                            )}
                        </>
                    )}
                    <CardProgress progress={vm.progress} />
                </div>
            </td>

            {/* Col 5: Consolidated Actions */}
            <td className="py-3.5 px-4 text-right">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                        type="button"
                        onClick={() => onOpenShopperQR(reg)}
                        className="min-h-9 inline-flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs active:scale-95"
                        title="Volunteer Shopper QR Code (Non-PII)"
                    >
                        <ShoppingBag className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Shopper QR</span>
                    </button>
                    {isCheckedIn ? (
                        <>
                            <button
                                type="button"
                                onClick={() => onOpenCheckIn(reg)}
                                aria-label={`Edit cards or notes for Ticket #${reg.ticketNumber}`}
                                className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-600 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                title="Edit cards or notes"
                            >
                                <Edit3 className="w-4 h-4" /><span className="ml-1 text-xs font-bold">Cards</span>
                            </button>
                            {vm.progress.status === 'checked_in' && (reg.recordedCardCount ?? 0) > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onMarkComplete(reg)}
                                    aria-label={`Mark Ticket #${reg.ticketNumber} complete`}
                                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
                                    title="Mark complete even if fewer gift cards were given"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>Mark Complete</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => onUndoCheckIn(reg)}
                                aria-label={`Undo check-in for Ticket #${reg.ticketNumber}`}
                                className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                                title="Undo Check-In"
                            >
                                <RotateCcw className="w-4 h-4" />
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={() => onOpenEdit(reg)}
                                aria-label={`Edit registration for Ticket #${reg.ticketNumber}`}
                                className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-600 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                title="Edit registration (add or remove children)"
                            >
                                <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => onOpenCheckIn(reg)}
                                disabled={needsReview}
                                title={needsReview ? 'Approve or cancel this registration before checking in' : undefined}
                                className="min-h-9 inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-emerald-600 disabled:active:scale-100"
                            >
                                <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Check In</span>
                            </button>
                            {reg.status === 'waitlisted' && (
                                <button
                                    type="button"
                                    onClick={() => onDeleteRegistration(reg)}
                                    aria-label={`Remove waitlist entry for Ticket #${reg.ticketNumber}`}
                                    className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-rose-600 border border-rose-200 hover:bg-rose-50 transition-colors"
                                    title="Remove from waitlist"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            )}
                        </>
                    )}
                </div>
            </td>
        </tr>
    );
});

interface HolidayMobileCardProps extends HolidayRosterRowActions {
    vm: HolidayRegistrationViewModel;
    isOffscreenCandidate: boolean;
}

const HolidayMobileCard = memo(function HolidayMobileCard({
    vm,
    isOffscreenCandidate,
    onOpenShopperQR,
    onOpenCheckIn,
    onMarkComplete,
    onApproveReview,
    onCancelReview,
    onOpenEdit,
    onUndoCheckIn,
    onDeleteRegistration,
}: HolidayMobileCardProps) {
    const { registration: reg, isCheckedIn, cardAudit, displayTeenCards, checkedInTimeLabel, suspicion, fraudFlags, needsReview, childrenDisplay } = vm;

    return (
        <div
            data-testid={`mobile-reg-card-${reg.ticketNumber}`}
            className={`${isOffscreenCandidate ? 'holiday-card-offscreen' : 'holiday-panel-contain'} flex flex-col justify-between rounded-2xl border p-4 space-y-3 shadow-2xs transition-colors ${
                cardAudit.isOverLimit || needsReview
                    ? 'bg-rose-50/40 border-rose-300'
                    : isCheckedIn
                        ? 'bg-emerald-50/40 border-emerald-200/80'
                        : suspicion.isSuspicious
                            ? 'bg-white border-amber-300'
                            : 'bg-white border-slate-200'
            }`}
        >
            <div className="space-y-3">
                {/* Card Header: Ticket #, Parent Name & Status */}
                <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                        <span className="font-mono font-extrabold text-base text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 shrink-0">
                            #{reg.ticketNumber}
                        </span>
                        <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-sm sm:text-base leading-snug wrap-break-word">
                                {reg.parentName}
                            </div>
                            <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mt-0.5">
                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                <span>{reg.timeSlot}</span>
                            </div>
                        </div>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                        {isCheckedIn ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold text-[11px] px-2.5 py-1 rounded-full border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                                <span>Checked In</span>
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 font-semibold text-[11px] px-2.5 py-1 rounded-full">
                                {reg.status === 'waitlisted' ? 'Waitlisted' : 'Registered'}
                            </span>
                        )}
                        {needsReview && (
                            <div>
                                <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-900 border border-rose-300 font-bold text-[11px] px-2 py-0.5 rounded-full">
                                    <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                                    <span>Needs Review</span>
                                </span>
                            </div>
                        )}
                        {isCheckedIn && checkedInTimeLabel && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                                {checkedInTimeLabel}
                            </div>
                        )}
                    </div>
                </div>

                {/* Contact & Location Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                    <a
                        href={`tel:${reg.phone}`}
                        className="min-h-10 inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-emerald-700 underline decoration-slate-300"
                    >
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>{reg.phone}</span>
                    </a>
                    <div className="inline-flex items-center gap-1 text-slate-600 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="wrap-break-word">{reg.city}</span>
                    </div>
                </div>

                {/* Children, Inline School Labels & Gift Card Summary */}
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Children ({childrenDisplay.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                            {reg.status === 'waitlisted' ? (
                                <span className="bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded text-[11px]">
                                    No GC guaranteed
                                </span>
                            ) : isCheckedIn && reg.groceryCards === 0 && displayTeenCards === 0 ? (
                                <span className="bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded text-[11px]">
                                    No GC
                                </span>
                            ) : (
                                <>
                                    {(reg.groceryCards > 0 || !isCheckedIn) && (
                                        <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                            {reg.groceryCards} Grocery
                                        </span>
                                    )}
                                    {displayTeenCards > 0 && (
                                        <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                            {displayTeenCards} Teen
                                        </span>
                                    )}
                                    {cardAudit.isOverLimit && (
                                        <span
                                            title={cardAudit.summary}
                                            className="inline-flex items-center gap-1 bg-rose-100 text-rose-900 border border-rose-300 font-bold px-2 py-0.5 rounded text-[11px]"
                                        >
                                            <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                                            Over GC (+{cardAudit.totalOver})
                                        </span>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                    <CardProgress progress={vm.progress} />
                    <div className="flex flex-wrap gap-1.5">
                        {childrenDisplay.map((child) => (
                            <span
                                key={child.key}
                                className={`inline-flex flex-wrap items-center gap-1 px-2.5 py-1 rounded-lg font-medium text-xs border ${
                                    child.isFlagged
                                        ? 'bg-amber-50 text-amber-950 border-amber-300'
                                        : 'bg-emerald-50 text-emerald-950 border-emerald-200'
                                }`}
                                title={`${child.name} (Age ${child.age})${child.schoolLabel ? ` - ${child.schoolLabel}` : ''}`}
                            >
                                {child.isFlagged && (
                                    <AlertTriangle
                                        className="w-3.5 h-3.5 text-amber-600 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                                <span>{child.name}</span>
                                <span
                                    className={`font-bold ${
                                        child.isFlagged ? 'text-amber-700' : 'text-emerald-700'
                                    }`}
                                >
                                    ({child.age}y)
                                </span>
                                {child.schoolLabel && (
                                    <span
                                        className={`text-[11px] pl-1 border-l ${
                                            child.isFlagged
                                                ? 'text-amber-800/90 border-amber-300'
                                                : 'text-emerald-800/80 border-emerald-200'
                                        }`}
                                    >
                                        {child.schoolLabel}
                                    </span>
                                )}
                            </span>
                        ))}
                    </div>
                    {needsReview && (
                        <div className="rounded-xl border border-rose-300 bg-rose-50/90 px-3 py-2.5 text-xs leading-snug text-rose-950 space-y-2 wrap-break-word">
                            <div className="font-bold text-rose-900">Flagged for staff review</div>
                            <div className="space-y-1">
                                {fraudFlags.map((flag, fIdx) => (
                                    <div key={fIdx} className="flex items-start gap-1.5">
                                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>{flag.message}</span>
                                    </div>
                                ))}
                            </div>
                            {!isCheckedIn && (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    <button
                                        type="button"
                                        onClick={() => onApproveReview(reg)}
                                        aria-label={`Approve Ticket #${reg.ticketNumber}`}
                                        className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                                    >
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span>Approve</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onCancelReview(reg)}
                                        aria-label={`Cancel Ticket #${reg.ticketNumber}`}
                                        className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
                                    >
                                        <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span>Cancel Ticket</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                    {cardAudit.isOverLimit && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs leading-snug text-rose-950 flex items-start gap-1.5 wrap-break-word">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{cardAudit.summary}</span>
                        </div>
                    )}
                    {!needsReview && suspicion.isSuspicious && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs leading-snug text-amber-950 space-y-1 wrap-break-word">
                            {suspicion.reasons.map((reason, rIdx) => (
                                <div key={rIdx} className="flex items-start gap-1.5">
                                    <AlertTriangle
                                        className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <span>{reason.message}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    {reg.notes && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-snug text-slate-700 wrap-break-word">
                            <span className="font-semibold text-slate-500">Note: </span>
                            {reg.notes}
                        </div>
                    )}
                </div>
            </div>

            {/* Touch-Friendly Action Bar (44px min-height targets) */}
            {isCheckedIn ? (
                <div className="pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onOpenShopperQR(reg)}
                            className="min-h-11 flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 sm:px-3 py-2.5 rounded-xl text-xs font-bold transition-all shadow-2xs active:scale-95"
                            title="View Volunteer Shopper QR Code (Non-PII)"
                        >
                            <ShoppingBag className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                            <span>Shopper QR</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onOpenCheckIn(reg)}
                            aria-label={`Edit cards or notes for Ticket #${reg.ticketNumber}`}
                            className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors text-xs font-bold"
                            title="Edit cards or notes"
                        >
                            <Edit3 className="w-4 h-4" aria-hidden="true" />
                            <span>Cards</span>
                        </button>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        {vm.progress.status === 'checked_in' && (reg.recordedCardCount ?? 0) > 0 ? (
                            <button
                                type="button"
                                onClick={() => onMarkComplete(reg)}
                                aria-label={`Mark Ticket #${reg.ticketNumber} complete`}
                                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 transition-colors"
                                title="Mark complete even if fewer gift cards were given"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Mark Complete</span>
                            </button>
                        ) : <span />}
                        <button
                            type="button"
                            onClick={() => onUndoCheckIn(reg)}
                            aria-label={`Undo check-in for Ticket #${reg.ticketNumber}`}
                            className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 transition-colors"
                            title="Undo Check-In"
                        >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Undo Check-In</span>
                        </button>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col gap-2 pt-3 border-t border-slate-100 sm:flex-row sm:items-center">
                    <button
                        type="button"
                        onClick={() => onOpenShopperQR(reg)}
                        className="min-h-11 flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 sm:px-3 py-2.5 rounded-xl text-xs font-bold transition-all shadow-2xs active:scale-95"
                        title="View Volunteer Shopper QR Code (Non-PII)"
                    >
                        <ShoppingBag className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Shopper QR</span>
                    </button>
                    <div className="flex w-full min-w-0 items-center gap-2 sm:flex-1">
                        <button
                            type="button"
                            onClick={() => onOpenEdit(reg)}
                            aria-label={`Edit registration for Ticket #${reg.ticketNumber}`}
                            className="min-h-11 min-w-11 inline-flex items-center justify-center p-2.5 rounded-xl text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors"
                            title="Edit registration (add or remove children)"
                        >
                            <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onOpenCheckIn(reg)}
                            disabled={needsReview}
                            title={needsReview ? 'Approve or cancel this registration before checking in' : undefined}
                            className="min-h-11 flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-2.5 sm:px-3 py-2.5 rounded-xl shadow-sm transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-emerald-600 disabled:active:scale-100"
                        >
                            <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Check In</span>
                        </button>
                        {reg.status === 'waitlisted' && (
                            <button
                                type="button"
                                onClick={() => onDeleteRegistration(reg)}
                                aria-label={`Remove waitlist entry for Ticket #${reg.ticketNumber}`}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center p-2.5 rounded-xl text-rose-600 border border-rose-200 hover:bg-rose-50 transition-colors"
                                title="Remove from waitlist"
                            >
                                <Trash2 className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
});

export const HolidayProgramSection = memo(function HolidayProgramSection() {
    const searchInputId = useId();
    const rootRef = useRef<HTMLDivElement | null>(null);

    const {
        registrations,
        isLoading,
        isLoaded,
        loadFailed,
        ensureLoaded,
        loadFromSupabase,
        selectedSlotFilter,
        searchQuery,
        setSelectedSlotFilter,
        setSearchQuery,
        checkInRegistration,
        setCardsCompleted,
        reviewRegistration,
        undoCheckIn,
        addWalkInRegistration,
        addWaitlistRegistration,
        deleteRegistration,
        updateFamilyRegistration,
    } = useHolidayStore(
        useShallow((s) => ({
            registrations: s.registrations,
            isLoading: s.isLoading,
            isLoaded: s.isLoaded,
            loadFailed: s.loadFailed,
            ensureLoaded: s.ensureLoaded,
            loadFromSupabase: s.loadFromSupabase,
            selectedSlotFilter: s.selectedSlotFilter,
            searchQuery: s.searchQuery,
            setSelectedSlotFilter: s.setSelectedSlotFilter,
            setSearchQuery: s.setSearchQuery,
            checkInRegistration: s.checkInRegistration,
            setCardsCompleted: s.setCardsCompleted,
            reviewRegistration: s.reviewRegistration,
            undoCheckIn: s.undoCheckIn,
            addWalkInRegistration: s.addWalkInRegistration,
            addWaitlistRegistration: s.addWaitlistRegistration,
            deleteRegistration: s.deleteRegistration,
            updateFamilyRegistration: s.updateFamilyRegistration,
        }))
    );

    const deferredSearchQuery = useDeferredValue(searchQuery);

    useEffect(() => {
        void ensureLoaded();
    }, [ensureLoaded]);

    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState !== 'visible') return;
            if (rootRef.current?.closest('[hidden]')) return;
            void loadFromSupabase();
        };
        const onVisibilityChange = () => refresh();

        window.addEventListener('online', refresh);
        document.addEventListener('visibilitychange', onVisibilityChange);
        const interval = window.setInterval(refresh, 30_000);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener('online', refresh);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [loadFromSupabase]);

    // Active modals (form input state is isolated inside each modal component)
    const [checkInModalReg, setCheckInModalReg] = useState<HolidayRegistration | null>(null);
    const [editModalReg, setEditModalReg] = useState<HolidayRegistration | null>(null);
    const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
    const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
    const [isShareModalOpen, setIsShareModalOpen] = useState(false);
    const [showCardReport, setShowCardReport] = useState(false);
    const [isScanModalOpen, setIsScanModalOpen] = useState(false);
    const [shopperQRModalReg, setShopperQRModalReg] = useState<HolidayRegistration | null>(null);
    const [flaggedOnly, setFlaggedOnly] = useState(false);
    const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
    const [overLimitOnly, setOverLimitOnly] = useState(false);
    const ticketSortDirection = useSyncExternalStore<HolidayTicketSortDirection>(
        subscribeHolidayTicketSort, readHolidayTicketSort, () => 'descending'
    );
    const statusFilter = useSyncExternalStore<HolidayStatusFilter>(
        subscribeHolidayStatusFilter, readHolidayStatusFilter, () => 'registered'
    );
    const [sortStatusAnnouncement, setSortStatusAnnouncement] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [showAllRows, setShowAllRows] = useState(false);
    const [activeRosterTab, setActiveRosterTab] = useState<'registrations' | 'waitlist' | 'analytics'>('registrations');
    const [mobileStatsOpen, setMobileStatsOpen] = useState(false);

    const todayIso = usePacificServiceDate();
    const isDesktopLg = useIsDesktopLg();

    const metrics = useMemo(() => selectHolidayMetrics(registrations, todayIso), [registrations, todayIso]);
    const slotCounts = useMemo(() => selectSlotCounts(registrations), [registrations]);
    const waitlistFamiliesCount = useMemo(
        () => registrations.filter((reg) => reg.status === 'waitlisted').length,
        [registrations]
    );
    const waitlistChildrenCount = useMemo(
        () =>
            registrations.reduce((count, reg) => (
                reg.status === 'waitlisted' ? count + (reg.children?.length || 0) : count
            ), 0),
        [registrations]
    );
    const latestTicketNumber = useMemo(() => {
        let max = 0;
        for (const reg of registrations) {
            if (reg.ticketNumber > max) max = reg.ticketNumber;
        }
        return max;
    }, [registrations]);

    const activeViewModels = useMemo(() => {
        const list: HolidayRegistrationViewModel[] = [];
        for (const reg of registrations) {
            if (reg.status === 'cancelled') continue;
            if (activeRosterTab === 'waitlist' && reg.status !== 'waitlisted') continue;
            if (activeRosterTab === 'registrations' && reg.status === 'waitlisted') continue;
            list.push(getRegistrationViewModel(reg, todayIso));
        }
        return list;
    }, [activeRosterTab, registrations, todayIso]);

    const { flaggedCount, needsReviewCount, overLimitCount } = useMemo(() => {
        let flagged = 0;
        let needsReview = 0;
        let overLimit = 0;
        for (const vm of activeViewModels) {
            if (vm.suspicion.isSuspicious || vm.needsReview) flagged++;
            if (vm.needsReview) needsReview++;
            if (vm.cardAudit.isOverLimit) overLimit++;
        }
        return { flaggedCount: flagged, needsReviewCount: needsReview, overLimitCount: overLimit };
    }, [activeViewModels]);

    const filteredViewModels = useMemo(() => {
        const { text: q, ticket, phoneDigits } = holidayRosterQuery(deferredSearchQuery);

        const filtered = activeViewModels.filter((vm) => {
            const r = vm.registration;
            if (activeRosterTab === 'registrations' && statusFilter !== 'all' && vm.progress.status !== statusFilter) {
                return false;
            }
            if (activeRosterTab === 'registrations' && selectedSlotFilter && r.timeSlot !== selectedSlotFilter) {
                return false;
            }
            if (flaggedOnly && !vm.suspicion.isSuspicious && !vm.needsReview) {
                return false;
            }
            if (needsReviewOnly && !vm.needsReview) {
                return false;
            }
            if (overLimitOnly && !vm.cardAudit.isOverLimit) {
                return false;
            }
            if (q) {
                if (ticket !== null && r.ticketNumber === ticket) return true;
                if (vm.parentNameLower.includes(q)) return true;
                if (phoneDigits && normalizeHolidayPhoneDigits(r.phone).includes(phoneDigits)) return true;
                if (vm.cityLower.includes(q)) return true;
                if (vm.notesLower && vm.notesLower.includes(q)) return true;
                if (vm.childSearchTerms.some((term) => term.includes(q))) return true;
                return false;
            }
            return true;
        });

        const factor = ticketSortDirection === 'ascending' ? 1 : -1;
        return filtered.sort(
            (a, b) => factor * (a.registration.ticketNumber - b.registration.ticketNumber)
        );
    }, [activeRosterTab, activeViewModels, deferredSearchQuery, selectedSlotFilter, statusFilter, flaggedOnly, needsReviewOnly, overLimitOnly, ticketSortDirection]);

    const totalPages = Math.max(1, Math.ceil(filteredViewModels.length / HOLIDAY_ROSTER_PAGE_SIZE));
    const activePage = Math.min(currentPage, totalPages);
    const isPaginated = !showAllRows && filteredViewModels.length > HOLIDAY_ROSTER_PAGE_SIZE;
    const pageStartIndex = isPaginated ? (activePage - 1) * HOLIDAY_ROSTER_PAGE_SIZE : 0;
    const visibleViewModels = useMemo(
        () =>
            isPaginated
                ? filteredViewModels.slice(pageStartIndex, pageStartIndex + HOLIDAY_ROSTER_PAGE_SIZE)
                : filteredViewModels,
        [filteredViewModels, isPaginated, pageStartIndex]
    );

    const setRosterPage = useCallback(
        (nextPage: number) => {
            setCurrentPage(Math.max(1, Math.min(nextPage, totalPages)));
        },
        [totalPages]
    );

    const toggleTicketSortDirection = useCallback(() => {
        setCurrentPage(1);
        const next = readHolidayTicketSort() === 'descending' ? 'ascending' : 'descending';
        saveHolidayTicketSort(next);
        setSortStatusAnnouncement(
            `Sorted by Ticket & Arrival, ${next}, ${filteredViewModels.length} rows`
        );
    }, [filteredViewModels.length]);

    const openCheckInModal = useCallback((reg: HolidayRegistration) => {
        if (reg.reviewStatus === 'needs_review') {
            toast.error('Approve or cancel this registration before checking in.');
            return;
        }
        setCheckInModalReg(reg);
    }, []);

    const closeCheckInModal = useCallback(() => {
        setCheckInModalReg(null);
    }, []);

    const openEditModal = useCallback((reg: HolidayRegistration) => {
        if (reg.status !== 'registered' && reg.status !== 'waitlisted') {
            toast.error('Only pending registrations can be edited');
            return;
        }
        setEditModalReg(reg);
    }, []);

    const closeEditModal = useCallback(() => {
        setEditModalReg(null);
    }, []);

    const closeWalkInModal = useCallback(() => {
        setIsWalkInModalOpen(false);
    }, []);

    const closeWaitlistModal = useCallback(() => {
        setIsWaitlistModalOpen(false);
    }, []);

    const closeShareModal = useCallback(() => {
        setIsShareModalOpen(false);
    }, []);

    const closeScanModal = useCallback(() => {
        setIsScanModalOpen(false);
    }, []);

    const openShopperQRModal = useCallback((reg: HolidayRegistration) => {
        setShopperQRModalReg(reg);
    }, []);

    const closeShopperQRModal = useCallback(() => {
        setShopperQRModalReg(null);
    }, []);

    const handleFastCheckIn = useCallback(
        async (reg: HolidayRegistration): Promise<false | HolidayRegistration> => {
            if (reg.reviewStatus === 'needs_review') return false;
            const saved = await checkInRegistration(reg.id, {
                groceryCards: 0,
                teenCards: 0,
                cardNumbers: { grocery: [], teen: [] },
                notes: reg.notes || '',
                expectedUpdatedAt: reg.updatedAt,
            });
            return saved && { ...reg, ...saved };
        },
        [checkInRegistration]
    );

    const handleMarkComplete = useCallback(
        async (reg: HolidayRegistration) => {
            const success = await setCardsCompleted(reg.id, true, reg.updatedAt);
            if (success) {
                toast.success(`Marked Ticket #${reg.ticketNumber} complete`);
            } else {
                toast.error('Could not mark complete. Refresh the roster and try again.');
            }
        },
        [setCardsCompleted]
    );

    const handleApproveReview = useCallback(
        async (reg: HolidayRegistration) => {
            const success = await reviewRegistration(reg.id, 'approve');
            if (success) {
                toast.success(`Approved Ticket #${reg.ticketNumber}`);
            } else {
                toast.error('Could not approve registration. Refresh the roster and try again.');
            }
        },
        [reviewRegistration]
    );

    const handleCancelReview = useCallback(
        async (reg: HolidayRegistration) => {
            const confirmed = window.confirm(
                `Cancel Ticket #${reg.ticketNumber} (${reg.parentName})? This frees the time slot and marks the registration rejected.`
            );
            if (!confirmed) return;
            const success = await reviewRegistration(reg.id, 'cancel');
            if (success) {
                toast.success(`Cancelled Ticket #${reg.ticketNumber}`);
            } else {
                toast.error('Could not cancel registration. Refresh the roster and try again.');
            }
        },
        [reviewRegistration]
    );

    const handleUndoCheckIn = useCallback(
        async (reg: HolidayRegistration): Promise<boolean> => {
            const targetStatus = reg.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT ? 'waitlisted' : 'registered';
            const cardMessage = reg.recordedCardCount
                ? ` Also releases all ${reg.recordedCardCount} recorded gift cards.`
                : '';
            if (
                !window.confirm(
                    `Undo check-in for Ticket #${reg.ticketNumber}? This returns the family to ${targetStatus}, resets card counts to defaults, and clears event-day notes.${cardMessage}`
                )
            ) {
                return false;
            }
            const success = await undoCheckIn(reg.id, reg.updatedAt);
            if (success) {
                toast.success(`Check-in undone for Ticket #${reg.ticketNumber}`);
            } else {
                toast.error('Could not undo check-in. Refresh the roster and review the ticket again.');
            }
            return success;
        },
        [undoCheckIn]
    );

    const handleDeleteWaitlistRegistration = useCallback(
        async (reg: HolidayRegistration) => {
            const confirmed = window.confirm(
                `Remove Ticket #${reg.ticketNumber} (${reg.parentName}) from the waitlist?`
            );
            if (!confirmed) return;

            const success = await deleteRegistration(reg.id);
            if (success) {
                toast.success(`Removed Ticket #${reg.ticketNumber} from waitlist`);
            } else {
                toast.error('Failed to remove waitlist registration');
            }
        },
        [deleteRegistration]
    );

    const handleExportCSV = useCallback(() => {
        if (registrations.length === 0) {
            toast.error('No registrations to export');
            return;
        }

        const headers = [
            'Ticket #',
            'Parent / Guardian Name',
            'Phone',
            'City',
            'Housing Status',
            'Income Range',
            'Time Slot',
            '# of Infant (0-1)',
            '# of Toddler (2-4)',
            '# of child (5-12)',
            '# of Teen (13)',
            '# of Teen (14)',
            '# of Teen (15)',
            '# of Teen (16-18)',
            'Total Children',
            'Boy',
            'Girl',
            'Prefer Not to Say',
            'Grocery Card',
            'Teen 13+ Cards',
            'Status',
            'Checked In At',
            'Checked In By',
            'Notes',
            'Estimated Gifts (Toys + Teen Cards)',
            'Estimated Toys (All Ages)',
            'Teen Cards Handed Out',
            'Grocery Cards Handed Out',
            'GC Audit',
        ];

        const rows = registrations.map((r) => {
            const allocationDate = holidayAllocationDate(r, todayIso);
            const children = r.children || [];
            let infants = 0;
            let toddlers = 0;
            let childCount = 0;
            let t13 = 0;
            let t14 = 0;
            let t15 = 0;
            let t16_18 = 0;

            for (const c of children) {
                switch (resolveHolidayChildAgeGroup(c, allocationDate)) {
                    case 'infant':
                        infants++;
                        break;
                    case 'toddler':
                        toddlers++;
                        break;
                    case 'child':
                        childCount++;
                        break;
                    case 'teen_13':
                        t13++;
                        break;
                    case 'teen_14':
                        t14++;
                        break;
                    case 'teen_15':
                        t15++;
                        break;
                    case 'teen_16_18':
                        t16_18++;
                        break;
                }
            }

            const isCheckedIn = r.status === 'checked_in';
            const isWaitlisted = r.status === 'waitlisted';
            const effectiveGroceryCards = isWaitlisted ? 0 : r.groceryCards || 0;
            const effectiveTeenCards = isWaitlisted
                ? 0
                : isCheckedIn
                    ? r.teenCards || 0
                    : Math.max(r.teenCards || 0, calculateRecommendedCards(children, todayIso).teenCards);
            const toysHandedOut = isCheckedIn ? holidayToyCount(r, todayIso) : 0;
            const hasGiftCardSummaries = Array.isArray(r.giftCards);
            let recordedGrocery = 0;
            let recordedTeen = 0;
            if (isCheckedIn && hasGiftCardSummaries) {
                for (const card of r.giftCards!) {
                    if (card.kind === 'grocery') recordedGrocery++;
                    else recordedTeen++;
                }
            }
            const teenCardsHandedOut = isCheckedIn
                ? (hasGiftCardSummaries ? recordedTeen : r.teenCards || 0)
                : 0;
            const groceryCardsHandedOut = isCheckedIn
                ? (hasGiftCardSummaries ? recordedGrocery : r.groceryCards || 0)
                : 0;
            const cardAudit = holidayCardOverAllocation(r, todayIso);
            let boyCount = 0;
            let girlCount = 0;
            let preferNotToSayCount = 0;

            for (const child of children) {
                const normalizedGender = (child.gender || '').trim().toLowerCase();
                if (normalizedGender === 'boy' || normalizedGender === 'male') boyCount++;
                else if (normalizedGender === 'girl' || normalizedGender === 'female') girlCount++;
                else if (normalizedGender === 'prefer_not_to_say' || normalizedGender === 'unknown') preferNotToSayCount++;
            }

            return [
                r.ticketNumber,
                r.parentName,
                r.phone,
                r.city,
                r.housingStatus,
                r.incomeRange,
                r.timeSlot,
                infants,
                toddlers,
                childCount,
                t13,
                t14,
                t15,
                t16_18,
                children.length,
                boyCount,
                girlCount,
                preferNotToSayCount,
                effectiveGroceryCards,
                effectiveTeenCards,
                r.status,
                formatTimeInPacific(r.checkedInAt, { dateStyle: 'short', timeStyle: 'medium' }),
                r.checkedInBy,
                r.notes,
                toysHandedOut + teenCardsHandedOut,
                toysHandedOut,
                teenCardsHandedOut,
                groceryCardsHandedOut,
                cardAudit.isOverLimit ? cardAudit.summary : '',
            ].map(csvCell).join(',');
        });

        const csvContent = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute(
            'download',
            `hopes_corner_holiday_toy_distribution_${todayIso}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Holiday distribution spreadsheet exported');
    }, [registrations, todayIso]);

    return (
        <div ref={rootRef} className="flex flex-col gap-3 md:gap-5">
            {/* Top Hub Banner */}
            <div className="order-1 relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div
                    className="h-1 w-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-amber-400"
                    aria-hidden="true"
                />
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 md:gap-5 px-3.5 py-3 md:px-7 md:py-6">
                    <div className="max-w-xl md:space-y-2">
                        <div className="flex items-center md:items-start gap-2.5 md:gap-3">
                            <span className="inline-flex h-8 w-8 md:h-10 md:w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200/90 bg-amber-50/90 text-amber-600 shadow-sm">
                                <Gift className="h-4 w-4 md:h-6 md:w-6" />
                            </span>
                            <div className="min-w-0 md:space-y-1">
                                <h1 className="truncate md:whitespace-normal text-lg md:text-2xl lg:text-3xl font-extrabold tracking-tight text-slate-900">
                                    Holiday Toy &amp; Gift Distribution Program
                                </h1>
                                <h2 className="hidden md:block text-sm sm:text-base font-semibold text-emerald-700">
                                    Staff Event Management Hub
                                </h2>
                            </div>
                        </div>
                        <p className="hidden md:block text-sm text-slate-600 leading-relaxed">
                            Manage parent check-ins, distribute grocery &amp; teen gift cards, and track toy inventory.
                        </p>
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5 md:flex-col md:overflow-visible md:pb-0 md:gap-2.5 lg:items-end">
                        <div className="flex items-center gap-2 md:flex-wrap md:gap-2.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsScanModalOpen(true)}
                                className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 md:gap-2 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-700 text-xs md:text-sm font-semibold px-3 py-2 md:px-4 md:py-2.5 rounded-lg transition-colors shadow-sm shadow-emerald-200/80"
                                title="Scan guest ticket QR code with camera or barcode scanner"
                            >
                                <QrCode className="w-4 h-4 shrink-0" />
                                <span>Scan Ticket QR</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsWalkInModalOpen(true)}
                                className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 md:gap-2 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-xs md:text-sm font-semibold px-3 py-2 md:px-4 md:py-2.5 rounded-lg transition-colors shadow-sm"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span>Add Walk-In</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsWaitlistModalOpen(true)}
                                className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 md:gap-2 bg-amber-50/80 hover:bg-amber-100 text-amber-700 border border-amber-300 text-xs md:text-sm font-semibold px-3 py-2 md:px-4 md:py-2.5 rounded-lg transition-colors shadow-sm"
                            >
                                <ClipboardClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Add to Waitlist</span>
                            </button>
                        </div>
                        <div className="flex items-center gap-2 md:flex-wrap md:gap-2.5 md:self-start shrink-0">
                            <button
                                type="button"
                                onClick={() => setShowCardReport(true)}
                                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 md:gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 md:px-4 md:py-2.5 text-xs md:text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-100"
                            >
                                <Printer className="size-4 shrink-0" /> Print Card Report
                            </button>
                            <button
                                type="button"
                                onClick={handleExportCSV}
                                className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 md:gap-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs md:text-sm font-semibold px-3 py-2 md:px-4 md:py-2.5 rounded-lg transition-colors shadow-sm"
                                title="Download distribution spreadsheet matching reporting format"
                            >
                                <Download className="w-4 h-4 shrink-0" />
                                <span>Export CSV</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsShareModalOpen(true)}
                                className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 md:gap-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs md:text-sm font-semibold px-3 py-2 md:px-4 md:py-2.5 rounded-lg transition-colors shadow-sm"
                                title="Share public sign-up link & QR code"
                            >
                                <Share2 className="w-4 h-4 shrink-0" />
                                <span className="hidden sm:inline">Public Link</span>
                                <span className="sm:hidden">Share</span>
                            </button>
                        </div>
                    </div>
                </div>
                <div className="hidden md:block">
                    <HolidaySleigh />
                </div>
            </div>

            {/* Live Stats Bar, Age Breakdown & Time Slots (collapsed on vertical mobile) */}
            <div className="order-4 md:order-2 space-y-3">
                <button
                    type="button"
                    data-testid="mobile-stats-toggle"
                    aria-expanded={mobileStatsOpen}
                    onClick={() => setMobileStatsOpen((prev) => !prev)}
                    className="md:hidden w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 shadow-sm"
                >
                    <span className="truncate">
                        {metrics.checkedInCount}/{metrics.totalRegistrations} Checked In · {metrics.checkedInGroceryCardsCount} Grocery · {metrics.checkedInTeenCardsCount} Teen · Stats &amp; Slots
                    </span>
                    <span className="shrink-0 font-bold text-emerald-700">
                        {mobileStatsOpen ? 'Hide' : 'Show'}
                    </span>
                </button>

                <div className={mobileStatsOpen ? 'space-y-3' : 'hidden md:block md:space-y-3'}>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Registered Families
                            </span>
                            <div className="text-2xl font-extrabold text-slate-900 mt-1">
                                {metrics.totalRegistrations}
                            </div>
                            <span className="text-xs text-emerald-600 font-semibold">
                                {metrics.checkedInCount} Checked In ({metrics.pendingCount} Pending)
                            </span>
                        </div>

                        <div
                            data-testid="holiday-gifts-handed-out-card"
                            className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-sm col-span-2 sm:col-span-1"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                                    Gifts Handed Out (est.)
                                </span>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    {metrics.totalGiftsCount > 0
                                        ? `${Math.round((metrics.giftsHandedOutCount / metrics.totalGiftsCount) * 100)}%`
                                        : '0%'}
                                </span>
                            </div>
                            <div className="mt-1 flex items-baseline gap-1.5">
                                <span className="text-2xl font-extrabold text-emerald-950">
                                    {metrics.giftsHandedOutCount}
                                </span>
                                <span className="text-xs font-semibold text-emerald-700/80">
                                    / {metrics.totalGiftsCount}
                                </span>
                            </div>
                            <span className="text-xs text-emerald-800 font-semibold block">
                                {metrics.toysHandedOutCount} Toys · {metrics.checkedInTeenCardsCount} Teen Cards
                            </span>
                        </div>

                        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Total Children
                            </span>
                            <div className="text-2xl font-extrabold text-slate-900 mt-1">
                                {metrics.totalChildrenCount}
                            </div>
                            <span className="text-xs text-slate-600 font-semibold">
                                {metrics.teen13Count + metrics.teen14PlusCount} Teens (13–18)
                            </span>
                        </div>

                        <div
                            data-testid="holiday-grocery-cards-card"
                            className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm"
                        >
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Grocery Cards
                            </span>
                            <div className="text-2xl font-extrabold text-emerald-900 mt-1">
                                {metrics.groceryCardsCount}
                            </div>
                            <span className="text-xs text-emerald-700 font-semibold">
                                {metrics.checkedInGroceryCardsCount} Handed Out
                            </span>
                        </div>

                        <div
                            data-testid="holiday-teen-cards-card"
                            className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm"
                        >
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Teen 13+ Gift Cards
                            </span>
                            <div className="text-2xl font-extrabold text-amber-900 mt-1">
                                {metrics.teenCardsCount}
                            </div>
                            <span className="text-xs text-amber-700 font-semibold">
                                {metrics.checkedInTeenCardsCount} Handed Out
                            </span>
                        </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                Children Age Breakdown
                            </span>
                            {metrics.checkedInCount > 0 && (
                                <span className="text-[11px] font-semibold text-emerald-700">
                                    Registered children and check-ins by age
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 text-center">
                            {[
                                { label: 'Infant (0-1)', total: metrics.infantsCount, checkedIn: metrics.checkedInInfantsCount },
                                { label: 'Toddler (2-4)', total: metrics.toddlersCount, checkedIn: metrics.checkedInToddlersCount },
                                { label: 'Child (5-12)', total: metrics.childrenCount, checkedIn: metrics.checkedInChildrenCount },
                                { label: 'Teen 13', total: metrics.teen13Count, checkedIn: metrics.checkedInTeen13Count },
                                { label: 'Teen 14', total: metrics.teen14Count, checkedIn: metrics.checkedInTeen14Count },
                                { label: 'Teen 15', total: metrics.teen15Count, checkedIn: metrics.checkedInTeen15Count },
                                { label: 'Teen 16-18', total: metrics.teen16To18Count, checkedIn: metrics.checkedInTeen16To18Count },
                            ].map((tier) => (
                                <div
                                    key={tier.label}
                                    className="bg-slate-50 p-1.5 rounded-lg border border-slate-100"
                                >
                                    <span className="text-[10px] text-slate-500 block">{tier.label}</span>
                                    <span className="font-bold text-xs text-slate-900 block">{tier.total}</span>
                                    {metrics.checkedInCount > 0 && (
                                        <span className="text-[10px] font-semibold text-emerald-700 block">
                                            {tier.checkedIn} checked in
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 shadow-sm text-xs font-semibold text-slate-600">
                        Waitlisted Families: <span className="font-bold text-slate-900">{waitlistFamiliesCount}</span> · Children:{' '}
                        <span className="font-bold text-slate-900">{waitlistChildrenCount}</span>
                    </div>

                    {/* Time Slot Filter Pills */}
                    {activeRosterTab === 'registrations' && (
                        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-slate-600 uppercase tracking-wider">
                                <span className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                                    Time Slots (9:00 AM – 2:00 PM)
                                </span>
                                {selectedSlotFilter && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedSlotFilter(null);
                                            setCurrentPage(1);
                                        }}
                                        className="text-emerald-700 hover:text-emerald-800 text-xs font-semibold lowercase"
                                    >
                                        clear slot filter
                                    </button>
                                )}
                            </div>
                            <div className="flex items-center md:flex-wrap gap-2 overflow-x-auto md:overflow-visible pb-1 md:pb-0 scrollbar-thin">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedSlotFilter(null);
                                        setCurrentPage(1);
                                    }}
                                    className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${selectedSlotFilter === null
                                        ? 'bg-slate-900 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                        }`}
                                >
                                    All Slots ({metrics.totalRegistrations})
                                </button>
                                {HOLIDAY_TIME_SLOTS.map((s) => {
                                    const count = slotCounts[s.id] || 0;
                                    const isSelected = selectedSlotFilter === s.id;
                                    const isFull = count >= MAX_PARENTS_PER_HOLIDAY_SLOT;

                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedSlotFilter(s.id);
                                                setCurrentPage(1);
                                            }}
                                            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 border ${isSelected
                                                ? 'bg-emerald-800 text-white border-emerald-900 shadow-sm'
                                                : isFull
                                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                                }`}
                                        >
                                            <span>{s.label}</span>
                                            <span
                                                className={`text-[10px] px-1.5 py-0.5 rounded-full ${isSelected
                                                    ? 'bg-white/20 text-white'
                                                    : isFull
                                                        ? 'bg-rose-200 text-rose-900 font-extrabold'
                                                        : 'bg-slate-200 text-slate-700'
                                                    }`}
                                            >
                                                {count}/{MAX_PARENTS_PER_HOLIDAY_SLOT}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Sticky Search, Tabs & Filter Controls */}
            <div className="order-2 md:order-5 sticky top-0 z-20 md:static bg-white p-2.5 md:p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-2 md:gap-3">
                {/* Search Input & Quick Scan Button */}
                {activeRosterTab !== 'analytics' && (
                <div className="flex items-center gap-2 w-full min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                        <label htmlFor={searchInputId} className="sr-only">
                            Search by ticket number, parent, phone, child, or city
                        </label>
                        <input
                            id={searchInputId}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setCurrentPage(1);
                            }}
                            placeholder="Search by ticket #, parent, phone, child, city..."
                            className="w-full min-h-10 pl-9 pr-8 py-2 text-[16px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setCurrentPage(1);
                                }}
                                aria-label="Clear search"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsScanModalOpen(true)}
                        className="min-h-10 inline-flex items-center gap-1.5 px-3 py-2 md:px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shadow-2xs shrink-0"
                        title="Scan Ticket QR code"
                    >
                        <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Scan QR</span>
                    </button>
                </div>
                )}

                {/* Roster Tabs, Status Pills, Flagged Filter & Sort Toggle */}
                <div className="flex flex-wrap items-center gap-1.5 md:gap-2 w-full max-sm:justify-between">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveRosterTab('registrations');
                                setCurrentPage(1);
                            }}
                            className={`min-h-8 md:min-h-9 px-1.5 sm:px-2.5 md:px-3 py-1 md:py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-all ${
                                activeRosterTab === 'registrations'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            Registrations
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveRosterTab('waitlist');
                                setCurrentPage(1);
                                setSelectedSlotFilter(null);
                            }}
                            className={`min-h-8 md:min-h-9 px-1.5 sm:px-2.5 md:px-3 py-1 md:py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-all ${
                                activeRosterTab === 'waitlist'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            Waitlist
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveRosterTab('analytics');
                                setCurrentPage(1);
                                setSelectedSlotFilter(null);
                            }}
                            className={`min-h-8 md:min-h-9 px-1.5 sm:px-2.5 md:px-3 py-1 md:py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-all ${
                                activeRosterTab === 'analytics'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <span className="sm:hidden">Report</span>
                            <span className="hidden sm:inline">Event Report</span>
                        </button>
                    </div>
                    {activeRosterTab !== 'analytics' && (
                    <>
                    {activeRosterTab === 'registrations' && (
                        <div className="flex order-last w-full sm:order-none sm:w-auto gap-1 bg-slate-100 p-1 rounded-lg">
                            {HOLIDAY_STATUS_FILTERS.map(([st, label]) => (
                                <button
                                    key={st}
                                    type="button"
                                    aria-pressed={statusFilter === st}
                                    onClick={() => {
                                        saveHolidayStatusFilter(st);
                                        setCurrentPage(1);
                                    }}
                                    className={`min-h-9 grow px-1.5 sm:px-2.5 md:px-3 py-1 rounded-md text-xs font-bold sm:whitespace-nowrap transition-all ${statusFilter === st
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    )}
                    <button
                        type="button"
                        aria-pressed={flaggedOnly}
                        title="Show flagged families"
                        onClick={() => {
                            setFlaggedOnly((prev) => !prev);
                            setCurrentPage(1);
                        }}
                        className={`min-h-9 md:min-h-10 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-2 sm:px-3 md:px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            flaggedOnly
                                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                : flaggedCount > 0
                                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span><span className="max-sm:sr-only">Flagged</span> ({flaggedCount})</span>
                    </button>
                    {(needsReviewCount > 0 || needsReviewOnly) && (
                        <button
                            type="button"
                            aria-pressed={needsReviewOnly}
                            title="Show registrations flagged for staff review"
                            onClick={() => {
                                const next = !needsReviewOnly;
                                setNeedsReviewOnly(next);
                                if (next && activeRosterTab === 'registrations' && statusFilter === 'completed') {
                                    saveHolidayStatusFilter('all');
                                }
                                setCurrentPage(1);
                            }}
                            className={`min-h-9 md:min-h-10 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-2 sm:px-3 md:px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                                needsReviewOnly
                                    ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                    : 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                            }`}
                        >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Needs Review ({needsReviewCount})</span>
                        </button>
                    )}
                    {(overLimitCount > 0 || overLimitOnly) && (
                        <button
                            type="button"
                            aria-pressed={overLimitOnly}
                            title="Show families who received more gift cards than eligible"
                            onClick={() => {
                                const next = !overLimitOnly;
                                setOverLimitOnly(next);
                                if (next && activeRosterTab === 'registrations' && statusFilter === 'registered') {
                                    saveHolidayStatusFilter('all');
                                }
                                setCurrentPage(1);
                            }}
                            className={`min-h-9 md:min-h-10 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-2 sm:px-3 md:px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                                overLimitOnly
                                    ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                    : 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                            }`}
                        >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Over GC ({overLimitCount})</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={toggleTicketSortDirection}
                        data-testid="holiday-ticket-sort-toggle"
                        aria-label={
                            ticketSortDirection === 'descending'
                                ? 'Sorted by newest ticket first. Click to sort oldest first.'
                                : 'Sorted by oldest ticket first. Click to sort newest first.'
                        }
                        title={
                            ticketSortDirection === 'descending'
                                ? 'Showing newest tickets first (descending). Click for ascending.'
                                : 'Showing oldest tickets first (ascending). Click for descending.'
                        }
                        className="min-h-9 md:min-h-10 shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
                    >
                        {ticketSortDirection === 'descending' ? (
                            <>
                                <ArrowDownWideNarrow className="hidden sm:inline w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                                <span>Ticket # ↓</span>
                            </>
                        ) : (
                            <>
                                <ArrowUpNarrowWide className="hidden sm:inline w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                                <span>Ticket # ↑</span>
                            </>
                        )}
                    </button>
                    </>
                    )}
                </div>
            </div>

            <div role="status" aria-live="polite" className="sr-only">
                {sortStatusAnnouncement}
            </div>

            {loadFailed && (
                <div role="alert" className="order-3 md:order-6 flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-950">
                    {isLoaded ? 'Couldn’t refresh the roster. These details may be out of date.' : 'Couldn’t load the roster.'}
                    <button type="button" className="min-h-11 shrink-0 font-bold underline"
                        onClick={() => void loadFromSupabase({ force: true })}>
                        Retry
                    </button>
                </div>
            )}

            {/* Registrations List / Table */}
            {activeRosterTab === 'analytics' ? (
                <div className="order-3 md:order-6">
                    <HolidayEventAnalyticsReport
                        registrations={registrations}
                        variant="staff"
                        referenceDate={todayIso}
                    />
                </div>
            ) : (
            <div className="order-3 md:order-6 holiday-panel-contain bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                {isLoading && !isLoaded ? (
                    <div className="py-12 text-center text-slate-600 text-sm animate-pulse">
                        Loading registrations...
                    </div>
                ) : loadFailed && !isLoaded ? null : filteredViewModels.length === 0 ? (
                    <div className="py-16 text-center text-slate-500 space-y-2 px-4">
                        <Users className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="font-semibold text-sm">
                            {activeRosterTab === 'waitlist'
                                ? 'No waitlist families match your search / filter'
                                : 'No registrations match your search / filter'}
                        </p>
                        <p className="text-xs text-slate-600">
                            {activeRosterTab === 'waitlist'
                                ? 'Try changing your search terms.'
                                : 'Try changing the time slot, status, or search terms.'}
                        </p>
                    </div>
                ) : isDesktopLg ? (
                    /* Desktop & iPad Landscape Consolidated Table — 5 columns, zero horizontal scroll */
                    <div>
                        <table className="w-full table-fixed text-left text-sm">
                            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                                <tr>
                                    <th
                                        scope="col"
                                        aria-sort={ticketSortDirection}
                                        className="p-0 w-44"
                                    >
                                        <button
                                            type="button"
                                            title="Sort by ticket number"
                                            onClick={toggleTicketSortDirection}
                                            className="w-full min-h-9 py-3 px-4 inline-flex items-center gap-1.5 text-left uppercase font-bold tracking-wider hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-600 transition-colors cursor-pointer"
                                        >
                                            <span>Ticket &amp; Arrival</span>
                                            <ArrowDown
                                                className="w-3.5 h-3.5 text-emerald-700 shrink-0 transition-transform [th[aria-sort=ascending]_&]:rotate-180"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </th>
                                    <th scope="col" className="py-3 px-4 w-52">Family &amp; Contact</th>
                                    <th scope="col" className="py-3 px-4">Children &amp; Notes</th>
                                    <th scope="col" className="py-3 px-3 w-28">Cards</th>
                                    <th scope="col" className="py-3 px-4 w-52 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {visibleViewModels.map((vm) => (
                                    <HolidayDesktopRow
                                        key={vm.registration.id}
                                        vm={vm}
                                        onOpenShopperQR={openShopperQRModal}
                                        onOpenCheckIn={openCheckInModal}
                                        onMarkComplete={handleMarkComplete}
                                        onApproveReview={handleApproveReview}
                                        onCancelReview={handleCancelReview}
                                        onOpenEdit={openEditModal}
                                        onUndoCheckIn={handleUndoCheckIn}
                                        onDeleteRegistration={handleDeleteWaitlistRegistration}
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    /* First-Class iPad (2-col grid) & Mobile (1-col stack) Touch Cards */
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 bg-slate-50/60">
                        {visibleViewModels.map((vm, idx) => (
                            <HolidayMobileCard
                                key={vm.registration.id}
                                vm={vm}
                                isOffscreenCandidate={idx >= OFFSCREEN_CARD_START_INDEX}
                                onOpenShopperQR={openShopperQRModal}
                                onOpenCheckIn={openCheckInModal}
                                onMarkComplete={handleMarkComplete}
                                onApproveReview={handleApproveReview}
                                onCancelReview={handleCancelReview}
                                onOpenEdit={openEditModal}
                                onUndoCheckIn={handleUndoCheckIn}
                                onDeleteRegistration={handleDeleteWaitlistRegistration}
                            />
                        ))}
                    </div>
                )}

                {filteredViewModels.length > HOLIDAY_ROSTER_PAGE_SIZE && (
                    <div
                        data-testid="holiday-roster-pagination"
                        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/90 px-4 py-3 text-xs text-slate-600"
                    >
                        <div className="font-medium">
                            {isPaginated
                                ? `Showing ${pageStartIndex + 1}–${Math.min(pageStartIndex + visibleViewModels.length, filteredViewModels.length)} of ${filteredViewModels.length} families`
                                : `Showing all ${filteredViewModels.length} families`}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {isPaginated && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setRosterPage(activePage - 1)}
                                        disabled={activePage <= 1}
                                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                        Previous
                                    </button>
                                    <span className="font-semibold text-slate-700 px-1">
                                        Page {activePage} of {totalPages}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setRosterPage(activePage + 1)}
                                        disabled={activePage >= totalPages}
                                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                        Next
                                    </button>
                                </>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowAllRows((prev) => !prev)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                                {showAllRows
                                    ? `Paginate (${HOLIDAY_ROSTER_PAGE_SIZE} / page)`
                                    : `Show All (${filteredViewModels.length})`}
                            </button>
                        </div>
                    </div>
                )}
            </div>
            )}

            {showCardReport && <HolidayCardReport onClose={() => setShowCardReport(false)} />}

            {/* Check-In Modal Dialog */}
            {checkInModalReg && (
                <HolidayCheckInModal
                    key={checkInModalReg.id}
                    registration={checkInModalReg}
                    onShowShopperQR={openShopperQRModal}
                    onClose={closeCheckInModal}
                    onCheckIn={checkInRegistration}
                    onUndoCheckIn={handleUndoCheckIn}
                />
            )}

            {/* Walk-In Registration Modal */}
            {isWalkInModalOpen && (
                <HolidayWalkInModal
                    mode="walk_in"
                    slotCounts={slotCounts}
                    latestTicketNumber={latestTicketNumber}
                    onClose={closeWalkInModal}
                    onAddWalkIn={addWalkInRegistration}
                />
            )}

            {isWaitlistModalOpen && (
                <HolidayWalkInModal
                    mode="waitlist"
                    slotCounts={slotCounts}
                    latestTicketNumber={latestTicketNumber}
                    onClose={closeWaitlistModal}
                    onAddWalkIn={addWaitlistRegistration}
                />
            )}

            {/* Edit Registration Modal */}
            {editModalReg && (
                <HolidayEditRegistrationModal
                    key={editModalReg.id}
                    registration={editModalReg}
                    onClose={closeEditModal}
                    onUpdateFamily={updateFamilyRegistration}
                />
            )}

            {/* Share Public Form Modal */}
            {isShareModalOpen && <HolidayShareModal onClose={closeShareModal} />}

            {/* Holiday Ticket QR Scanner Modal */}
            <HolidayQRScannerModal
                isOpen={isScanModalOpen}
                onClose={closeScanModal}
                onSelectRegistration={openCheckInModal}
                onFastCheckIn={handleFastCheckIn}
                onShowShopperQR={openShopperQRModal}
            />

            {/* Volunteer Shopper QR Modal */}
            <HolidayShopperQRModal
                isOpen={Boolean(shopperQRModalReg)}
                onClose={closeShopperQRModal}
                registration={shopperQRModalReg}
            />
        </div>
    );
});
