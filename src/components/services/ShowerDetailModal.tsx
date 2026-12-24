'use client';

import React, { useEffect, useState } from 'react';
import { X, Package, AlertCircle, CheckCircle, Loader2, Clock, Undo2, Check } from 'lucide-react';
import { SHOWER_AMENITY_ITEMS as AMENITY_ITEMS, SHOWER_AMENITY_BY_KEY } from './showerAmenityItems';
import { motion, AnimatePresence } from 'framer-motion';
import { WaiverBadge } from '@/components/ui/WaiverBadge';
import { ServiceCardReminder } from '@/components/ui/ReminderIndicator';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import { WalmartGiftCardModal } from './WalmartGiftCardModal';
import { getWalmartShowerGiftCardSeason, isWalmartShowerGiftCardSeason } from '@/lib/showers/walmartGiftCards';
import { useShowerGiftCardsStore } from '@/stores/useShowerGiftCardsStore';
import { useItemsStore } from '@/stores/useItemsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { formatTimeElapsed } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';

interface ShowerDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    record: any;
    guest: any;
    readOnly?: boolean;
}

export function ShowerDetailModal({ isOpen, onClose, record, guest, readOnly = false }: ShowerDetailModalProps) {
    const { fetchItemsForGuest, checkAvailability, giveItem, undoItem, distributedItems, isLoading } = useItemsStore();
    const { updateShowerStatus } = useServicesStore();
    const [localLoading, setLocalLoading] = useState<string | null>(null);
    const [undoLoading, setUndoLoading] = useState<string | null>(null);
    const [markingDone, setMarkingDone] = useState(false);
    const [isWaiverModalOpen, setIsWaiverModalOpen] = useState(false);
    const [isGiftCardModalOpen, setIsGiftCardModalOpen] = useState(false);
    const [isUndoingGiftCard, setIsUndoingGiftCard] = useState(false);
    const giftCardsByGuestId = useShowerGiftCardsStore((s) => s.byGuestId);
    const loadGiftCardsForSeason = useShowerGiftCardsStore((s) => s.loadForSeason);
    const undoGiftCard = useShowerGiftCardsStore((s) => s.undoCard);
    const showerDateKey = typeof record?.dateKey === 'string' && record.dateKey
        ? record.dateKey
        : typeof record?.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(record.date)
            ? record.date.slice(0, 10)
            : undefined;
    const showWalmartGC = isWalmartShowerGiftCardSeason(showerDateKey);
    const walmartSeason = getWalmartShowerGiftCardSeason(showerDateKey);
    const guestGiftCard = guest?.id ? giftCardsByGuestId[guest.id] : undefined;

    useEffect(() => {
        if (isOpen && guest?.id) {
            fetchItemsForGuest(guest.id);
        }
    }, [isOpen, guest?.id, fetchItemsForGuest]);

    useEffect(() => {
        if (isOpen && showWalmartGC && walmartSeason) {
            void loadGiftCardsForSeason(walmartSeason);
        }
    }, [isOpen, showWalmartGC, walmartSeason, loadGiftCardsForSeason]);

    // Hide this modal when waiver modal is open to prevent stacking
    if (!isOpen || !record || !guest || isWaiverModalOpen) return null;

    const handleGiveItem = async (itemKey: string, itemName: string) => {
        if (!guest.id) return;
        setLocalLoading(itemKey);
        try {
            const result = await giveItem(guest.id, itemKey);
            if (result) {
                toast.success(`Gave ${itemName} to ${guest.firstName}`);
            } else {
                toast.error('Failed to log item distribution');
            }
        } catch (error) {
            toast.error('Error giving item');
        } finally {
            setLocalLoading(null);
        }
    };

    const handleUndoItem = async (itemId: string, itemName: string) => {
        setUndoLoading(itemId);
        try {
            const success = await undoItem(itemId);
            if (success) {
                toast.success(`Undid ${itemName} for ${guest.firstName || guest.preferredName || 'Guest'}`);
            } else {
                toast.error('Failed to undo item');
            }
        } catch (error) {
            toast.error('Error undoing item');
        } finally {
            setUndoLoading(null);
        }
    };

    // Filter to only show items for the current guest
    const guestItems = distributedItems.filter((item) => item.guestId === guest.id);

    // Handle marking shower as done
    const handleMarkAsDone = async () => {
        if (!record?.id || readOnly || markingDone) return;
        setMarkingDone(true);
        try {
            const success = await updateShowerStatus(record.id, 'done');
            if (success) {
                toast.success(`Shower marked as done for ${guest.preferredName || guest.firstName || 'Guest'}`);
                onClose();
            } else {
                toast.error('Failed to update shower status');
            }
        } catch (error) {
            toast.error('Error updating shower status');
        } finally {
            setMarkingDone(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col"
            >
                <div className="p-4 sm:p-6 border-b border-emerald-100 bg-emerald-50/50 flex items-center justify-between">
                    <div>
                        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                            {guest.preferredName || guest.name || 'Guest'}
                        </h2>
                        <p className="text-sm text-slate-500 font-medium">Shower Details & Amenities</p>
                    </div>
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={onClose}
                        className="min-h-11 min-w-11 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
                    {/* Reminders Section - Shows at top if guest has active reminders */}
                    <ServiceCardReminder guestId={guest.id} serviceType="shower" />

                    {/* Status & Waiver Section */}
                    <div className="bg-slate-50 rounded-xl p-4 space-y-3 border border-slate-100">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">Shower Status</span>
                            <span className={cn(
                                "px-2.5 py-1 rounded-full text-xs font-extrabold uppercase tracking-widest",
                                record.status === 'done' ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"
                            )}>
                                {record.status}
                            </span>
                        </div>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">Time Slot</span>
                            <span className="font-bold text-slate-900">{record.time || 'N/A'}</span>
                        </div>
                        
                        {/* Mark as Done Button - only show if not already done */}
                        {record.status !== 'done' && !readOnly ? (
                            <button
                                type="button"
                                onClick={handleMarkAsDone}
                                disabled={markingDone}
                                className={cn(
                                    "min-h-11 w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl",
                                    "bg-emerald-100 hover:bg-emerald-200 text-emerald-700 font-bold text-sm",
                                    "transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                                )}
                            >
                                {markingDone ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    <Check size={16} />
                                )}
                                Mark as Done
                            </button>
                        ) : (
                            <div className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-50 border border-emerald-200">
                                <CheckCircle size={16} className="text-emerald-600" />
                                <span className="text-emerald-700 font-bold text-sm">{record.status === 'done' ? 'Shower Completed' : 'Historical view — status updates disabled'}</span>
                            </div>
                        )}
                        
                        <div className="pt-3 border-t border-slate-200">
                            <WaiverBadge 
                                guestId={guest.id} 
                                serviceType="shower" 
                                onModalOpen={() => setIsWaiverModalOpen(true)}
                                onModalClose={() => setIsWaiverModalOpen(false)}
                            />
                        </div>
                    </div>

                    {/* Amenities Section */}
                    {showWalmartGC && (
                        <div className="rounded-xl border border-[#0053E2]/25 bg-[#0053E2]/5 p-4 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <HolidayCardBrandLogo brand="walmart" className="size-7 shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-sm font-extrabold text-[#003D99]">Walmart $25 Gift Card</p>
                                        <p className="text-xs font-medium text-slate-700">
                                            {guestGiftCard
                                                ? `Given by ${guestGiftCard.handedOutBy} · ••••${guestGiftCard.last4}`
                                                : 'Pending — 1 per guest (Dec–Jan)'}
                                        </p>
                                    </div>
                                </div>
                                {guestGiftCard ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 whitespace-nowrap">
                                        <CheckCircle size={13} aria-hidden="true" />
                                        Issued
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center rounded-full bg-[#FFC220]/30 px-2.5 py-1 text-xs font-bold text-[#003D99] whitespace-nowrap">
                                        Pending
                                    </span>
                                )}
                            </div>
                            {!guestGiftCard && !readOnly && (
                                <button
                                    type="button"
                                    onClick={() => setIsGiftCardModalOpen(true)}
                                    className="w-full min-h-11 rounded-xl bg-[#0053E2] px-4 text-sm font-bold text-white hover:bg-[#0041B3] transition-colors flex items-center justify-center gap-2"
                                >
                                    <HolidayCardBrandLogo brand="walmart" className="size-4" />
                                    <span>Scan &amp; Issue $25 Gift Card</span>
                                </button>
                            )}
                            {guestGiftCard && !readOnly && (
                                <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                                    <span>Issued {new Date(guestGiftCard.issuedAt).toLocaleDateString()}</span>
                                    <button
                                        type="button"
                                        disabled={isUndoingGiftCard}
                                        onClick={async () => {
                                            if (!window.confirm('Remove this Walmart $25 gift card record so it can be re-issued?')) return;
                                            setIsUndoingGiftCard(true);
                                            try {
                                                const res = await undoGiftCard(guest.id, guestGiftCard.season);
                                                if (res.ok) toast.success('Walmart gift card record removed');
                                                else toast.error(res.error);
                                            } finally {
                                                setIsUndoingGiftCard(false);
                                            }
                                        }}
                                        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                    >
                                        {isUndoingGiftCard ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
                                        <span>Undo</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    <div>
                        <h3 className="text-lg font-extrabold text-slate-900 mb-1 flex items-center gap-2">
                            <Package className="text-emerald-700" size={20} aria-hidden="true" />
                            Amenities & Supplies
                        </h3>
                        <p className="text-xs text-slate-600 mb-3">
                            Tap an available supply to log it. Crossed-out items are on cooldown.
                        </p>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                            {AMENITY_ITEMS.map((item) => {
                                const availability = checkAvailability(guest.id, item.key);
                                const isAvailable = availability.available;
                                const isProcessing = localLoading === item.key;

                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        onClick={() => handleGiveItem(item.key, item.label)}
                                        disabled={!isAvailable || isProcessing || isLoading}
                                        className={cn(
                                            "min-h-[124px] p-3 flex flex-col items-center justify-center rounded-xl border-2 transition-all relative overflow-hidden focus-visible:outline-2 focus-visible:outline-emerald-600",
                                            isAvailable
                                                ? "group bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/70 hover:shadow-sm cursor-pointer active:scale-[0.98]"
                                                : "bg-slate-50 border-slate-200 cursor-not-allowed"
                                        )}
                                    >
                                        <span className="relative w-14 h-14 sm:w-16 sm:h-16 mb-1.5 flex items-center justify-center">
                                            {isProcessing ? (
                                                <Loader2 className="animate-spin text-emerald-700" size={28} aria-hidden="true" />
                                            ) : (
                                                <>
                                                    <img
                                                        src={item.imageSrc}
                                                        alt=""
                                                        width={64}
                                                        height={64}
                                                        decoding="async"
                                                        aria-hidden="true"
                                                        data-testid={`supply-image-${item.key}`}
                                                        className={cn(
                                                            "w-14 h-14 sm:w-16 sm:h-16 object-contain mix-blend-multiply pointer-events-none select-none transition-transform",
                                                            isAvailable ? "group-hover:scale-105" : "grayscale opacity-50"
                                                        )}
                                                    />
                                                    {!isAvailable && (
                                                        <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                                            <span className="block w-[90%] h-[3px] bg-red-600/85 -rotate-[30deg] rounded-full shadow-[0_0_0_1.5px_white]" />
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </span>

                                        <span className={cn("font-bold text-sm leading-tight text-center", isAvailable ? "text-slate-900" : "text-slate-600")}>
                                            {item.label}
                                        </span>

                                        {!isAvailable && availability.daysRemaining !== undefined && (
                                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-bold text-amber-800">
                                                <Clock size={11} aria-hidden="true" /> {availability.daysRemaining}d left
                                            </span>
                                        )}
                                        {!isAvailable && availability.daysRemaining === undefined && (
                                            <span className="mt-1.5 inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                                Limit reached
                                            </span>
                                        )}
                                        {isAvailable && (
                                            <span className="mt-1 text-xs font-medium text-slate-600">
                                                {item.limit}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {guestItems.length > 0 && (
                        <div>
                            <h4 className="text-xs font-bold text-slate-600 uppercase tracking-widest mb-3">Recent Items Given</h4>
                            <div className="bg-white border border-slate-100 rounded-xl overflow-hidden divide-y divide-slate-50">
                                {guestItems.slice(0, 5).map((item) => {
                                    const isUndoing = undoLoading === item.id;
                                    const amenity = SHOWER_AMENITY_BY_KEY.get(item.itemKey);

                                    return (
                                        <div key={item.id} className="px-4 py-2.5 flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                {amenity ? (
                                                    <img
                                                        src={amenity.imageSrc}
                                                        alt=""
                                                        width={24}
                                                        height={24}
                                                        decoding="async"
                                                        aria-hidden="true"
                                                        className="w-6 h-6 object-contain mix-blend-multiply shrink-0"
                                                    />
                                                ) : (
                                                    <CheckCircle size={14} className="text-emerald-500" aria-hidden="true" />
                                                )}
                                                <span className="capitalize font-bold text-slate-700 text-sm">
                                                    {item.itemKey.replace('_', ' ')}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-slate-600 font-medium">
                                                    {new Date(item.distributedAt).toLocaleDateString()}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleUndoItem(item.id, item.itemKey.replace('_', ' '))}
                                                    disabled={isUndoing || isLoading}
                                                    className={cn(
                                                        "min-h-11 min-w-11 p-2 rounded-lg transition-all",
                                                        "text-amber-600 hover:bg-amber-50 hover:text-amber-700",
                                                        "disabled:opacity-50 disabled:cursor-not-allowed"
                                                    )}
                                                    title="Undo - remove this item"
                                                >
                                                    {isUndoing ? (
                                                        <Loader2 size={14} className="animate-spin" />
                                                    ) : (
                                                        <Undo2 size={14} />
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </motion.div>
            <WalmartGiftCardModal
                isOpen={isGiftCardModalOpen}
                onClose={() => setIsGiftCardModalOpen(false)}
                guestId={guest.id}
                guestName={guest.preferredName || guest.name || 'Guest'}
                showerReservationId={record.id}
            />
        </div>
    );
}
