'use client';

import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeftRight,
    Calendar,
    Camera,
    Check,
    CheckCircle2,
    ChevronDown,
    Clock,
    FileCheck2,
    LayoutGrid,
    List,
    Loader2,
    Plus,
    RefreshCw,
    Scissors,
    Search,
    Trash2,
    UserCheck,
    UserX,
    X,
    XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useSession } from 'next-auth/react';
import { useServicesStore, type HaircutRecord } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { ServiceDatePicker } from './ServiceDatePicker';
import { HaircutMediaModal } from './HaircutMediaModal';
import { HaircutPhotosGallery } from './HaircutPhotosGallery';
import { HaircutQuickAddModal } from './HaircutQuickAddModal';
import { useServiceViewDate, useServiceViewState } from '@/hooks/useServiceViewState';
import { useServiceScrollPosition } from '@/hooks/useServiceScrollPosition';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import {
    HAIRCUT_STYLISTS,
    displayHaircutSlotTime,
    findNextAvailableHaircutSlot,
    generateHaircutSlots,
    isHaircutActiveStatus,
    normalizeHaircutSlotTime,
} from '@/lib/utils/haircutSlots';
import { cn } from '@/lib/utils/cn';
import type { HaircutStatusEnum } from '@/types/database';

type ViewMode = 'board' | 'list' | 'photos';
type ListFilter = 'active' | 'assigned' | 'waiting' | 'done' | 'cancelled';

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    assigned: {
        label: 'Assigned',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    },
    waiting: {
        label: 'Waiting',
        className: 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    },
    done: {
        label: 'Done',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    },
    cancelled: {
        label: 'Cancelled',
        className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    },
    no_show: {
        label: 'No-Show',
        className: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    },
};

