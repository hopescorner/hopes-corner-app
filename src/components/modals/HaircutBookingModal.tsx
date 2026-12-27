'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Scissors, X, Zap, Clock, Loader2, Calendar } from 'lucide-react';
import toast from 'react-hot-toast';
import { useModalStore } from '@/stores/useModalStore';
import { useServicesStore, type HaircutRecord } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { useCheckInStore } from '@/stores/useCheckInStore';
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
import { ServiceCardReminder } from '@/components/ui/ReminderIndicator';

export function HaircutBookingModal() {
    const { haircutPickerGuest, haircutPickerDate, setHaircutPickerGuest } = useModalStore();
    const { haircutRecords, addHaircutRecord, loadFromSupabase } = useServicesStore();
    const { guests } = useGuestsStore();
    const { addAction } = useActionHistoryStore();

    const today = todayPacificDateString();
    const [serviceDate, setServiceDate] = useState(haircutPickerDate || today);
    const [isPending, setIsPending] = useState(false);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const pressedOutsideRef = useRef(false);

    useEffect(() => {
        if (haircutPickerGuest) {
            setServiceDate(haircutPickerDate || today);
            void loadFromSupabase();
        }
    }, [haircutPickerGuest, haircutPickerDate, today, loadFromSupabase]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || !haircutPickerGuest) return;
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
    }, [haircutPickerGuest]);

    const slots = useMemo(() => generateHaircutSlots(), []);

    const guestNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const g of guests || []) {
            if (!g?.id) continue;
            const label = g.preferredName || g.firstName || g.name || 'Guest';
            map.set(g.id, label);
        }
        return map;
    }, [guests]);

    const { scheduleMap, waitingCount, guestActiveRecord } = useMemo(() => {
        const map = new Map<string, HaircutRecord>();
        let waiting = 0;
        let existingForGuest: HaircutRecord | null = null;

        for (const record of haircutRecords || []) {
            if (!isHaircutActiveStatus(record.status)) continue;
            const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);
            if (recordDate !== serviceDate) continue;

            if (haircutPickerGuest?.id && record.guestId === haircutPickerGuest.id) {
                existingForGuest = record;
            }
            const normalizedSlot = normalizeHaircutSlotTime(record.slotTime);
            if (normalizedSlot && record.stylistName) {
                map.set(`${normalizedSlot}|${record.stylistName}`, record);
            } else if (record.status === 'waiting') {
                waiting += 1;
            }
        }

        return { scheduleMap: map, waitingCount: waiting, guestActiveRecord: existingForGuest };
    }, [haircutRecords, serviceDate, haircutPickerGuest?.id]);

    const nextAvailable = useMemo(
        () => findNextAvailableHaircutSlot(haircutRecords, serviceDate),
        [haircutRecords, serviceDate],
    );

    if (!haircutPickerGuest) return null;

    const guestDisplayName = haircutPickerGuest.preferredName || haircutPickerGuest.name || 'Guest';

    const closeModal = () => setHaircutPickerGuest(null);

    const syncCheckInRecord = (record: Partial<HaircutRecord>, slotTime?: string, stylistName?: string) => {
        const checkIn = useCheckInStore.getState();
        if (!checkIn.isReady || serviceDate !== checkIn.serviceDate || !record.id) return;
        checkIn.applyRealtimeServiceRecord({
            id: record.id,
            guestId: haircutPickerGuest.id,
            service: 'haircut',
            record: {
                id: record.id,
                time: slotTime ?? null,
                status: record.status || (slotTime ? 'assigned' : 'waiting'),
                stylistName: stylistName ?? null,
            },
            version: new Date().toISOString(),
        });
    };

    const handleBookSlot = async (slotTime: string, stylistName: string) => {
        if (isPending || guestActiveRecord) return;
        setIsPending(true);
        try {
            const record = await addHaircutRecord(haircutPickerGuest.id, {
                serviceDate,
                slotTime,
                stylistName,
                status: 'assigned',
            });
            if (record?.id) {
                if (serviceDate === today) {
                    addAction('HAIRCUT_LOGGED', { recordId: record.id, guestId: haircutPickerGuest.id });
                }
                syncCheckInRecord(record, slotTime, stylistName);
            }
            toast.success(`Haircut assigned: ${displayHaircutSlotTime(slotTime)} (${stylistName}) for ${guestDisplayName}`);
            closeModal();
        } catch (error: any) {
            toast.error(error?.message || 'Failed to assign haircut slot');
            void loadFromSupabase();
        } finally {
            setIsPending(false);
        }
    };

    const handleJoinWaitlist = async () => {
        if (isPending || guestActiveRecord) return;
        setIsPending(true);
        try {
            const record = await addHaircutRecord(haircutPickerGuest.id, {
                serviceDate,
                status: 'waiting',
            });
            if (record?.id) {
                if (serviceDate === today) {
                    addAction('HAIRCUT_LOGGED', { recordId: record.id, guestId: haircutPickerGuest.id });
                }
                syncCheckInRecord(record);
            }
            toast.success(`Added ${guestDisplayName} to haircut waitlist`);
            closeModal();
        } catch (error: any) {
            toast.error(error?.message || 'Failed to add to haircut waitlist');
            void loadFromSupabase();
        } finally {
            setIsPending(false);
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

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="haircut-booking-title"
            {...({ closedby: 'any' } as Record<string, string>)}
            onClose={closeModal}
            onPointerDown={(e) => {
                pressedOutsideRef.current = isOutsideDialog(e);
            }}
            onPointerUp={(e) => {
                if (pressedOutsideRef.current && isOutsideDialog(e)) {
                    closeModal();
                }
                pressedOutsideRef.current = false;
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-4xl max-h-[90vh] max-h-[90dvh] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-xs open:flex open:flex-col overflow-hidden dark:bg-slate-900 dark:text-slate-100"
        >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50/70 px-4 sm:px-6 py-3.5 sm:py-4 dark:border-slate-800 dark:bg-emerald-950/40">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-200 dark:shadow-none">
                        <Scissors size={24} aria-hidden="true" />
                    </div>
                    <div>
                        <h1 id="haircut-booking-title" className="text-xl font-extrabold text-slate-900 dark:text-slate-50">
                            Book a Haircut
                        </h1>
                        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                            Scheduling for <span className="font-bold text-emerald-700 dark:text-emerald-300">{guestDisplayName}</span>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <Calendar size={14} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span className="sr-only">Service date</span>
                        <input
                            type="date"
                            aria-label="Service date"
                            value={serviceDate}
                            max={today}
                            onChange={(e) => setServiceDate(e.target.value || today)}
                            className="bg-transparent text-[16px] font-bold focus:outline-none"
                        />
                    </label>
                    <button
                        type="button"
                        onClick={closeModal}
                        aria-label="Close haircut booking"
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                        <X size={22} aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                <ServiceCardReminder guestId={haircutPickerGuest.id} serviceType="all" />

                {guestActiveRecord ? (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                        <p className="font-bold">Already scheduled for {serviceDate}</p>
                        <p className="mt-1">
                            {guestActiveRecord.slotTime && guestActiveRecord.stylistName
                                ? `${displayHaircutSlotTime(guestActiveRecord.slotTime)} with ${guestActiveRecord.stylistName} (${guestActiveRecord.status})`
                                : `On haircut waiting list (${guestActiveRecord.status})`}
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                    nextAvailable
                                        ? void handleBookSlot(nextAvailable.slotTime, nextAvailable.stylistName)
                                        : void handleJoinWaitlist()
                                }
                                className={cn(
                                    'sm:col-span-2 flex items-center gap-4 rounded-2xl border-2 p-4 text-left transition-all active:scale-[0.99] disabled:opacity-50',
                                    nextAvailable
                                        ? 'border-emerald-300 bg-emerald-50 hover:border-emerald-500 hover:bg-emerald-100/70 dark:border-emerald-700 dark:bg-emerald-950/50 dark:hover:border-emerald-500'
                                        : 'border-amber-300 bg-amber-50 hover:border-amber-500 dark:border-amber-700 dark:bg-amber-950/50',
                                )}
                            >
                                <div
                                    className={cn(
                                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white',
                                        nextAvailable ? 'bg-emerald-600' : 'bg-amber-600',
                                    )}
                                >
                                    {isPending ? <Loader2 size={20} className="animate-spin" /> : <Zap size={20} />}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                        {nextAvailable ? 'Book Next Available Slot' : 'All Chairs Full'}
                                    </p>
                                    <p className="text-lg font-extrabold text-slate-900 dark:text-slate-50 truncate">
                                        {nextAvailable ? nextAvailable.label : 'Add to Haircut Waitlist'}
                                    </p>
                                </div>
                                <span
                                    className={cn(
                                        'shrink-0 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-white',
                                        nextAvailable ? 'bg-emerald-600' : 'bg-amber-600',
                                    )}
                                >
                                    {nextAvailable ? 'Assign' : 'Waitlist'}
                                </span>
                            </button>

                            <button
                                type="button"
                                disabled={isPending}
                                onClick={() => void handleJoinWaitlist()}
                                className="flex items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm font-bold text-slate-800 transition-all hover:border-amber-300 hover:bg-amber-50 active:scale-[0.99] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-amber-600"
                            >
                                <Clock size={18} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                <div className="text-left">
                                    <div className="font-bold">Waiting List</div>
                                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                        {waitingCount} waiting · no slot yet
                                    </div>
                                </div>
                            </button>
                        </div>

                        <div className="flex items-center gap-3">
                            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                            <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                                or tap any open chair below
                            </span>
                            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                            <table className="min-w-full border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-slate-800/80">
                                        <th className="border-b border-r border-slate-200 px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:border-slate-700 dark:text-slate-300">
                                            Time
                                        </th>
                                        {HAIRCUT_STYLISTS.map((stylist) => (
                                            <th
                                                key={stylist}
                                                className="border-b border-r border-slate-200 px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wide text-slate-600 last:border-r-0 dark:border-slate-700 dark:text-slate-300"
                                            >
                                                {stylist}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {slots.map((slot) => (
                                        <tr key={slot}>
                                            <td className="border-b border-r border-slate-100 px-3 py-2 text-xs sm:text-sm font-bold text-slate-700 whitespace-nowrap dark:border-slate-800 dark:text-slate-200">
                                                {displayHaircutSlotTime(slot)}
                                            </td>
                                            {HAIRCUT_STYLISTS.map((stylist) => {
                                                const occupant = scheduleMap.get(`${slot}|${stylist}`);
                                                const occupantName = occupant
                                                    ? guestNameById.get(occupant.guestId) || 'Guest'
                                                    : '';
                                                const isNext =
                                                    nextAvailable?.slotTime === slot &&
                                                    nextAvailable?.stylistName === stylist;

                                                return (
                                                    <td
                                                        key={`${slot}-${stylist}`}
                                                        className="border-b border-r border-slate-100 p-1.5 last:border-r-0 dark:border-slate-800"
                                                    >
                                                        {occupant ? (
                                                            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                                                <span className="truncate">{occupantName}</span>
                                                                <span
                                                                    className={cn(
                                                                        'h-2 w-2 shrink-0 rounded-full',
                                                                        occupant.status === 'done'
                                                                            ? 'bg-emerald-500'
                                                                            : occupant.status === 'waiting'
                                                                              ? 'bg-amber-500'
                                                                              : 'bg-emerald-500',
                                                                    )}
                                                                    title={`Status: ${occupant.status}`}
                                                                />
                                                            </div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={isPending}
                                                                onClick={() => void handleBookSlot(slot, stylist)}
                                                                className={cn(
                                                                    'w-full min-h-11 rounded-lg border px-2.5 py-1.5 text-left text-xs font-bold transition-all active:scale-95 disabled:opacity-50',
                                                                    isNext
                                                                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-200'
                                                                        : 'border-dashed border-slate-200 text-slate-500 hover:border-emerald-400 hover:bg-emerald-50/70 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-600 dark:hover:text-emerald-200',
                                                                )}
                                                            >
                                                                {isNext ? 'Open (Next)' : 'Open'}
                                                            </button>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-6 sm:py-3.5 dark:border-slate-800 dark:bg-slate-900">
                <button
                    type="button"
                    onClick={closeModal}
                    className="min-h-[44px] rounded-xl px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                    Close
                </button>
            </div>
        </dialog>
    );
}
