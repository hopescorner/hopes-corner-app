'use client';

import { useState, useCallback, useMemo, useDeferredValue, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShowerHead, Clock, CheckCircle, XCircle, ChevronRight, User, AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { SHOWER_SLOT_OCCUPYING_STATUSES } from '@/lib/constants/constants';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { getGuestsMap } from '@/lib/utils/guestLookup';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { isShowerPendingForEndOfDay } from '@/lib/utils/serviceStatus';
import { formatSlotLabel } from '@/lib/utils/serviceSlots';
import { generateShowerSlots } from '@/lib/utils/serviceSlots';
import { getEffectiveCapacity as effectiveCapacityFor } from '@/lib/utils/blockedSlots';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';
import { ServiceSavedIcon } from './ServiceSavedIcon';
import { CompactWaiverIndicator } from '@/components/ui/CompactWaiverIndicator';
import { HousingStatusBadge } from '@/components/ui/HousingStatusBadge';
import { WalmartGiftCardBadge } from './WalmartGiftCardBadge';
import { WalmartGiftCardModal } from './WalmartGiftCardModal';
import { WalmartGiftCardReportModal } from './WalmartGiftCardReportModal';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import {
    WALMART_SHOWER_GC_AMOUNT,
    getWalmartShowerGiftCardSeason,
    isWalmartShowerGiftCardSeason,
    type ShowerWalmartGiftCard,
} from '@/lib/showers/walmartGiftCards';
import { useShowerGiftCardsStore } from '@/stores/useShowerGiftCardsStore';
import { TopShowerGuests } from './TopShowerGuests';
import CompactShowerList from './CompactShowerList';
import { ShowerDetailModal } from './ShowerDetailModal';
import { SlotBlockModal } from '../admin/SlotBlockModal';
import { EndServiceDayPanel } from './EndServiceDayPanel';
import { ServiceDatePicker } from './ServiceDatePicker';
import { useServicesDateLoad } from '@/hooks/useDateLoad';
import { DateLoadStatus } from './DateLoadStatus';
import { ServiceDayNote } from './ServiceDayNote';
import { FileText, Search, LayoutGrid, List, Settings, ChevronDown } from 'lucide-react';
import { useServiceViewDate, useServiceViewState } from '@/hooks/useServiceViewState';
import { useServiceScrollPosition } from '@/hooks/useServiceScrollPosition';
import { useServiceClock } from '@/hooks/useServiceClock';
import { useSession } from 'next-auth/react';

export function ShowersSection() {
    useServiceScrollPosition('showers');
    const showerRecords = useServicesStore((s) => s.showerRecords);
    const cancelMultipleShowers = useServicesStore((s) => s.cancelMultipleShowers);
    const addShowerRecord = useServicesStore((s) => s.addShowerRecord);
    const addShowerWaitlist = useServicesStore((s) => s.addShowerWaitlist);
    const guests = useGuestsStore((s) => s.guests);
    const { data: session } = useSession();

    const today = todayPacificDateString();
    const [selectedDate, setSelectedDate] = useServiceViewDate('showers-date', today);
    const [search, setSearch] = useServiceViewState<string>('showers-search', '');
    const query = useDeferredValue(search.trim().toLowerCase());
    const now = useServiceClock();
    const guestMap = useMemo(() => getGuestsMap(guests), [guests]);
    const [activeTab, setActiveTab] = useServiceViewState<'active' | 'completed' | 'waitlist' | 'cancelled'>('showers-filter', 'active', ['active', 'completed', 'waitlist', 'cancelled']);
    const [viewMode, setViewMode] = useServiceViewState<'grid' | 'list'>('showers-view', 'list', ['grid', 'list']);
    const [selectedShowerId, setSelectedShowerId] = useState<string | null>(null);
    const selectedRecord = selectedShowerId ? showerRecords.find((record) => record.id === selectedShowerId) : undefined;
    const selectedGuest = selectedRecord ? guestMap.get(selectedRecord.guestId) : undefined;
    const [assignGuestId, setAssignGuestId] = useState<string | null>(null);
    const blockedSlots = useBlockedSlotsStore((s) => s.blockedSlots);
    const [showSlotManager, setShowSlotManager] = useState(false);
    const [backfillGuestId, setBackfillGuestId] = useState('');
    const [backfillSlotTime, setBackfillSlotTime] = useState('');
    const [isAddingBackfill, setIsAddingBackfill] = useState(false);
    const [showAddForm, setShowAddForm] = useState(false);
    const [giftCardTarget, setGiftCardTarget] = useState<{ guestId: string; guestName: string; recordId: string } | null>(null);
    const [showGiftCardReport, setShowGiftCardReport] = useState(false);
    const giftCardSeason = useMemo(() => getWalmartShowerGiftCardSeason(selectedDate), [selectedDate]);
    const showGiftCards = isWalmartShowerGiftCardSeason(selectedDate);
    const loadGiftCardsForSeason = useShowerGiftCardsStore((s) => s.loadForSeason);
    const giftCardsByGuestId = useShowerGiftCardsStore((s) => s.byGuestId);
    const giftCardsIssuedCount = useShowerGiftCardsStore((s) => s.records.length);
    const giftCardLimit = useShowerGiftCardsStore((s) => s.limit);
    const giftCardsRemaining = Math.max(0, giftCardLimit - giftCardsIssuedCount);
    const giftCardProgressPct = giftCardLimit > 0 ? Math.min(100, Math.round((giftCardsIssuedCount / giftCardLimit) * 100)) : 0;

    useEffect(() => {
        if (!showGiftCards || !giftCardSeason) return;
        void loadGiftCardsForSeason(giftCardSeason);
    }, [showGiftCards, giftCardSeason, loadGiftCardsForSeason]);

    // Check if user is admin/staff
    const userRole = (session?.user as any)?.role || '';
    const isAdmin = ['admin', 'board', 'staff'].includes(userRole);
    const canViewShowerReports = ['admin', 'staff'].includes(userRole);

    // Check if viewing historical data
    const isViewingPast = selectedDate !== today;
    const dateLoad = useServicesDateLoad(selectedDate, today);

    const getRecordDateKey = useCallback(
        (record: any) => record?.dateKey || pacificDateStringFrom(record?.date),
        []
    );

    // Sort showers earliest to latest by slot time, then by createdAt
    const sortByTime = useCallback((a: any, b: any) => {
        const parseSlotMinutes = (t: string | null | undefined): number => {
            if (!t) return Number.POSITIVE_INFINITY;
            const [h, m] = String(t).split(':');
            return parseInt(h, 10) * 60 + parseInt(m || '0', 10);
        };
        const timeDiff = parseSlotMinutes(a.time) - parseSlotMinutes(b.time);
        if (timeDiff !== 0) return timeDiff;
        const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aCreated - bCreated;
    }, []);

    const selectedDateRecords = useMemo(() => showerRecords.filter((record) => getRecordDateKey(record) === selectedDate), [showerRecords, selectedDate, getRecordDateKey]);
    const matchesSearch = useCallback((record: any) => {
        const guest = guestMap.get(record.guestId);
        return !query || [guest?.name, guest?.preferredName, guest?.firstName, guest?.lastName].join(' ').toLowerCase().includes(query);
    }, [guestMap, query]);

    const activeShowers = useMemo(
        () => selectedDateRecords.filter((r) => r.status === 'booked' || r.status === 'awaiting').sort(sortByTime),
        [selectedDateRecords, sortByTime]
    );
    const completedShowers = useMemo(
        () => selectedDateRecords.filter((r) => r.status === 'done').sort(sortByTime),
        [selectedDateRecords, sortByTime]
    );
    const waitlistedShowers = useMemo(
        () => selectedDateRecords.filter((r) => r.status === 'waitlisted').sort((a, b) => {
            const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return aCreated - bCreated;
        }),
        [selectedDateRecords]
    );
    const cancelledShowers = useMemo(
        () => selectedDateRecords.filter((r) => r.status === 'cancelled' || r.status === 'no_show').sort(sortByTime),
        [selectedDateRecords, sortByTime]
    );

    const pendingShowers = useMemo(() => {
        // For today only - pending showers for end-of-day cancellation.
        // Matches the confirmation dialog copy (booked, awaiting, waitlisted):
        // terminal no_show rows are already closed out and must not be
        // re-cancelled.
        const todaysRecords = showerRecords.filter((r) => getRecordDateKey(r) === today);
        return todaysRecords.filter((r) => isShowerPendingForEndOfDay(r.status));
    }, [showerRecords, today, getRecordDateKey]);

    const selectedDateSlots = useMemo(() => {
        const selectedDateObject = new Date(`${selectedDate}T12:00:00`);
        return generateShowerSlots(selectedDateObject);
    }, [selectedDate]);

    // Per-time availability for the selected date: half-blocked times have
    // effective capacity 1, fully blocked 0 (see blockedSlots helpers).
    // Used by both the backfill slot picker and waitlist assign dialog.
    const slotAvailability = useCallback((slotTime: string) => {
        const count = selectedDateRecords.filter(
            (record) => record.time === slotTime && SHOWER_SLOT_OCCUPYING_STATUSES.has(record.status)
        ).length;
        const rows = Array.isArray(blockedSlots) ? blockedSlots : [];
        const effective = effectiveCapacityFor(rows, 'shower', slotTime, selectedDate);
        const isBlocked = effective === 0;
        const isFull = !isBlocked && count >= effective;
        return { count, effective, isBlocked, isFull, disabled: isBlocked || isFull };
    }, [blockedSlots, selectedDate, selectedDateRecords]);

    const selectableGuests = useMemo(() => {
        if (!showAddForm) return [];
        return (guests || [])
            .filter((guest) => guest?.id)
            .sort((firstGuest, secondGuest) => {
                const firstName = (firstGuest.preferredName || firstGuest.name || `${firstGuest.firstName || ''} ${firstGuest.lastName || ''}`).toString();
                const secondName = (secondGuest.preferredName || secondGuest.name || `${secondGuest.firstName || ''} ${secondGuest.lastName || ''}`).toString();
                return firstName.localeCompare(secondName);
            });
    }, [guests, showAddForm]);

    const currentList = useMemo(() => {
        const lists = { active: activeShowers, completed: completedShowers, waitlist: waitlistedShowers, cancelled: cancelledShowers };
        // Search the entire day without changing the tab staff return to when they clear the search.
        return query ? Object.values(lists).flat().filter(matchesSearch) : lists[activeTab];
    }, [query, activeTab, activeShowers, completedShowers, waitlistedShowers, cancelledShowers, matchesSearch]);

    const timeCues = useMemo(() => {
        const cues = new Map<string, string>();
        if (isViewingPast) return cues;
        const pacificTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
        const nextTime = activeShowers.find((record) => record.time && record.time > pacificTime)?.time;
        for (const record of activeShowers) {
            if (record.time === nextTime) cues.set(record.id, 'Next');
            else if (record.time && record.time <= pacificTime) cues.set(record.id, 'Due');
        }
        return cues;
    }, [activeShowers, isViewingPast, now]);

    // Build a map of waitlist record ID → queue position (1-based)
    const waitlistQueueMap = useMemo(() => {
        const map = new Map<string, number>();
        waitlistedShowers.forEach((r, i) => map.set(r.id, i + 1));
        return map;
    }, [waitlistedShowers]);

    const handleEndShowerDay = async () => {
        if (pendingShowers.length === 0) {
            toast.error('No pending showers to cancel.');
            return;
        }
        const success = await cancelMultipleShowers(pendingShowers.map((r) => r.id));
        if (success) {
            toast.success(`Cancelled ${pendingShowers.length} showers.`);
        } else {
            toast.error('Failed to cancel showers.');
        }
    };

    const handleGuestClick = (guestId: string, recordId: string) => {
        if (guestMap.has(guestId)) setSelectedShowerId(recordId);
    };

    const handleAddShowerRecord = async () => {
        if (!backfillGuestId) {
            toast.error('Please select a guest');
            return;
        }

        setIsAddingBackfill(true);
        try {
            await addShowerRecord(backfillGuestId, backfillSlotTime || undefined, selectedDate);
            toast.success(`Shower added for ${selectedDate}`);
            setBackfillGuestId('');
            setBackfillSlotTime('');
        } catch (error: any) {
            toast.error(error?.message || 'Failed to add shower record');
        } finally {
            setIsAddingBackfill(false);
        }
    };

    const handleAddCompletedShower = async () => {
        if (!backfillGuestId) {
            toast.error('Please select a guest');
            return;
        }

        setIsAddingBackfill(true);
        try {
            await addShowerRecord(backfillGuestId, backfillSlotTime || undefined, selectedDate, 'done');
            toast.success(`Completed shower added for ${selectedDate}`);
            setBackfillGuestId('');
            setBackfillSlotTime('');
        } catch (error: any) {
            toast.error(error?.message || 'Failed to add completed shower');
        } finally {
            setIsAddingBackfill(false);
        }
    };

    const handleAddShowerWaitlist = async () => {
        if (!backfillGuestId) {
            toast.error('Please select a guest');
            return;
        }

        setIsAddingBackfill(true);
        try {
            await addShowerWaitlist(backfillGuestId, selectedDate);
            toast.success(`Waitlist entry added for ${selectedDate}`);
            setBackfillGuestId('');
            setBackfillSlotTime('');
        } catch (error: any) {
            toast.error(error?.message || 'Failed to add waitlist entry');
        } finally {
            setIsAddingBackfill(false);
        }
    };

    const inventoryBar = showGiftCards && giftCardSeason && (
        <div
            data-testid="walmart-gc-inventory-bar"
            className="rounded-xl border border-[#0053E2]/25 bg-[#0053E2]/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
            <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-[#0053E2]/20 shadow-sm">
                    <HolidayCardBrandLogo brand="walmart" className="size-6" />
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-extrabold text-[#003D99]">Walmart $25 Gift Cards</span>
                        <span className="text-sm font-bold text-slate-900">
                            {giftCardsRemaining} left of {giftCardLimit}
                        </span>
                        <span className="text-xs font-medium text-slate-600">
                            ({giftCardsIssuedCount} given · ${giftCardsIssuedCount * WALMART_SHOWER_GC_AMOUNT} / ${giftCardLimit * WALMART_SHOWER_GC_AMOUNT})
                        </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full max-w-xs overflow-hidden rounded-full bg-white border border-[#0053E2]/15">
                        <div
                            className={cn(
                                'h-full rounded-full transition-all duration-300',
                                giftCardsRemaining === 0 ? 'bg-amber-600' : 'bg-[#0053E2]',
                            )}
                            style={{ width: `${giftCardProgressPct}%` }}
                        />
                    </div>
                </div>
            </div>
            {canViewShowerReports && (
                <button
                    type="button"
                    onClick={() => setShowGiftCardReport(true)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#0053E2]/35 bg-white px-3.5 text-sm font-bold text-[#003D99] hover:bg-[#0053E2]/10 transition-colors shrink-0"
                >
                    <FileText size={16} aria-hidden="true" />
                    <span>Report / Print</span>
                </button>
            )}
        </div>
    );

    return (
        <div className="space-y-3">
            {/* Historical Data Warning Banner */}
            {isViewingPast && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3">
                    <Clock className="w-5 h-5 text-amber-800" />
                    <div>
                        <p className="text-sm font-bold text-amber-800">Viewing Historical Data</p>
                        <p className="text-xs text-amber-800">
                            You are viewing shower records from {new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}.
                            Status updates are disabled in history view.
                        </p>
                    </div>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="staff-title">Showers</h2>
                <ServiceDayNote date={selectedDate} serviceType="showers" />
            </div>

            <div data-testid="showers-toolbar" className="staff-panel relative z-20 space-y-3 bg-white p-3 md:sticky md:top-0 short:static">
                <div className="flex items-center justify-between flex-wrap gap-2">
                    <ServiceDatePicker selectedDate={selectedDate} onDateChange={setSelectedDate} isAdmin={isAdmin} />
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Manage Slots Button */}
                        <button
                            onClick={() => setShowSlotManager(true)}
                            className="min-h-11 min-w-11 flex items-center gap-2 px-4 py-2 bg-white text-slate-700 rounded-lg border hover:bg-slate-50 transition-colors"
                        >
                            <Settings className="w-4 h-4" />
                            Manage Slots
                        </button>

                        {/* View Toggle */}
                        <div className="flex bg-slate-100 p-1 rounded-lg">
                            <button
                                aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}
                                className={cn(
                                    "min-h-11 min-w-11 flex items-center justify-center p-2 rounded-md transition-all",
                                    viewMode === 'grid' ? "bg-white shadow-sm text-emerald-700" : "text-slate-500 hover:text-slate-700"
                                )}
                                title="Grid View"
                            >
                                <LayoutGrid size={16} />
                            </button>
                            <button
                                aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}
                                className={cn(
                                    "min-h-11 min-w-11 flex items-center justify-center p-2 rounded-md transition-all",
                                    viewMode === 'list' ? "bg-white shadow-sm text-emerald-700" : "text-slate-500 hover:text-slate-700"
                                )}
                                title="List View"
                            >
                                <List size={16} />
                            </button>
                        </div>

                    </div>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                    <span className="sr-only">Find shower guest</span>
                    <span className="relative flex items-center">
                        <Search aria-hidden="true" size={20} className="pointer-events-none absolute left-3 text-slate-500" />
                        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Guest name across all statuses" className="staff-search" />
                    </span>
                </label>
                {query ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 text-sm font-semibold text-emerald-900">
                        <span role="status">{!dateLoad.isReady ? 'Loading matches' : <>{currentList.length} {currentList.length === 1 ? 'match' : 'matches'} across all statuses</>}</span>
                        <button type="button" aria-label="Clear shower search" className="min-h-11 min-w-11 underline" onClick={() => setSearch('')}>Clear</button>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                        {(['active', 'completed', 'waitlist', 'cancelled'] as const).map((tab) => (
                            <button
                                key={tab}
                                type="button"
                                aria-pressed={activeTab === tab}
                                onClick={() => setActiveTab(tab)}
                                className={cn(
                                    'min-h-11 min-w-0 px-1 py-2 rounded-lg text-sm font-semibold transition-colors capitalize',
                                    activeTab === tab
                                        ? 'bg-white text-emerald-800 shadow-sm'
                                        : 'text-slate-600 hover:text-slate-800'
                                )}
                            >
                                {tab}
                                <span className="ml-1 text-sm">
                                    ({!dateLoad.isReady ? '…' : tab === 'active' ? activeShowers.length : tab === 'completed' ? completedShowers.length : tab === 'waitlist' ? waitlistedShowers.length : cancelledShowers.length})
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {!query && inventoryBar}

            {/* Content */}
            {!dateLoad.isReady ? (
                <DateLoadStatus status={dateLoad.status} label="showers" onRetry={dateLoad.retry} />
            ) : viewMode === 'list' ? (
                <CompactShowerList
                    records={currentList}
                    timeCues={timeCues}
                    onGuestClick={handleGuestClick}
                    onAssignSlot={setAssignGuestId}
                    readOnly={isViewingPast}
                    waitlistQueueMap={waitlistQueueMap}
                    showGiftCards={showGiftCards}
                    onIssueGiftCard={(guestId, guestName, recordId) => setGiftCardTarget({ guestId, guestName, recordId })}
                />
            ) : (
                /* Grid of Shower Cards */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <AnimatePresence mode="popLayout">
                        {currentList.length > 0 ? (
                            currentList.map((record) => (
                                <ShowerListItem
                                    key={record.id}
                                    record={record}
                                    guest={guestMap.get(record.guestId)}
                                    timeCue={timeCues.get(record.id)}
                                    onAssignSlot={() => setAssignGuestId(record.guestId)}
                                    onClick={() => handleGuestClick(record.guestId, record.id)}
                                    readOnly={isViewingPast}
                                    queuePosition={waitlistQueueMap.get(record.id)}
                                    showGiftCards={showGiftCards}
                                    giftCard={record.guestId ? giftCardsByGuestId[record.guestId] : undefined}
                                    onIssueGiftCard={(guestId, guestName, recordId) => setGiftCardTarget({ guestId, guestName, recordId })}
                                />
                            ))
                        ) : (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="col-span-full py-20 text-center"
                            >
                                <ShowerHead size={48} className="mx-auto text-slate-200 mb-4" />
                                <p className="text-slate-600 font-bold">{query ? 'No matching showers' : `No ${activeTab} showers found`}</p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            )}

            {query && inventoryBar}

            {isAdmin && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setShowAddForm(!showAddForm)}
                        className="min-h-11 min-w-11 w-full flex items-center justify-between px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors"
                        aria-expanded={showAddForm}
                    >
                        <span className="flex items-center gap-2">
                            <ShowerHead size={16} className="text-sky-700" />
                            Add Shower Record
                            <span className="text-sm font-normal text-slate-600">
                                (saves to {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})
                            </span>
                        </span>
                        <ChevronDown size={16} className={cn("text-slate-600 transition-transform", showAddForm && "rotate-180")} />
                    </button>
                    {showAddForm && (
                        <div className="px-4 pb-4 border-t border-slate-100">
                            <div className="flex flex-col lg:flex-row lg:items-end gap-3 pt-3">
                                <div className="flex-1">
                                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-1">Add Individual Shower Record</p>
                                    <select
                                        value={backfillGuestId}
                                        onChange={(event) => setBackfillGuestId(event.target.value)}
                                        className="min-h-11 min-w-11 w-full p-2.5 rounded-lg border border-slate-200 bg-white text-base"
                                    >
                                        <option value="">Select guest</option>
                                        {selectableGuests.map((guest) => {
                                            const displayName = guest.preferredName || guest.name || `${guest.firstName || ''} ${guest.lastName || ''}`.trim() || 'Guest';
                                            return (
                                                <option key={guest.id} value={guest.id}>
                                                    {displayName}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>
                                <div className="w-full lg:w-56">
                                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-1">Slot (Optional)</p>
                                    <select
                                        value={backfillSlotTime}
                                        onChange={(event) => setBackfillSlotTime(event.target.value)}
                                        className="min-h-11 min-w-11 w-full p-2.5 rounded-lg border border-slate-200 bg-white text-base"
                                    >
                                        <option value="">No slot time</option>
                                        {selectedDateSlots.map((slotTime) => {
                                            const availability = slotAvailability(slotTime);
                                            const suffix = availability.isBlocked
                                                ? ' — Blocked'
                                                : availability.isFull
                                                    ? ` — Full (${availability.count}/${availability.effective})`
                                                    : availability.effective === 1
                                                        ? ` — 1 spot left (${availability.count}/${availability.effective})`
                                                        : '';
                                            return (
                                                <option key={slotTime} value={slotTime} disabled={availability.disabled}>
                                                    {formatSlotLabel(slotTime)}{suffix}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleAddShowerRecord}
                                        disabled={!backfillGuestId || isAddingBackfill}
                                        className={cn(
                                            "px-4 py-2.5 rounded-lg text-sm font-bold transition-colors",
                                            !backfillGuestId || isAddingBackfill
                                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                                : 'bg-sky-700 text-white hover:bg-sky-700'
                                        )}
                                    >
                                        {isAddingBackfill ? 'Saving...' : 'Add Shower'}
                                    </button>
                                    <button
                                        onClick={handleAddCompletedShower}
                                        disabled={!backfillGuestId || isAddingBackfill}
                                        className={cn(
                                            "px-4 py-2.5 rounded-lg text-sm font-bold transition-colors",
                                            !backfillGuestId || isAddingBackfill
                                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                                : 'bg-emerald-700 text-white hover:bg-emerald-800'
                                        )}
                                    >
                                        Add Done
                                    </button>
                                    <button
                                        onClick={handleAddShowerWaitlist}
                                        disabled={!backfillGuestId || isAddingBackfill}
                                        className={cn(
                                            "px-4 py-2.5 rounded-lg text-sm font-bold transition-colors",
                                            !backfillGuestId || isAddingBackfill
                                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                                : 'bg-amber-700 text-white hover:bg-amber-800'
                                        )}
                                    >
                                        Add Waitlist
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* End Service Day Panel - Only show for today */}
            {!isViewingPast && (
                <EndServiceDayPanel
                    showShower={true}
                    showLaundry={false}
                    pendingShowerCount={pendingShowers.length}
                    onEndShowerDay={handleEndShowerDay}
                    onEndLaundryDay={async () => { }}
                    isAdmin={isAdmin}
                />
            )}

            {canViewShowerReports && <TopShowerGuests key={today} />}

            {/* Detail Modal */}
            {selectedRecord && selectedGuest && (
                <ShowerDetailModal
                    isOpen={true}
                    onClose={() => setSelectedShowerId(null)}
                    record={selectedRecord}
                    guest={selectedGuest}
                    readOnly={isViewingPast}
                />
            )}

            {assignGuestId && !isViewingPast && <ShowerSlotDialog
                guestName={guestMap.get(assignGuestId)?.preferredName || guestMap.get(assignGuestId)?.name || 'Guest'}
                slots={selectedDateSlots.map((time) => ({
                    time,
                    disabled: slotAvailability(time).disabled,
                }))}
                onClose={() => setAssignGuestId(null)}
                onAssign={async (time) => {
                    await addShowerRecord(assignGuestId, time, selectedDate);
                    toast.success(`Shower assigned for ${formatSlotLabel(time)}`);
                    setAssignGuestId(null);
                }}
            />}

            {/* Slot Manager Modal */}
            <SlotBlockModal
                isOpen={showSlotManager}
                onClose={() => setShowSlotManager(false)}
                serviceType="shower"
            />

            {giftCardTarget && (
                <WalmartGiftCardModal
                    isOpen={true}
                    onClose={() => setGiftCardTarget(null)}
                    guestId={giftCardTarget.guestId}
                    guestName={giftCardTarget.guestName}
                    showerReservationId={giftCardTarget.recordId}
                />
            )}

            {showGiftCardReport && giftCardSeason && (
                <WalmartGiftCardReportModal
                    isOpen={true}
                    onClose={() => setShowGiftCardReport(false)}
                    season={giftCardSeason}
                />
            )}
        </div>
    );
}

function ShowerListItem({ record, guest, onClick, readOnly = false, queuePosition, timeCue, onAssignSlot, showGiftCards = false, giftCard, onIssueGiftCard }: { record: any, guest: any, onClick?: () => void, readOnly?: boolean, queuePosition?: number, timeCue?: string, onAssignSlot?: () => void, showGiftCards?: boolean, giftCard?: ShowerWalmartGiftCard, onIssueGiftCard?: (guestId: string, guestName: string, recordId: string) => void }) {
    const [isUpdating, setIsUpdating] = useState(false);
    const updateShowerStatus = useServicesStore((s) => s.updateShowerStatus);

    const handleCancel = async () => {
        if (readOnly) return;
        if (!window.confirm('Are you sure you want to cancel this shower?')) return;
        setIsUpdating(true);
        try {
            const success = await updateShowerStatus(record.id, 'cancelled');
            if (success) {
                toast.success('Shower cancelled');
            } else {
                toast.error('Failed to cancel shower');
            }
        } catch (error) {
            toast.error('Failed to cancel shower');
        } finally {
            setIsUpdating(false);
        }
    };

    const handleStatusUpdate = async (newStatus: string) => {
        if (readOnly) return;
        setIsUpdating(true);
        try {
            const ok = await updateShowerStatus(record.id, newStatus);
            if (!ok) toast.error('Failed to update status');
            else if (newStatus === 'done') toast.success('Shower completed', { icon: <ServiceSavedIcon service="shower" /> });
            else toast.success('Status updated');
        } catch (error) {
            toast.error('Failed to update status');
        } finally {
            setIsUpdating(false);
        }
    };



    return (
        <motion.div
            initial={false}
            animate={{ y: 0 }}
            exit={{ scale: 0.95 }}
            className={cn(
                "bg-white rounded-2xl border border-slate-100 p-5 shadow-sm hover:shadow-md transition-all group relative content-auto",
                onClick ? "cursor-pointer hover:border-sky-100" : ""
            )}
            onClick={(e) => {
                // Prevent click when hitting buttons
                if ((e.target as HTMLElement).closest('button')) return;
                onClick?.();
            }}
        >
            <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                    <div className={cn(
                        "w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg shadow-sky-100",
                        record.status === 'done' ? 'bg-emerald-700' :
                        (record.status === 'cancelled' || record.status === 'no_show') ? 'bg-slate-400' :
                        record.status === 'waitlisted' ? 'bg-amber-700' : 'bg-sky-700'
                    )}>
                        {queuePosition != null ? (
                            <span className="text-base font-extrabold">#{queuePosition}</span>
                        ) : (
                            <User size={20} />
                        )}
                    </div>
                    <div>
                        <h4 className={cn(
                            "font-extrabold tracking-tight",
                            (record.status === 'cancelled' || record.status === 'no_show') ? 'text-slate-600' : 'text-slate-900'
                        )}>
                            {guest ? (guest.preferredName || guest.name) : 'Unknown Guest'}
                        </h4>
                        <div className="flex items-center gap-1.5 text-sm font-bold text-slate-600 uppercase tracking-widest mt-0.5">
                            <Clock size={16} />
                            {timeCue && <span className="font-bold text-sky-700">{timeCue}</span>}
                            {record.time ? formatSlotLabel(record.time) : (record.status === 'waitlisted' ? (queuePosition != null ? `Queue #${queuePosition}` : 'Waitlisted') : 'No time')}
                        </div>
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                            <HousingStatusBadge housingStatus={guest?.housingStatus} />
                            {showGiftCards && record.guestId && (
                                <WalmartGiftCardBadge
                                    card={giftCard}
                                    onClick={!readOnly && onIssueGiftCard
                                        ? () => onIssueGiftCard(record.guestId, guest ? (guest.preferredName || guest.name) : 'Guest', record.id)
                                        : undefined}
                                />
                            )}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/* Waiver indicator for non-completed showers */}
                    {record.status !== 'done' && record.status !== 'cancelled' && record.status !== 'no_show' && (
                        <CompactWaiverIndicator guestId={record.guestId} serviceType="shower" />
                    )}
                    <div className={cn(
                        "px-2.5 py-1 rounded-full text-sm font-extrabold uppercase tracking-widest",
                        record.status === 'done' ? 'bg-emerald-50 text-emerald-700' :
                        (record.status === 'cancelled' || record.status === 'no_show') ? 'bg-red-50 text-red-500' : 'bg-sky-50 text-sky-700'
                    )}>
                        {record.status.replace('_', ' ')}
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-auto">
                {!readOnly && record.status === 'waitlisted' && onAssignSlot && <button type="button" onClick={onAssignSlot} className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-bold text-white">Assign slot</button>}
                {record.status !== 'done' && record.status !== 'cancelled' && record.status !== 'no_show' && !readOnly && (
                    <>
                        <button
                            disabled={isUpdating}
                            onClick={() => handleStatusUpdate('done')}
                            className="min-h-11 min-w-11 flex-1 py-2 rounded-xl text-xs font-extrabold transition-all active:scale-95 flex items-center justify-center gap-2 bg-emerald-700 text-white hover:bg-emerald-800 shadow-md shadow-emerald-200"
                        >
                            {isUpdating ? <Loader2 className="animate-spin" size={14} /> : (
                                <>
                                    <CheckCircle size={14} /> COMPLETE
                                </>
                            )}
                        </button>
                        <button
                            disabled={isUpdating}
                            onClick={handleCancel}
                            className="min-h-11 min-w-11 p-2 rounded-xl bg-slate-50 text-slate-600 hover:text-red-500 hover:bg-red-50 transition-all"
                        >
                            <XCircle size={18} />
                        </button>
                    </>
                )}
                {record.status === 'done' && !readOnly && (
                    <button
                        disabled={isUpdating}
                        onClick={() => handleStatusUpdate('booked')}
                        className="min-h-11 min-w-11 w-full py-2 rounded-xl bg-slate-50 text-slate-500 hover:bg-amber-50 hover:text-amber-800 text-xs font-extrabold flex items-center justify-center gap-2 transition-all"
                    >
                        {isUpdating ? <Loader2 className="animate-spin" size={14} /> : (
                            <>
                                <RotateCcw size={14} /> REOPEN
                            </>
                        )}
                    </button>
                )}
                {(record.status === 'cancelled' || record.status === 'no_show') && !readOnly && (
                    <div className="flex items-center gap-2 w-full">
                        {record.status === 'cancelled' && (
                            <button
                                disabled={isUpdating}
                                onClick={() => handleStatusUpdate('booked')}
                                className="min-h-11 min-w-11 flex-1 py-2 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-extrabold flex items-center justify-center gap-2 transition-all"
                                aria-label="Undo cancellation"
                            >
                                {isUpdating ? <Loader2 className="animate-spin" size={14} /> : (
                                    <>
                                        <RotateCcw size={14} /> UNDO CANCEL
                                    </>
                                )}
                            </button>
                        )}
                        <button
                            disabled={isUpdating}
                            onClick={() => handleStatusUpdate('done')}
                            className="min-h-11 min-w-11 flex-1 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-extrabold flex items-center justify-center gap-2 transition-all"
                        >
                            {isUpdating ? <Loader2 className="animate-spin" size={14} /> : (
                                <>
                                    <CheckCircle size={14} /> MARK DONE
                                </>
                            )}
                        </button>
                    </div>
                )}
            </div>
        </motion.div>
    );
}

function ShowerSlotDialog({ guestName, slots, onClose, onAssign }: {
    guestName: string; slots: { time: string; disabled: boolean }[];
    onClose: () => void; onAssign: (time: string) => Promise<void>;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const saving = useRef(false);
    const [time, setTime] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        const previousFocus = document.activeElement as HTMLElement | null;
        if (typeof dialog.current?.showModal === 'function') dialog.current.showModal();
        else dialog.current?.setAttribute('open', '');
        return () => previousFocus?.focus();
    }, []);
    return createPortal(<dialog ref={dialog} role="dialog" aria-modal="true" aria-labelledby="assign-shower-title"
        onCancel={(event) => { event.preventDefault(); if (!saving.current) onClose(); }}
        className="fixed inset-x-4 top-[10dvh] bottom-auto m-auto w-auto max-w-md max-h-[70dvh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl backdrop:bg-black/50 z-[120]">
        <form className="space-y-4" onSubmit={async (event) => {
            event.preventDefault();
            if (saving.current || !time) return;
            if (slots.find((slot) => slot.time === time)?.disabled) { setError('This slot is no longer available. Choose another time.'); return; }
            saving.current = true;
            setBusy(true);
            setError('');
            try { await onAssign(time); }
            catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to assign slot'); }
            finally { saving.current = false; setBusy(false); }
        }}>
            <h2 id="assign-shower-title" className="text-xl font-bold">Assign shower slot</h2>
            <p className="text-base">{guestName}</p>
            <label className="block text-base">Shower time
                <select autoFocus required disabled={busy} value={time} onChange={(event) => setTime(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border px-3 text-base">
                    <option value="">Choose available time</option>
                    {slots.map((slot) => <option key={slot.time} value={slot.time} disabled={slot.disabled}>{formatSlotLabel(slot.time)}{slot.disabled ? ' — Unavailable' : ''}</option>)}
                </select>
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3">
                <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border px-4 text-base">Cancel</button>
                <button type="submit" disabled={busy || !time} className="min-h-11 rounded-lg bg-sky-700 px-4 text-base font-bold text-white disabled:cursor-not-allowed">{busy ? 'Saving…' : 'Assign slot'}</button>
            </div>
        </form>
    </dialog>, document.body);
}