export function HaircutsSection() {
    useServiceScrollPosition('haircuts');
    const today = todayPacificDateString();
    const slots = useMemo(() => generateHaircutSlots(), []);

    const {
        haircutRecords,
        addHaircutRecord,
        updateHaircutStatus,
        moveHaircutSlot,
        updateHaircutNotes,
        cancelMultipleHaircuts,
        deleteHaircutRecord,
    } = useServicesStore();
    const guestsData = useGuestsStore();
    const guests = Array.isArray(guestsData) ? guestsData : (guestsData?.guests ?? []);
    const { data: session } = useSession();

    const userRole = (session?.user as any)?.role || '';
    const isAdmin = ['admin', 'board', 'staff'].includes(userRole);
    const readOnly = userRole === 'board';

    const [selectedDate, setSelectedDate] = useServiceViewDate('haircuts-date', today);
    const [viewMode, setViewMode] = useServiceViewState<ViewMode>('haircuts-view', 'board', ['board', 'list', 'photos']);
    const [listFilter, setListFilter] = useServiceViewState<ListFilter>(
        'haircuts-filter',
        'active',
        ['active', 'assigned', 'waiting', 'done', 'cancelled'],
    );
    const [searchQuery, setSearchQuery] = useServiceViewState<string>('haircuts-search', '');
    const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase());

    const [movingRecordId, setMovingRecordId] = useState<string | null>(null);
    const [mediaTarget, setMediaTarget] = useState<{ record: HaircutRecord; guestName?: string } | null>(null);
    const [galleryRefreshKey, setGalleryRefreshKey] = useState(0);
    const [quickAddTarget, setQuickAddTarget] = useState<{
        open: boolean;
        slotTime?: string | null;
        stylistName?: string | null;
    }>({ open: false });
    const [showCancelledTray, setShowCancelledTray] = useState(false);
    const [showEndDayDialog, setShowEndDayDialog] = useState(false);
    const [isEndingDay, setIsEndingDay] = useState(false);
    const [busyRecordId, setBusyRecordId] = useState<string | null>(null);
    const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
    const [notesDraft, setNotesDraft] = useState('');

    const isViewingPast = selectedDate !== today;

    const guestNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const guest of guests || []) {
            if (!guest?.id) continue;
            const displayName =
                guest.preferredName ||
                guest.name ||
                `${guest.firstName || ''} ${guest.lastName || ''}`.trim();
            map.set(guest.id, displayName || 'Guest');
        }
        return map;
    }, [guests]);

    const { pastHaircutDays, totalWaiverCount } = useMemo(() => {
        const dayMap = new Map<string, { date: string; guestCount: number; waiverCount: number }>();
        let waivers = 0;

        for (const record of haircutRecords || []) {
            const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);
            if (!recordDate) continue;
            const entry = dayMap.get(recordDate) ?? { date: recordDate, guestCount: 0, waiverCount: 0 };
            if (isHaircutActiveStatus(record.status)) {
                entry.guestCount += 1;
            }
            if (record.photoWaiverSignedAt) {
                entry.waiverCount += 1;
                waivers += 1;
            }
            dayMap.set(recordDate, entry);
        }

        const days = Array.from(dayMap.values())
            .filter((day) => day.guestCount > 0 || day.waiverCount > 0)
            .sort((a, b) => b.date.localeCompare(a.date));

        return { pastHaircutDays: days, totalWaiverCount: waivers };
    }, [haircutRecords]);

    const recordsForDate = useMemo(() => {
        return (haircutRecords || []).filter((record) => {
            const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);
            return recordDate === selectedDate;
        });
    }, [haircutRecords, selectedDate]);

    const {
        activeRecords,
        assignedCount,
        waitingCount,
        doneCount,
        waiverCount,
        scheduledMap,
        waitingQueue,
        cancelledRecords,
        activeGuestIds,
        pendingEndOfDayIds,
    } = useMemo(() => {
        const map = new Map<string, HaircutRecord>();
        const active: HaircutRecord[] = [];
        const queue: HaircutRecord[] = [];
        const cancelled: HaircutRecord[] = [];
        const activeIds = new Set<string>();
        const pendingIds: string[] = [];

        let assigned = 0;
        let waiting = 0;
        let done = 0;
        let waivers = 0;

        for (const record of recordsForDate) {
            const status = record.status || 'done';
            if (!isHaircutActiveStatus(status)) {
                cancelled.push(record);
                continue;
            }

            active.push(record);
            activeIds.add(record.guestId);
            if (record.photoWaiverSignedAt) waivers += 1;

            if (status === 'assigned') {
                assigned += 1;
                pendingIds.push(record.id);
            } else if (status === 'waiting') {
                waiting += 1;
                pendingIds.push(record.id);
            } else if (status === 'done') {
                done += 1;
            }

            const slot = normalizeHaircutSlotTime(record.slotTime);
            if (slot && record.stylistName) {
                map.set(`${slot}|${record.stylistName}`, record);
            } else if (status === 'waiting' || status === 'assigned') {
                queue.push(record);
            }
        }

        queue.sort((a, b) => {
            const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
            const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
            return aTime - bTime;
        });

        cancelled.sort((a, b) => {
            const aTime = a.updatedAt || a.createdAt || a.date || '';
            const bTime = b.updatedAt || b.createdAt || b.date || '';
            return bTime.localeCompare(aTime);
        });

        return {
            activeRecords: active,
            assignedCount: assigned,
            waitingCount: waiting,
            doneCount: done,
            waiverCount: waivers,
            scheduledMap: map,
            waitingQueue: queue,
            cancelledRecords: cancelled,
            activeGuestIds: activeIds,
            pendingEndOfDayIds: pendingIds,
        };
    }, [recordsForDate]);

    const nextAvailableSlot = useMemo(
        () => findNextAvailableHaircutSlot(haircutRecords, selectedDate),
        [haircutRecords, selectedDate],
    );

    const totalBoardSlots = slots.length * HAIRCUT_STYLISTS.length;
    const openSlotsCount = Math.max(0, totalBoardSlots - scheduledMap.size);

    const movingRecord = useMemo(
        () => (movingRecordId ? recordsForDate.find((r) => r.id === movingRecordId) || null : null),
        [movingRecordId, recordsForDate],
    );

    const activeMediaRecord = useMemo(() => {
        if (!mediaTarget) return null;
        return haircutRecords.find((r) => r.id === mediaTarget.record.id) || mediaTarget.record;
    }, [mediaTarget, haircutRecords]);

    const activeMediaGuestName = mediaTarget
        ? mediaTarget.guestName || guestNameById.get(mediaTarget.record.guestId) || 'Guest'
        : '';

    const filteredListRecords = useMemo(() => {
        const base =
            listFilter === 'cancelled'
                ? cancelledRecords
                : listFilter === 'active'
                  ? activeRecords
                  : activeRecords.filter((r) => (r.status || 'done') === listFilter);

        const searched = deferredSearch
            ? base.filter((record) => {
                const name = (guestNameById.get(record.guestId) || '').toLowerCase();
                const stylist = (record.stylistName || '').toLowerCase();
                const notes = (record.notes || '').toLowerCase();
                return (
                    name.includes(deferredSearch) ||
                    stylist.includes(deferredSearch) ||
                    notes.includes(deferredSearch)
                );
            })
            : base;

        return searched.slice().sort((a, b) => {
            const aSlot = normalizeHaircutSlotTime(a.slotTime) || '99:99';
            const bSlot = normalizeHaircutSlotTime(b.slotTime) || '99:99';
            if (aSlot !== bSlot) return aSlot.localeCompare(bSlot);
            return (a.stylistName || '').localeCompare(b.stylistName || '');
        });
    }, [listFilter, cancelledRecords, activeRecords, deferredSearch, guestNameById]);

    const handleStatusChange = useCallback(
        async (recordId: string, nextStatus: HaircutStatusEnum, guestName: string) => {
            if (readOnly || busyRecordId) return;
            setBusyRecordId(recordId);
            try {
                const ok = await updateHaircutStatus(recordId, nextStatus);
                if (!ok) {
                    toast.error('Unable to update haircut status');
                    return;
                }
                if (movingRecordId === recordId && !isHaircutActiveStatus(nextStatus)) {
                    setMovingRecordId(null);
                }
                const labelMap: Record<HaircutStatusEnum, string> = {
                    assigned: 'Assigned',
                    waiting: 'Waiting',
                    done: 'Done',
                    cancelled: 'Cancelled',
                    no_show: 'No-Show',
                };
                toast.success(`${guestName}: ${labelMap[nextStatus]}`);
            } catch (error: any) {
                toast.error(error?.message || 'Unable to update haircut status');
            } finally {
                setBusyRecordId(null);
            }
        },
        [readOnly, busyRecordId, updateHaircutStatus, movingRecordId],
    );

    const handleMoveOrSwap = useCallback(
        async (
            sourceId: string,
            targetSlotTime: string | null,
            targetStylistName: string | null,
            nextStatus?: HaircutStatusEnum | null,
        ) => {
            if (readOnly || busyRecordId) return;
            setBusyRecordId(sourceId);
            try {
                const updated = await moveHaircutSlot(sourceId, {
                    slotTime: targetSlotTime,
                    stylistName: targetStylistName,
                    allowSwap: true,
                    nextStatus: nextStatus ?? null,
                });
                setMovingRecordId(null);
                if (targetSlotTime && targetStylistName) {
                    toast.success(
                        updated.length > 1
                            ? `Swapped slots (${displayHaircutSlotTime(targetSlotTime)} · ${targetStylistName})`
                            : `Moved to ${displayHaircutSlotTime(targetSlotTime)} · ${targetStylistName}`,
                    );
                } else {
                    toast.success('Moved to waiting list');
                }
            } catch (error: any) {
                toast.error(error?.message || 'Unable to move haircut slot');
            } finally {
                setBusyRecordId(null);
            }
        },
        [readOnly, busyRecordId, moveHaircutSlot],
    );

    const handleRebookCancelled = async (record: HaircutRecord) => {
        if (readOnly || busyRecordId) return;
        const guestName = guestNameById.get(record.guestId) || 'Guest';
        if (activeGuestIds.has(record.guestId)) {
            toast.error(`${guestName} already has an active haircut for ${selectedDate}.`);
            return;
        }
        if (!nextAvailableSlot) {
            setBusyRecordId(record.id);
            try {
                await addHaircutRecord(record.guestId, { serviceDate: selectedDate, status: 'waiting' });
                toast.success(`Re-booked ${guestName} onto the waiting list`);
            } catch (error: any) {
                toast.error(error?.message || 'Unable to re-book guest');
            } finally {
                setBusyRecordId(null);
            }
            return;
        }

        setBusyRecordId(record.id);
        try {
            await addHaircutRecord(record.guestId, {
                serviceDate: selectedDate,
                slotTime: nextAvailableSlot.slotTime,
                stylistName: nextAvailableSlot.stylistName,
                status: 'assigned',
            });
            toast.success(`Re-booked ${guestName} for ${nextAvailableSlot.label}`);
        } catch (error: any) {
            toast.error(error?.message || 'Unable to re-book guest');
        } finally {
            setBusyRecordId(null);
        }
    };

    const handleDelete = async (recordId: string) => {
        if (readOnly || busyRecordId) return;
        setBusyRecordId(recordId);
        try {
            await deleteHaircutRecord(recordId);
            if (movingRecordId === recordId) setMovingRecordId(null);
            toast.success('Haircut record deleted');
        } catch (error: any) {
            toast.error(error?.message || 'Failed to delete haircut record');
        } finally {
            setBusyRecordId(null);
        }
    };

    const handleSaveNotes = async (recordId: string) => {
        if (readOnly) return;
        const ok = await updateHaircutNotes(recordId, notesDraft);
        if (ok) {
            toast.success('Notes saved');
            setEditingNotesId(null);
        } else {
            toast.error('Failed to save notes');
        }
    };

    const handleEndHaircutDay = async () => {
        if (readOnly || pendingEndOfDayIds.length === 0 || isEndingDay) return;
        setIsEndingDay(true);
        try {
            const ok = await cancelMultipleHaircuts(pendingEndOfDayIds);
            if (ok) {
                toast.success(`Cancelled ${pendingEndOfDayIds.length} remaining haircut${pendingEndOfDayIds.length === 1 ? '' : 's'}.`);
            } else {
                toast.error('Failed to cancel remaining haircuts.');
            }
        } finally {
            setIsEndingDay(false);
            setShowEndDayDialog(false);
        }
    };

    const renderMediaBadge = (record: HaircutRecord) => {
        if (!record.photoWaiverSignedAt) return null;
        const photoCount = Number(Boolean(record.beforePhotoCaptured)) + Number(Boolean(record.afterPhotoCaptured));
        return (
            <span
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                title={`Photo waiver signed · ${photoCount}/2 photos`}
            >
                <FileCheck2 size={10} aria-hidden="true" />
                {photoCount}/2
            </span>
        );
    };

    return (
        <div className="space-y-6">
            {viewMode !== 'photos' && isViewingPast && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <Clock size={18} className="shrink-0" aria-hidden="true" />
                    <div className="text-xs sm:text-sm">
                        <span className="font-bold">Viewing historical haircut schedule:</span>{' '}
                        {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', {
                            weekday: 'long',
                            month: 'long',
                            day: 'numeric',
                            year: 'numeric',
                        })}
                    </div>
                </div>
            )}

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
                            {viewMode === 'photos' ? 'Haircut Photos & Waivers' : 'Haircut Schedule'}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                            Live sync
                        </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {viewMode === 'photos'
                            ? 'Browse, search, and download signed photo waivers and before/after haircut photos from any haircut day.'
                            : 'Manage stylist chairs, waiting guests, cancellations, and optional photo waivers in real time.'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {viewMode !== 'photos' && (
                        <>
                            <ServiceDatePicker selectedDate={selectedDate} onDateChange={setSelectedDate} isAdmin={isAdmin} />

                            {isAdmin && pastHaircutDays.length > 0 && (
                                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                    <Calendar size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                                    <span className="sr-only">Past haircut days</span>
                                    <select
                                        aria-label="Past haircut days"
                                        value={pastHaircutDays.some((day) => day.date === selectedDate) ? selectedDate : ''}
                                        onChange={(e) => {
                                            if (e.target.value) setSelectedDate(e.target.value);
                                        }}
                                        className="bg-transparent text-xs font-bold focus:outline-none dark:bg-slate-800"
                                    >
                                        <option value="" disabled>
                                            Past Haircut Days ({pastHaircutDays.length})
                                        </option>
                                        {pastHaircutDays.map((day) => {
                                            const label = new Date(`${day.date}T12:00:00`).toLocaleDateString('en-US', {
                                                month: 'short',
                                                day: 'numeric',
                                                year: 'numeric',
                                            });
                                            return (
                                                <option key={day.date} value={day.date}>
                                                    {label}
                                                    {day.date === today ? ' (Today)' : ''} · {day.guestCount} guest
                                                    {day.guestCount === 1 ? '' : 's'}
                                                    {day.waiverCount > 0
                                                        ? ` · ${day.waiverCount} waiver${day.waiverCount === 1 ? '' : 's'}`
                                                        : ''}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </label>
                            )}
                        </>
                    )}

                    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
                        <button
                            type="button"
                            onClick={() => setViewMode('board')}
                            className={cn(
                                'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                                viewMode === 'board'
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
                            )}
                        >
                            <LayoutGrid size={14} aria-hidden="true" />
                            Board
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('list')}
                            className={cn(
                                'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                                viewMode === 'list'
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
                            )}
                        >
                            <List size={14} aria-hidden="true" />
                            Queue & List
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('photos')}
                            className={cn(
                                'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                                viewMode === 'photos'
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
                            )}
                        >
                            <Camera size={14} aria-hidden="true" />
                            Photos & Waivers
                            {totalWaiverCount > 0 && (
                                <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                                    {totalWaiverCount}
                                </span>
                            )}
                        </button>
                    </div>

                    {!readOnly && viewMode !== 'photos' && (
                        <button
                            type="button"
                            onClick={() => setQuickAddTarget({ open: true, slotTime: null, stylistName: null })}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 active:scale-95"
                        >
                            <Plus size={16} aria-hidden="true" />
                            Add Guest
                        </button>
                    )}
                </div>
            </div>

            {viewMode === 'photos' ? (
                <HaircutPhotosGallery
                    readOnly={readOnly}
                    refreshKey={galleryRefreshKey}
                    onOpenMedia={(record, guestName) => setMediaTarget({ record, guestName })}
                    onJumpToDate={(date) => {
                        setSelectedDate(date);
                        setViewMode('board');
                    }}
                />
            ) : (
                <>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Assigned</p>
                    <p className="text-xl font-extrabold text-emerald-950 dark:text-emerald-50">{assignedCount}</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 dark:border-amber-800 dark:bg-amber-950/40">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">Waiting</p>
                    <p className="text-xl font-extrabold text-amber-950 dark:text-amber-50">{waitingCount}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Done</p>
                    <p className="text-xl font-extrabold text-emerald-950 dark:text-emerald-50">{doneCount}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Open Chairs</p>
                    <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                        {openSlotsCount} <span className="text-xs font-bold text-slate-400">/ {totalBoardSlots}</span>
                    </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Photo Waivers</p>
                    <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{waiverCount}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cancelled / No-Show</p>
                    <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{cancelledRecords.length}</p>
                </div>
            </div>

            {/* Move / Swap Banner */}
            {movingRecord && !readOnly && (
                <div
                    role="status"
                    className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-500 bg-emerald-50 px-4 py-3 shadow-lg dark:border-emerald-600 dark:bg-emerald-950"
                >
                    <div className="flex items-center gap-2.5 text-sm font-bold text-emerald-950 dark:text-emerald-100">
                        <ArrowLeftRight size={18} className="text-emerald-600 dark:text-emerald-300 shrink-0" aria-hidden="true" />
                        <span>
                            Moving <strong>{guestNameById.get(movingRecord.guestId) || 'Guest'}</strong>
                            {movingRecord.slotTime && movingRecord.stylistName
                                ? ` (${displayHaircutSlotTime(movingRecord.slotTime)} · ${movingRecord.stylistName})`
                                : ' (Waiting List)'}{' '}
                            — tap any <strong>Open</strong> chair to move, or another guest&apos;s chair to swap.
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        {movingRecord.slotTime && (
                            <button
                                type="button"
                                disabled={busyRecordId === movingRecord.id}
                                onClick={() => void handleMoveOrSwap(movingRecord.id, null, null, 'waiting')}
                                className="min-h-[38px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                            >
                                Move to Waiting List
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setMovingRecordId(null)}
                            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                            Cancel Move
                        </button>
                    </div>
                </div>
            )}

            {/* Waiting / Walk-in Queue */}
            {waitingQueue.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3 dark:border-amber-800 dark:bg-amber-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Clock size={16} className="text-amber-700 dark:text-amber-300" aria-hidden="true" />
                            <h3 className="text-sm font-extrabold text-amber-900 dark:text-amber-100">
                                Waiting / Walk-in Queue ({waitingQueue.length})
                            </h3>
                        </div>
                        <span className="text-xs font-medium text-amber-800 dark:text-amber-200">
                            Seat guests into open chairs as slots free up
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {waitingQueue.map((record, index) => {
                            const guestName = guestNameById.get(record.guestId) || 'Guest';
                            const isBusy = busyRecordId === record.id;
                            const isMovingThis = movingRecordId === record.id;

                            return (
                                <div
                                    key={record.id}
                                    className={cn(
                                        'flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 dark:bg-slate-900',
                                        isMovingThis
                                            ? 'border-emerald-500 ring-2 ring-emerald-400/50'
                                            : 'border-amber-200 dark:border-amber-800',
                                    )}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-xs font-extrabold text-amber-900">
                                            #{index + 1}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                                {guestName}
                                            </p>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                                {renderMediaBadge(record)}
                                                {record.notes && (
                                                    <span className="truncate text-[11px] text-slate-500">{record.notes}</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {!readOnly && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {nextAvailableSlot && (
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        void handleMoveOrSwap(
                                                            record.id,
                                                            nextAvailableSlot.slotTime,
                                                            nextAvailableSlot.stylistName,
                                                            'waiting',
                                                        )
                                                    }
                                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                                >
                                                    Assign {displayHaircutSlotTime(nextAvailableSlot.slotTime)}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => {
                                                    setMovingRecordId(isMovingThis ? null : record.id);
                                                    setViewMode('board');
                                                }}
                                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                            >
                                                <ArrowLeftRight size={12} aria-hidden="true" />
                                                Pick Slot
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => void handleStatusChange(record.id, 'done', guestName)}
                                                aria-label={`Mark ${guestName} done`}
                                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                                            >
                                                <Check size={12} aria-hidden="true" />
                                                Done
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setMediaTarget({ record })}
                                                aria-label={`Photo waiver and photos for ${guestName}`}
                                                title="Photo waiver & before/after photos (optional)"
                                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                            >
                                                <Camera size={14} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => void handleStatusChange(record.id, 'no_show', guestName)}
                                                aria-label={`Mark ${guestName} no-show`}
                                                title="Mark no-show"
                                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800"
                                            >
                                                <UserX size={14} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => void handleStatusChange(record.id, 'cancelled', guestName)}
                                                aria-label={`Cancel ${guestName} haircut`}
                                                title="Cancel slot"
                                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800"
                                            >
                                                <XCircle size={14} aria-hidden="true" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Board View */}
            {viewMode === 'board' ? (
                <div className="space-y-4">
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
                        <table className="min-w-full border-collapse">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800/80">
                                    <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                        Time
                                    </th>
                                    {HAIRCUT_STYLISTS.map((stylist) => (
                                        <th
                                            key={stylist}
                                            className="min-w-[210px] border-b border-r border-slate-200 px-3 py-3 text-left text-xs font-extrabold uppercase tracking-wide text-slate-600 last:border-r-0 dark:border-slate-700 dark:text-slate-300"
                                        >
                                            {stylist}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {slots.map((slot) => (
                                    <tr key={slot}>
                                        <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-3 text-xs sm:text-sm font-bold text-slate-700 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                                            {displayHaircutSlotTime(slot)}
                                        </td>
                                        {HAIRCUT_STYLISTS.map((stylist) => {
                                            const cellRecord = scheduledMap.get(`${slot}|${stylist}`);
                                            const guestName = cellRecord
                                                ? guestNameById.get(cellRecord.guestId) || 'Guest'
                                                : '';
                                            const status = cellRecord?.status || 'done';
                                            const statusMeta = STATUS_BADGE[status] || STATUS_BADGE.assigned;
                                            const isMovingSource = cellRecord?.id === movingRecordId;
                                            const isMoveMode = Boolean(movingRecord && !readOnly);
                                            const canSwapHere = Boolean(
                                                isMoveMode &&
                                                    movingRecord &&
                                                    cellRecord &&
                                                    cellRecord.id !== movingRecord.id &&
                                                    movingRecord.slotTime &&
                                                    movingRecord.stylistName,
                                            );
                                            const isBusy = cellRecord ? busyRecordId === cellRecord.id : false;

                                            return (
                                                <td
                                                    key={`${slot}-${stylist}`}
                                                    className="border-b border-r border-slate-100 p-2 align-top last:border-r-0 dark:border-slate-800"
                                                >
                                                    {cellRecord ? (
                                                        <div
                                                            className={cn(
                                                                'rounded-xl border p-2.5 space-y-2 transition-all',
                                                                isMovingSource
                                                                    ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-400/50 dark:border-emerald-500 dark:bg-emerald-950/60'
                                                                    : status === 'done'
                                                                      ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/20'
                                                                      : status === 'waiting'
                                                                        ? 'border-amber-200 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20'
                                                                        : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/20',
                                                            )}
                                                        >
                                                            <div className="flex items-start justify-between gap-1.5">
                                                                <div className="min-w-0">
                                                                    <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                                                        {guestName}
                                                                    </p>
                                                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                                                        <span
                                                                            className={cn(
                                                                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold',
                                                                                statusMeta.className,
                                                                            )}
                                                                        >
                                                                            {statusMeta.label}
                                                                        </span>
                                                                        {renderMediaBadge(cellRecord)}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {cellRecord.notes && (
                                                                <p className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                                                    {cellRecord.notes}
                                                                </p>
                                                            )}

                                                            {canSwapHere && movingRecord ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={busyRecordId === movingRecord.id}
                                                                    onClick={() =>
                                                                        void handleMoveOrSwap(movingRecord.id, slot, stylist)
                                                                    }
                                                                    className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                                                >
                                                                    <ArrowLeftRight size={13} aria-hidden="true" />
                                                                    Swap with {guestName}
                                                                </button>
                                                            ) : !readOnly ? (
                                                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                                                    {status === 'assigned' && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={isBusy}
                                                                            onClick={() =>
                                                                                void handleStatusChange(
                                                                                    cellRecord.id,
                                                                                    'waiting',
                                                                                    guestName,
                                                                                )
                                                                            }
                                                                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                                                        >
                                                                            <UserCheck size={12} aria-hidden="true" />
                                                                            Check In
                                                                        </button>
                                                                    )}
                                                                    {status === 'waiting' && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={isBusy}
                                                                            onClick={() =>
                                                                                void handleStatusChange(
                                                                                    cellRecord.id,
                                                                                    'done',
                                                                                    guestName,
                                                                                )
                                                                            }
                                                                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                                                        >
                                                                            <CheckCircle2 size={12} aria-hidden="true" />
                                                                            Mark Done
                                                                        </button>
                                                                    )}
                                                                    {status === 'done' && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={isBusy}
                                                                            onClick={() =>
                                                                                void handleStatusChange(
                                                                                    cellRecord.id,
                                                                                    'waiting',
                                                                                    guestName,
                                                                                )
                                                                            }
                                                                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                                                        >
                                                                            Reopen
                                                                        </button>
                                                                    )}

                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() =>
                                                                            setMovingRecordId(
                                                                                isMovingSource ? null : cellRecord.id,
                                                                            )
                                                                        }
                                                                        aria-label={`Move ${guestName}`}
                                                                        title="Move or swap slot"
                                                                        className={cn(
                                                                            'inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border p-1.5 transition-colors',
                                                                            isMovingSource
                                                                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                                                                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                                        )}
                                                                    >
                                                                        <ArrowLeftRight size={13} aria-hidden="true" />
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setMediaTarget({ record: cellRecord })}
                                                                        aria-label={`Photo waiver and photos for ${guestName}`}
                                                                        title="Photo waiver & before/after photos (optional)"
                                                                        className={cn(
                                                                            'inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border p-1.5 transition-colors',
                                                                            cellRecord.photoWaiverSignedAt
                                                                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                                                                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                                        )}
                                                                    >
                                                                        <Camera size={13} aria-hidden="true" />
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() =>
                                                                            void handleStatusChange(
                                                                                cellRecord.id,
                                                                                'no_show',
                                                                                guestName,
                                                                            )
                                                                        }
                                                                        aria-label={`Mark ${guestName} no-show`}
                                                                        title="Mark no-show (frees slot)"
                                                                        className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                                                                    >
                                                                        <UserX size={13} aria-hidden="true" />
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() =>
                                                                            void handleStatusChange(
                                                                                cellRecord.id,
                                                                                'cancelled',
                                                                                guestName,
                                                                            )
                                                                        }
                                                                        aria-label={`Cancel ${guestName} haircut`}
                                                                        title="Cancel slot (frees slot)"
                                                                        className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                                                                    >
                                                                        <XCircle size={13} aria-hidden="true" />
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                cellRecord.photoWaiverSignedAt && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setMediaTarget({ record: cellRecord })}
                                                                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-bold text-emerald-700"
                                                                    >
                                                                        <Camera size={12} aria-hidden="true" />
                                                                        View Photos
                                                                    </button>
                                                                )
                                                            )}
                                                        </div>
                                                    ) : isMoveMode && movingRecord ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyRecordId === movingRecord.id}
                                                            onClick={() =>
                                                                void handleMoveOrSwap(movingRecord.id, slot, stylist)
                                                            }
                                                            className="w-full min-h-[54px] rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-50/80 px-3 py-2 text-center text-xs font-extrabold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200"
                                                        >
                                                            Drop Here
                                                        </button>
                                                    ) : !readOnly ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setQuickAddTarget({
                                                                    open: true,
                                                                    slotTime: slot,
                                                                    stylistName: stylist,
                                                                })
                                                            }
                                                            aria-label={`Assign ${stylist} at ${displayHaircutSlotTime(slot)}`}
                                                            className="w-full min-h-[54px] rounded-xl border border-dashed border-slate-200 px-3 py-2 text-left text-xs font-semibold text-slate-400 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 hover:text-emerald-700 dark:border-slate-700 dark:hover:border-emerald-700 dark:hover:text-emerald-300"
                                                        >
                                                            + Open
                                                        </button>
                                                    ) : (
                                                        <div className="min-h-[54px] rounded-xl border border-dashed border-slate-100 px-3 py-2 text-xs text-slate-300 dark:border-slate-800">
                                                            Open
                                                        </div>
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Cancelled & No-Show Tray */}
                    {cancelledRecords.length > 0 && (
                        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-900">
                            <button
                                type="button"
                                onClick={() => setShowCancelledTray((prev) => !prev)}
                                className="flex w-full min-h-[48px] items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                                aria-expanded={showCancelledTray}
                            >
                                <span>Cancelled & No-Show ({cancelledRecords.length})</span>
                                <ChevronDown
                                    size={16}
                                    className={cn('transition-transform', showCancelledTray && 'rotate-180')}
                                />
                            </button>
                            {showCancelledTray && (
                                <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                                    {cancelledRecords.map((record) => {
                                        const guestName = guestNameById.get(record.guestId) || 'Guest';
                                        const meta = STATUS_BADGE[record.status] || STATUS_BADGE.cancelled;
                                        const isBusy = busyRecordId === record.id;
                                        return (
                                            <div
                                                key={record.id}
                                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                                            >
                                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                                        {guestName}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold',
                                                            meta.className,
                                                        )}
                                                    >
                                                        {meta.label}
                                                    </span>
                                                    {record.slotTime && (
                                                        <span className="text-xs font-medium text-slate-500">
                                                            was {displayHaircutSlotTime(record.slotTime)}
                                                            {record.stylistName ? ` · ${record.stylistName}` : ''}
                                                        </span>
                                                    )}
                                                </div>
                                                {!readOnly && (
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() => void handleRebookCancelled(record)}
                                                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                                        >
                                                            <RefreshCw size={12} aria-hidden="true" />
                                                            Re-book
                                                        </button>
                                                        {isAdmin && (
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => void handleDelete(record.id)}
                                                                aria-label={`Delete ${guestName} cancelled haircut`}
                                                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800"
                                                            >
                                                                <Trash2 size={14} aria-hidden="true" />
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            ) : (
                /* Queue & List View */
                <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="flex flex-wrap gap-1.5">
                            {(
                                [
                                    { id: 'active', label: `Active (${activeRecords.length})` },
                                    { id: 'assigned', label: `Assigned (${assignedCount})` },
                                    { id: 'waiting', label: `Waiting (${waitingCount})` },
                                    { id: 'done', label: `Done (${doneCount})` },
                                    { id: 'cancelled', label: `Cancelled / No-Show (${cancelledRecords.length})` },
                                ] as const
                            ).map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setListFilter(tab.id)}
                                    className={cn(
                                        'min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                                        listFilter === tab.id
                                            ? 'border-emerald-600 bg-emerald-600 text-white'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                                    )}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <div className="relative w-full md:w-72">
                            <Search
                                size={15}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                aria-hidden="true"
                            />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Filter by guest, stylist, notes…"
                                aria-label="Filter haircut list"
                                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                            />
                        </div>
                    </div>

                    {filteredListRecords.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                            <Scissors size={28} className="mx-auto mb-2 text-slate-300" aria-hidden="true" />
                            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                                No haircuts match this filter
                            </p>
                            {!readOnly && (
                                <button
                                    type="button"
                                    onClick={() => setQuickAddTarget({ open: true, slotTime: null, stylistName: null })}
                                    className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                                >
                                    <Plus size={14} aria-hidden="true" />
                                    Add Guest
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {filteredListRecords.map((record) => {
                                const guestName = guestNameById.get(record.guestId) || 'Guest';
                                const status = record.status || 'done';
                                const statusMeta = STATUS_BADGE[status] || STATUS_BADGE.assigned;
                                const isActive = isHaircutActiveStatus(status);
                                const isBusy = busyRecordId === record.id;
                                const isEditingNotes = editingNotesId === record.id;

                                return (
                                    <div
                                        key={record.id}
                                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-slate-700 dark:bg-slate-900"
                                    >
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                                                        {guestName}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                                                            statusMeta.className,
                                                        )}
                                                    >
                                                        {statusMeta.label}
                                                    </span>
                                                    {renderMediaBadge(record)}
                                                </div>
                                                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                                    {record.slotTime && record.stylistName
                                                        ? `${displayHaircutSlotTime(record.slotTime)} · ${record.stylistName}`
                                                        : 'Waiting List (No Chair Assigned)'}
                                                </p>
                                            </div>

                                            {!readOnly && (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    {isActive ? (
                                                        <>
                                                            {status === 'assigned' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        void handleStatusChange(
                                                                            record.id,
                                                                            'waiting',
                                                                            guestName,
                                                                        )
                                                                    }
                                                                    className="min-h-[40px] rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                                                >
                                                                    Check In (Waiting)
                                                                </button>
                                                            )}
                                                            {status !== 'done' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        void handleStatusChange(
                                                                            record.id,
                                                                            'done',
                                                                            guestName,
                                                                        )
                                                                    }
                                                                    className="min-h-[40px] rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                                                >
                                                                    Mark Done
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => {
                                                                    setMovingRecordId(record.id);
                                                                    setViewMode('board');
                                                                }}
                                                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                                            >
                                                                <ArrowLeftRight size={13} aria-hidden="true" />
                                                                Move / Swap
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setMediaTarget({ record })}
                                                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                                            >
                                                                <Camera size={13} aria-hidden="true" />
                                                                {record.photoWaiverSignedAt ? 'Waiver & Photos' : 'Photo Waiver'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() =>
                                                                    void handleStatusChange(
                                                                        record.id,
                                                                        'no_show',
                                                                        guestName,
                                                                    )
                                                                }
                                                                className="min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                                            >
                                                                No-Show
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() =>
                                                                    void handleStatusChange(
                                                                        record.id,
                                                                        'cancelled',
                                                                        guestName,
                                                                    )
                                                                }
                                                                className="min-h-[40px] rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                                            >
                                                                Cancel
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => void handleRebookCancelled(record)}
                                                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                                            >
                                                                <RefreshCw size={13} aria-hidden="true" />
                                                                Re-book
                                                            </button>
                                                            {isAdmin && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    onClick={() => void handleDelete(record.id)}
                                                                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-red-600"
                                                                >
                                                                    <Trash2 size={13} aria-hidden="true" />
                                                                    Delete
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Notes Row */}
                                        <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
                                            {isEditingNotes && !readOnly ? (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={notesDraft}
                                                        onChange={(e) => setNotesDraft(e.target.value)}
                                                        placeholder="Add haircut notes…"
                                                        aria-label={`Notes for ${guestName}`}
                                                        className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleSaveNotes(record.id)}
                                                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                                                    >
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingNotesId(null)}
                                                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                                    <span>{record.notes || 'No haircut notes'}</span>
                                                    {!readOnly && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingNotesId(record.id);
                                                                setNotesDraft(record.notes || '');
                                                            }}
                                                            className="font-bold text-emerald-700 hover:underline dark:text-emerald-300"
                                                        >
                                                            {record.notes ? 'Edit note' : '+ Add note'}
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* End Haircut Day Panel */}
            {!readOnly && selectedDate === today && pendingEndOfDayIds.length > 0 && (
                <div className="flex flex-col gap-3 rounded-xl border border-red-200/80 bg-gradient-to-r from-red-50 to-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-red-100 p-2.5 text-red-600">
                            <XCircle size={20} aria-hidden="true" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-red-900">End Haircut Day</h3>
                            <p className="text-xs text-red-700/90">
                                Cancel all {pendingEndOfDayIds.length} remaining assigned or waiting haircuts
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowEndDayDialog(true)}
                        disabled={isEndingDay}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-red-200 bg-white px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                        {isEndingDay ? <Loader2 size={16} className="animate-spin" /> : <Scissors size={16} />}
                        End Haircuts ({pendingEndOfDayIds.length})
                    </button>
                </div>
            )}
                </>
            )}

            {/* End Haircut Day Confirmation */}
            {showEndDayDialog && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
                    onClick={() => setShowEndDayDialog(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="end-haircut-title"
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 dark:bg-slate-900"
                    >
                        <div className="flex items-center gap-3">
                            <div className="rounded-full bg-red-100 p-3 text-red-600">
                                <AlertTriangle size={22} aria-hidden="true" />
                            </div>
                            <div>
                                <h3 id="end-haircut-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
                                    End Haircut Day?
                                </h3>
                                <p className="text-xs text-slate-500">This cancels all remaining active slots.</p>
                            </div>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">
                            Cancel all <strong>{pendingEndOfDayIds.length}</strong> remaining assigned or waiting haircuts for today?
                        </p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => setShowEndDayDialog(false)}
                                className="min-h-[44px] flex-1 rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200"
                            >
                                Keep Open
                            </button>
                            <button
                                type="button"
                                disabled={isEndingDay}
                                onClick={() => void handleEndHaircutDay()}
                                className="min-h-[44px] flex-1 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                                End Haircuts
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <HaircutQuickAddModal
                isOpen={quickAddTarget.open}
                selectedDate={selectedDate}
                initialSlotTime={quickAddTarget.slotTime}
                initialStylistName={quickAddTarget.stylistName}
                guests={guests}
                haircutRecords={haircutRecords}
                activeGuestIds={activeGuestIds}
                waitingQueue={waitingQueue}
                nextAvailableSlot={nextAvailableSlot}
                guestNameById={guestNameById}
                onClose={() => setQuickAddTarget({ open: false })}
                onAssignFromQueue={async (recordId, slotTime, stylistName) => {
                    await handleMoveOrSwap(recordId, slotTime, stylistName, 'waiting');
                }}
            />

            <HaircutMediaModal
                isOpen={Boolean(activeMediaRecord)}
                record={activeMediaRecord}
                guestName={activeMediaGuestName}
                readOnly={readOnly}
                onClose={() => {
                    setMediaTarget(null);
                    setGalleryRefreshKey((prev) => prev + 1);
                }}
            />
        </div>
    );
}
