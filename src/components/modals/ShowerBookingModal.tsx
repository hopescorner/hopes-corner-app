'use client';

import { useState, useMemo } from 'react';
import { ShowerHead, Users, Clock, Loader2, Sparkles, Zap } from 'lucide-react';
import { useModalStore } from '@/stores/useModalStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { ServiceCardReminder } from '@/components/ui/ReminderIndicator';
import { generateShowerSlots, formatSlotLabel } from '@/lib/utils/serviceSlots';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import { useSession } from 'next-auth/react';
import { type UserRole } from '@/lib/auth/types';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { MAX_GUESTS_PER_SHOWER_SLOT, SHOWER_SLOT_OCCUPYING_STATUSES } from '@/lib/constants/constants';
import { getEffectiveCapacity as effectiveCapacityFor } from '@/lib/utils/blockedSlots';
import { hasSlotPassed, minutesUntilSlot } from '@/lib/utils/slotTiming';
import { useSlotClock } from '@/hooks/useServiceClock';
import { BookingDialog } from './BookingDialog';
import { SlotPicker, type SlotState } from './SlotPicker';
import toast from 'react-hot-toast';
import { useEffect } from 'react';

export function ShowerBookingModal() {
    const { showerPickerGuest, setShowerPickerGuest } = useModalStore();
    const { showerRecords, addShowerRecord, addShowerWaitlist, loadFromSupabase } = useServicesStore();
    const { addAction } = useActionHistoryStore();
    const { blockedSlots, fetchBlockedSlots, isSlotBlocked } = useBlockedSlotsStore();

    useEffect(() => {
        fetchBlockedSlots();
    }, [fetchBlockedSlots]);

    // Refresh shower data when modal opens to ensure slots reflect real-time state
    useEffect(() => {
        if (showerPickerGuest) {
            loadFromSupabase();
        }
    }, [showerPickerGuest, loadFromSupabase]);

    const [isPending, setIsPending] = useState(false);
    const [error, setError] = useState('');

    const { data: session } = useSession();
    const role = (session?.user?.role as UserRole) || 'checkin';
    const isCheckinRole = role === 'checkin';

    const today = todayPacificDateString();
    const now = useSlotClock();
    const allSlots = generateShowerSlots(new Date(`${today}T12:00:00`));

    const slotsWithDetails = useMemo(() => {
        if (!showerPickerGuest) return [];
        return allSlots.map((slotTime) => {
            const todaysRecords = (showerRecords || []).filter(
                (record) =>
                    record.time === slotTime &&
                    pacificDateStringFrom(record.date) === today &&
                    SHOWER_SLOT_OCCUPYING_STATUSES.has(record.status)
            );

            const count = todaysRecords.length;
            const hasRows = Array.isArray(blockedSlots);
            const effectiveCapacity = hasRows
                ? effectiveCapacityFor(blockedSlots as any, 'shower', slotTime, today)
                : isSlotBlocked('shower', slotTime, today)
                    ? 0
                    : MAX_GUESTS_PER_SHOWER_SLOT;
            const state: SlotState = hasSlotPassed(slotTime, today, now)
                ? 'passed'
                : effectiveCapacity === 0
                    ? 'blocked'
                    : count >= effectiveCapacity ? 'full' : 'open';

            return {
                value: slotTime,
                label: formatSlotLabel(slotTime),
                state,
                startsIn: minutesUntilSlot(slotTime, today, now),
                detail: `${count}/${effectiveCapacity} booked`,
                nearlyFull: count === effectiveCapacity - 1,
            };
        });
    }, [allSlots, showerRecords, today, now, showerPickerGuest, isSlotBlocked, blockedSlots]);

    const nextAvailableSlot = useMemo(() => {
        return slotsWithDetails.find((slot) => slot.state === 'open');
    }, [slotsWithDetails]);

    const noSlotsMessage = slotsWithDetails.every((slot) => slot.state === 'passed')
        ? 'No more shower times today'
        : 'All slots are full for today';

    if (!showerPickerGuest) return null;

    const handleBook = async (slotTime: string) => {
        if (isPending) return;
        setIsPending(true);
        setError('');
        try {
            const record = await addShowerRecord(showerPickerGuest.id, slotTime);
            if (record && record.id) {
                addAction('SHOWER_BOOKED', { recordId: record.id, guestId: showerPickerGuest.id });
                toast.success(`Shower booked for ${formatSlotLabel(slotTime)}`);
            }
            setShowerPickerGuest(null);
        } catch (error: any) {
            setError(error.message || 'Failed to book shower');
            // Refresh data so slot counts are accurate after a capacity rejection
            loadFromSupabase();
        } finally {
            setIsPending(false);
        }
    };

    const handleWaitlist = async () => {
        if (isPending) return;
        setIsPending(true);
        setError('');
        try {
            const record = await addShowerWaitlist(showerPickerGuest.id);
            if (record && record.id) {
                addAction('SHOWER_BOOKED', { recordId: record.id, guestId: showerPickerGuest.id }); // Using SHOWER_BOOKED for waitlist since it's same store delete
                toast.success('Added to shower waitlist');
            }
            setShowerPickerGuest(null);
        } catch (error: any) {
            setError(error.message || 'Failed to add to waitlist');
        } finally {
            setIsPending(false);
        }
    };

    return (
        <BookingDialog
            title="Book a Shower"
            guestName={showerPickerGuest.preferredName || showerPickerGuest.name}
            icon={ShowerHead}
            closeLabel="Close shower booking"
            error={error}
            busy={isPending}
            onClose={() => setShowerPickerGuest(null)}
        >
            {/* Guest Reminders */}
            <ServiceCardReminder guestId={showerPickerGuest.id} serviceType="shower" />
            
            {isCheckinRole ? (
                <div className="space-y-6">
                    <div className="p-8 rounded-2xl bg-emerald-50 border-2 border-emerald-100 flex flex-col items-center text-center space-y-4">
                        <div className="p-4 rounded-full bg-white shadow-sm text-emerald-600">
                            <Clock size={48} />
                        </div>
                        <div className="space-y-2">
                            <h3 className="text-xl font-extrabold text-slate-900">Book Next Slot</h3>
                            {nextAvailableSlot ? (
                                <>
                                    <p className="text-slate-600 text-sm font-medium">
                                        The next available shower is at
                                    </p>
                                    <p className="text-3xl font-extrabold text-emerald-700 tracking-tight">
                                        {nextAvailableSlot.label}
                                    </p>
                                </>
                            ) : (
                                <p className="text-lg text-amber-800 font-bold">{noSlotsMessage}</p>
                            )}
                        </div>

                        {nextAvailableSlot ? (
                            <button
                                onClick={() => handleBook(nextAvailableSlot.value)}
                                disabled={isPending}
                                className="w-full max-w-xs py-4 rounded-2xl bg-emerald-700 text-white font-extrabold text-lg hover:bg-emerald-800 shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {isPending ? <Loader2 className="animate-spin" /> : <ShowerHead size={20} />}
                                Confirm Booking
                            </button>
                        ) : (
                            <button
                                onClick={handleWaitlist}
                                disabled={isPending}
                                className="w-full max-w-xs py-4 rounded-2xl bg-amber-700 text-white font-extrabold text-lg hover:bg-amber-800 shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {isPending ? <Loader2 className="animate-spin" /> : <Users size={20} />}
                                Join Waitlist
                            </button>
                        )}
                    </div>

                    <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center gap-3">
                        <Sparkles className="text-emerald-500 shrink-0" size={24} />
                        <p className="text-sm text-emerald-700 font-medium leading-relaxed">
                            Check-in staff can only book the next available slot to ensure fair service distribution.
                        </p>
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    {/* Book Next Available */}
                    <button
                        onClick={() => nextAvailableSlot && handleBook(nextAvailableSlot.value)}
                        disabled={!nextAvailableSlot || isPending}
                        className={cn(
                            'w-full flex items-center gap-4 p-4 rounded-2xl border-2 transition-all active:scale-[0.98]',
                            nextAvailableSlot
                                ? 'bg-emerald-50 border-emerald-200 hover:border-emerald-400 hover:shadow-md'
                                : 'bg-slate-50 border-slate-100 opacity-60 cursor-not-allowed'
                        )}
                    >
                        <div className={cn(
                            'w-11 h-11 rounded-xl flex items-center justify-center shrink-0',
                            nextAvailableSlot ? 'bg-emerald-700 text-white shadow-sm' : 'bg-slate-200 text-slate-400'
                        )}>
                            <Zap size={22} />
                        </div>
                        <div className="text-left flex-1">
                            <h3 className="text-sm font-extrabold text-slate-900">Book Next Available Slot</h3>
                            {nextAvailableSlot ? (
                                <>
                                    <p className="text-xs text-slate-600 font-medium mt-0.5">Next open:</p>
                                    <p className="text-2xl font-extrabold text-emerald-700 tracking-tight leading-tight">{nextAvailableSlot.label}</p>
                                </>
                            ) : (
                                <p className="text-xs text-amber-800 font-bold mt-0.5">{noSlotsMessage}</p>
                            )}
                        </div>
                        {nextAvailableSlot && !isPending && (
                            <div className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider shadow-sm">
                                Book
                            </div>
                        )}
                        {isPending && <Loader2 size={18} className="animate-spin text-emerald-600" />}
                    </button>

                    <div className="flex items-center gap-3">
                        <div className="flex-1 h-px bg-slate-200" />
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">or pick a time</span>
                        <div className="flex-1 h-px bg-slate-200" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-2 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <h3 className="text-sm font-extrabold text-slate-600 uppercase tracking-widest">Select an available time</h3>
                                <span className="text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-100">
                                    {MAX_GUESTS_PER_SHOWER_SLOT} GUESTS PER SLOT
                                </span>
                            </div>

                            <SlotPicker slots={slotsWithDetails} disabled={isPending} onPick={handleBook} />
                        </div>

                        <div className="space-y-4">
                            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-4">
                                <div className="flex items-start gap-3">
                                    <div className="p-2 rounded-xl bg-amber-100 text-amber-600">
                                        <Clock size={20} />
                                    </div>
                                    <div>
                                        <h4 className="text-sm font-bold text-slate-900">Waitlist info</h4>
                                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                            If no slots work, we can put them on the waitlist.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    onClick={handleWaitlist}
                                    disabled={isPending}
                                    className="w-full py-3 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-sm shadow-sm hover:bg-slate-100 transition-all flex items-center justify-center gap-2"
                                >
                                    <Users size={16} />
                                    Add to Waitlist
                                </button>
                            </div>


                        </div>
                    </div>
                </div>
            )}
        </BookingDialog>
    );
}
