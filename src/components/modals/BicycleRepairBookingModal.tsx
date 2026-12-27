'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { X, Bike, Star, AlertCircle, CheckCircle, Loader2, ClipboardList, Info } from 'lucide-react';
import { useModalStore } from '@/stores/useModalStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { ServiceCardReminder } from '@/components/ui/ReminderIndicator';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';

const REPAIR_TYPES = [
    "New Bicycle",
    "Flat Tire",
    "Brake Adjustment",
    "Gear Adjustment",
    "Chain Replacement",
    "Wheel Truing",
    "Basic Tune Up",
    "Drivetrain Cleaning",
    "Cable Replacement",
    "Headset Adjustment",
    "Seat Adjustment",
    "Kickstand",
    "Basket/Rack",
    "Bike Lights",
    "Lock",
    "New Tube",
    "New Tire",
    "Other",
];

export function BicycleRepairBookingModal() {
    const { bicyclePickerGuest, setBicyclePickerGuest } = useModalStore();
    const { addBicycleRecord } = useServicesStore();
    const { guests } = useGuestsStore();
    const { addAction } = useActionHistoryStore();

    const [selectedRepairTypes, setSelectedRepairTypes] = useState<string[]>([]);
    const [notes, setNotes] = useState('');
    const [isPending, setIsPending] = useState(false);

    if (!bicyclePickerGuest) return null;

    // Look up the fresh guest from the store so edits (e.g. adding a bicycle
    // description) are reflected without reopening the modal.
    const guest = (guests || []).find((g) => g.id === bicyclePickerGuest.id) || bicyclePickerGuest;

    const bikeDescription = guest.bicycleDescription?.trim();

    const toggleRepairType = (type: string) => {
        setSelectedRepairTypes((prev) =>
            prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
        );
    };

    const handleBook = async () => {
        if (isPending) return;

        if (!bikeDescription) {
            toast.error("Please add a bicycle description to this guest's profile first.");
            return;
        }

        if (selectedRepairTypes.length === 0) {
            toast.error("Please select at least one repair type.");
            return;
        }

        if (selectedRepairTypes.includes("Other") && !notes.trim()) {
            toast.error("Please add notes for 'Other' repair type.");
            return;
        }

        setIsPending(true);
        try {
            const record = await addBicycleRecord(guest.id, {
                repairTypes: selectedRepairTypes,
                notes,
            });
            if (record && record.id) {
                addAction('BICYCLE_LOGGED', { recordId: record.id, guestId: guest.id });
                toast.success(`Bicycle repair logged for ${guest.preferredName || guest.firstName}`);
            }
            setBicyclePickerGuest(null);
        } catch (error: any) {
            toast.error(error.message || 'Failed to log repair');
        } finally {
            setIsPending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col"
            >
                {/* Header */}
                <div className="shrink-0 p-4 sm:p-6 border-b border-slate-100 bg-amber-50/50 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                        <div className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-lg shadow-amber-200">
                            <Bike size={24} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Bicycle Repair</h2>
                            <p className="text-sm text-slate-500 font-medium break-words">
                                Logging for <span className="text-amber-600 font-bold">{guest.preferredName || guest.name}</span>
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setBicyclePickerGuest(null)}
                        aria-label="Close bicycle repair dialog"
                        className="min-h-11 min-w-11 shrink-0 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Content */}
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:space-y-6 sm:p-6">
                    {/* Guest Reminders */}
                    <ServiceCardReminder guestId={guest.id} serviceType="bicycle" />
                    
                    {/* Bike Info Banner */}
                    {bikeDescription ? (
                        <div className="flex items-start gap-3 p-4 rounded-xl bg-sky-50 border border-sky-100">
                            <div className="p-1.5 rounded-lg bg-sky-100 text-sky-600 shrink-0">
                                <Info size={18} />
                            </div>
                            <div>
                                <h4 className="text-xs font-extrabold text-sky-800 uppercase tracking-wider">Bicycle on file</h4>
                                <p className="text-sm text-sky-700 font-medium mt-0.5">{bikeDescription}</p>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-100">
                            <div className="p-1.5 rounded-lg bg-red-100 text-red-600 shrink-0">
                                <AlertCircle size={18} />
                            </div>
                            <div>
                                <h4 className="text-xs font-extrabold text-red-800 uppercase tracking-wider">Missing Description</h4>
                                <p className="text-sm text-red-700 font-medium mt-0.5">
                                    Guest needs a specific bike description (make, color, etc.) before we can log repairs.
                                </p>
                            </div>
                        </div>
                    )}

                    <div className="space-y-4">
                        <h3 className="text-sm font-extrabold text-slate-600 uppercase tracking-widest flex items-center gap-2">
                            <ClipboardList size={14} /> Select Repair Items
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {REPAIR_TYPES.map((type) => {
                                const isSelected = selectedRepairTypes.includes(type);
                                const isNew = type === "New Bicycle";

                                return (
                                    <button
                                        key={type}
                                        onClick={() => toggleRepairType(type)}
                                        className={cn(
                                            'flex min-h-12 items-center gap-3 p-3 rounded-xl border-2 transition-all text-left',
                                            isSelected
                                                ? isNew
                                                    ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-sm'
                                                    : 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-sm'
                                                : isNew
                                                    ? 'bg-amber-50/30 border-amber-100 hover:border-amber-200'
                                                    : 'bg-white border-slate-100 hover:border-slate-300'
                                        )}
                                    >
                                        <div className={cn(
                                            'w-5 h-5 rounded border-2 flex items-center justify-center transition-all',
                                            isSelected
                                                ? isNew ? 'bg-amber-500 border-amber-500' : 'bg-emerald-600 border-emerald-600'
                                                : 'bg-white border-slate-200'
                                        )}>
                                            {isSelected && <CheckCircle size={14} className="text-white" />}
                                        </div>
                                        <span className={cn(
                                            'text-sm font-bold',
                                            isSelected ? 'font-extrabold' : 'text-slate-600'
                                        )}>
                                            {type}
                                        </span>
                                        {isNew && <Star size={14} className="ml-auto text-amber-500 fill-amber-500" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-3">
                        <h3 className="text-sm font-extrabold text-slate-600 uppercase tracking-widest">Additional Notes</h3>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder={selectedRepairTypes.includes("Other") ? "Notes are required for 'Other' repairs..." : "Any extra details for the mechanic..."}
                            rows={3}
                            className={cn(
                                "w-full p-4 rounded-xl border-2 bg-slate-50 focus:bg-white transition-all font-medium outline-none",
                                selectedRepairTypes.includes("Other") && !notes.trim() ? "border-amber-200" : "border-slate-100 focus:border-amber-400"
                            )}
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className="shrink-0 p-4 sm:p-6 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
                    <button
                        onClick={() => setBicyclePickerGuest(null)}
                        className="whitespace-nowrap px-4 sm:px-6 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 transition-all"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleBook}
                        disabled={isPending || !bikeDescription || selectedRepairTypes.length === 0 || (selectedRepairTypes.includes("Other") && !notes.trim())}
                        className="whitespace-nowrap px-5 sm:px-8 py-2.5 rounded-xl bg-amber-600 text-white text-sm font-extrabold shadow-lg shadow-amber-200 hover:bg-amber-700 hover:shadow-amber-300 transition-all flex items-center gap-2 disabled:opacity-50 disabled:grayscale disabled:shadow-none"
                    >
                        {isPending ? <Loader2 size={18} className="animate-spin" /> : <Bike size={18} />}
                        Log Repair
                    </button>
                </div>
            </motion.div>
        </div>
    );
}
