'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Loader2, Scissors, Search, UserPlus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useServicesStore, type HaircutRecord } from '@/stores/useServicesStore';
import { getGuestBanDetails } from '@/lib/utils/banUtils';
import {
    HAIRCUT_STYLISTS,
    displayHaircutSlotTime,
    generateHaircutSlots,
    isHaircutActiveStatus,
    normalizeHaircutSlotTime,
    type NextAvailableHaircutSlot,
} from '@/lib/utils/haircutSlots';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import type { HaircutStatusEnum } from '@/types/database';

interface HaircutQuickAddModalProps {
    isOpen: boolean;
    selectedDate: string;
    initialSlotTime?: string | null;
    initialStylistName?: string | null;
    guests: any[];
    haircutRecords: HaircutRecord[];
    activeGuestIds: Set<string>;
    waitingQueue: HaircutRecord[];
    nextAvailableSlot: NextAvailableHaircutSlot | null;
    guestNameById: Map<string, string>;
    onClose: () => void;
    onAssignFromQueue: (recordId: string, slotTime: string, stylistName: string) => Promise<void>;
}

export function HaircutQuickAddModal({
    isOpen,
    selectedDate,
    initialSlotTime,
    initialStylistName,
    guests,
    haircutRecords,
    activeGuestIds,
    waitingQueue,
    nextAvailableSlot,
    guestNameById,
    onClose,
    onAssignFromQueue,
}: HaircutQuickAddModalProps) {
    const services = useServicesStore();
    const addHaircutRecord = services?.addHaircutRecord;

    const dialogRef = useRef<HTMLDialogElement>(null);
    const pressedOutsideRef = useRef(false);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const [searchQuery, setSearchQuery] = useState('');
    const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase());
    const [selectedGuestId, setSelectedGuestId] = useState('');
    const [mode, setMode] = useState<'slot' | 'waitlist'>('slot');
    const [slotTime, setSlotTime] = useState(initialSlotTime || nextAvailableSlot?.slotTime || '08:00');
    const [stylistName, setStylistName] = useState(
        initialStylistName || nextAvailableSlot?.stylistName || HAIRCUT_STYLISTS[0],
    );
    const [initialStatus, setInitialStatus] = useState<HaircutStatusEnum>('assigned');
    const [notes, setNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const slots = useMemo(() => generateHaircutSlots(), []);

    useEffect(() => {
        if (!isOpen) return;
        setSearchQuery('');
        setSelectedGuestId('');
        const targetSlot = initialSlotTime ?? nextAvailableSlot?.slotTime ?? null;
        const targetStylist = initialStylistName ?? nextAvailableSlot?.stylistName ?? null;
        if (targetSlot && targetStylist) {
            setMode('slot');
            setSlotTime(targetSlot);
            setStylistName(targetStylist);
            setInitialStatus('assigned');
        } else {
            setMode('waitlist');
            setInitialStatus('waiting');
        }
        setNotes('');
        requestAnimationFrame(() => searchInputRef.current?.focus());
    }, [isOpen, initialSlotTime, initialStylistName, nextAvailableSlot]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || !isOpen) return;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        return () => {
            if (typeof dialog.close === 'function') {
                if (dialog.open) dialog.close();
            } else {
                dialog.removeAttribute('open');
            }
        };
    }, [isOpen]);

    const occupiedSet = useMemo(() => {
        const set = new Set<string>();
        for (const r of haircutRecords || []) {
            if (!isHaircutActiveStatus(r.status)) continue;
            const d = r.serviceDate || r.dateKey || (r.date ? pacificDateStringFrom(r.date) : '');
            const slot = normalizeHaircutSlotTime(r.slotTime);
            if (d === selectedDate && slot && r.stylistName) {
                set.add(`${slot}|${r.stylistName}`);
            }
        }
        return set;
    }, [haircutRecords, selectedDate]);

    const filteredGuests = useMemo(() => {
        const list = (guests || []).filter((g) => g?.id);
        const matches = deferredQuery
            ? list.filter((g) => {
                const haystack = [g.preferredName, g.name, g.firstName, g.lastName, g.guestId]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                return haystack.includes(deferredQuery);
            })
            : list;

        return matches
            .slice()
            .sort((a, b) => {
                const aName = (a.preferredName || a.name || `${a.firstName || ''} ${a.lastName || ''}`).toString();
                const bName = (b.preferredName || b.name || `${b.firstName || ''} ${b.lastName || ''}`).toString();
                return aName.localeCompare(bName);
            })
            .slice(0, 30);
    }, [guests, deferredQuery]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedGuestId) {
            toast.error('Please select a guest');
            return;
        }
        if (activeGuestIds.has(selectedGuestId)) {
            toast.error('This guest already has an active haircut for this date.');
            return;
        }

        setIsSaving(true);
        try {
            if (mode === 'waitlist') {
                await addHaircutRecord(selectedGuestId, {
                    serviceDate: selectedDate,
                    status: 'waiting',
                    notes: notes.trim() || undefined,
                });
                toast.success('Added guest to haircut waiting list');
            } else {
                await addHaircutRecord(selectedGuestId, {
                    serviceDate: selectedDate,
                    slotTime,
                    stylistName,
                    status: initialStatus,
                    notes: notes.trim() || undefined,
                });
                toast.success(`Haircut assigned: ${displayHaircutSlotTime(slotTime)} (${stylistName})`);
            }
            onClose();
        } catch (error: any) {
            toast.error(error?.message || 'Failed to add haircut');
        } finally {
            setIsSaving(false);
        }
    };

    const isOutsideDialog = (event: React.PointerEvent<HTMLDialogElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        return (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        );
    };

    const targetIsOccupied = mode === 'slot' && occupiedSet.has(`${slotTime}|${stylistName}`);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="haircut-quick-add-title"
            {...({ closedby: 'any' } as Record<string, string>)}
            onClose={onClose}
            onPointerDown={(e) => {
                pressedOutsideRef.current = isOutsideDialog(e);
            }}
            onPointerUp={(e) => {
                if (pressedOutsideRef.current && isOutsideDialog(e)) {
                    onClose();
                }
                pressedOutsideRef.current = false;
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[90vh] max-h-[90dvh] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-xs open:flex open:flex-col overflow-hidden dark:bg-slate-900 dark:text-slate-100"
        >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50/70 px-4 sm:px-6 py-4 dark:border-slate-800 dark:bg-emerald-950/40">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                        <UserPlus size={20} aria-hidden="true" />
                    </div>
                    <div>
                        <h1 id="haircut-quick-add-title" className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
                            {initialSlotTime && initialStylistName
                                ? `Assign ${displayHaircutSlotTime(initialSlotTime)} · ${initialStylistName}`
                                : 'Add Guest to Haircuts'}
                        </h1>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            Search a guest or move someone from the waiting list
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close add guest modal"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
                {initialSlotTime && initialStylistName && waitingQueue.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-2 dark:border-amber-800 dark:bg-amber-950/40">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                            <Clock size={13} aria-hidden="true" />
                            Seat from Waiting List ({waitingQueue.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {waitingQueue.map((item, idx) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    disabled={isSaving}
                                    onClick={async () => {
                                        setIsSaving(true);
                                        try {
                                            await onAssignFromQueue(item.id, initialSlotTime, initialStylistName);
                                            onClose();
                                        } finally {
                                            setIsSaving(false);
                                        }
                                    }}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-800 dark:text-amber-100"
                                >
                                    <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                                        #{idx + 1}
                                    </span>
                                    <span>{guestNameById.get(item.guestId) || 'Guest'}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="space-y-2">
                    <label htmlFor="haircut-guest-search" className="block text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                        Find Guest
                    </label>
                    <div className="relative">
                        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                            ref={searchInputRef}
                            id="haircut-guest-search"
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by name or guest ID…"
                            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-[16px] font-medium focus:border-emerald-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                        />
                    </div>

                    <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 dark:border-slate-700 dark:divide-slate-800">
                        {filteredGuests.length === 0 ? (
                            <p className="p-3 text-center text-xs font-medium text-slate-500">
                                No matching guests found.
                            </p>
                        ) : (
                            filteredGuests.map((guest) => {
                                const name =
                                    guest.preferredName ||
                                    guest.name ||
                                    `${guest.firstName || ''} ${guest.lastName || ''}`.trim() ||
                                    'Guest';
                                const alreadyActive = activeGuestIds.has(guest.id);
                                const bannedAll = getGuestBanDetails(guest).isAllProgramsBanned;
                                const isDisabled = alreadyActive || bannedAll;
                                const isSelected = selectedGuestId === guest.id;

                                return (
                                    <button
                                        key={guest.id}
                                        type="button"
                                        disabled={isDisabled}
                                        onClick={() => setSelectedGuestId(guest.id)}
                                        className={cn(
                                            'flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                                            isSelected
                                                ? 'bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100'
                                                : 'hover:bg-slate-50 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        <span className="truncate">
                                            {name}
                                            {guest.preferredName && guest.name && guest.preferredName !== guest.name && (
                                                <span className="ml-1.5 text-xs font-normal text-slate-500">
                                                    ({guest.name})
                                                </span>
                                            )}
                                        </span>
                                        {alreadyActive ? (
                                            <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                                Scheduled
                                            </span>
                                        ) : bannedAll ? (
                                            <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                                                Banned
                                            </span>
                                        ) : isSelected ? (
                                            <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                                Selected
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setMode('slot');
                                setInitialStatus('assigned');
                            }}
                            className={cn(
                                'flex-1 min-h-[42px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
                                mode === 'slot'
                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-100'
                                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                            )}
                        >
                            Assign to Chair Slot
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMode('waitlist');
                                setInitialStatus('waiting');
                            }}
                            className={cn(
                                'flex-1 min-h-[42px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
                                mode === 'waitlist'
                                    ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-100'
                                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                            )}
                        >
                            Waiting List (No Slot Yet)
                        </button>
                    </div>

                    {mode === 'slot' && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                                <label htmlFor="quick-add-stylist" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Stylist
                                </label>
                                <select
                                    id="quick-add-stylist"
                                    value={stylistName}
                                    onChange={(e) => setStylistName(e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px] font-medium dark:border-slate-700 dark:bg-slate-800"
                                >
                                    {HAIRCUT_STYLISTS.map((s) => (
                                        <option key={s} value={s}>
                                            {s}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="quick-add-slot" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Time Slot
                                </label>
                                <select
                                    id="quick-add-slot"
                                    value={slotTime}
                                    onChange={(e) => setSlotTime(e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px] font-medium dark:border-slate-700 dark:bg-slate-800"
                                >
                                    {slots.map((s) => (
                                        <option key={s} value={s}>
                                            {displayHaircutSlotTime(s)}
                                            {occupiedSet.has(`${s}|${stylistName}`) ? ' (taken)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="quick-add-status" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Initial State
                                </label>
                                <select
                                    id="quick-add-status"
                                    value={initialStatus}
                                    onChange={(e) => setInitialStatus(e.target.value as HaircutStatusEnum)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px] font-medium dark:border-slate-700 dark:bg-slate-800"
                                >
                                    <option value="assigned">Assigned</option>
                                    <option value="waiting">Waiting (Checked In)</option>
                                    <option value="done">Done</option>
                                </select>
                            </div>
                        </div>
                    )}

                    {targetIsOccupied && (
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Note: {displayHaircutSlotTime(slotTime)} with {stylistName} is currently occupied. Pick an open slot or add to the waiting list.
                        </p>
                    )}

                    <div>
                        <label htmlFor="quick-add-notes" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                            Notes (Optional)
                        </label>
                        <input
                            id="quick-add-notes"
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Trim, clipper #2, etc."
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px] dark:border-slate-700 dark:bg-slate-800"
                        />
                    </div>
                </div>

                </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving || !selectedGuestId || targetIsOccupied}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Scissors size={16} />}
                        {mode === 'waitlist' ? 'Add to Waitlist' : 'Assign Haircut'}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
