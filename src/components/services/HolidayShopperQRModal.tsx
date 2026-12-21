'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { X, Copy, ExternalLink, ShoppingBag, Check } from 'lucide-react';
import { calculateRecommendedCards } from '@/lib/holiday/ageGroups';
import { holidayAllocationDate } from '@/lib/holiday/distribution';
import { HOLIDAY_WAITLIST_TIME_SLOT } from '@/lib/holiday/constants';
import { HolidayRegistration } from '@/types/holiday';
import { generateShopperQRCodeDataUrl } from '@/lib/holiday/shopperQRCode';
import toast from 'react-hot-toast';

interface HolidayShopperQRModalProps {
    isOpen: boolean;
    onClose: () => void;
    registration: HolidayRegistration | null;
}

export function HolidayShopperQRModal({
    isOpen,
    onClose,
    registration,
}: HolidayShopperQRModalProps) {
    if (!isOpen || !registration) return null;

    // Remount when the link changes so a previous family's QR is never displayed.
    return <ShopperCode key={registration.shopperToken} registration={registration} onClose={onClose} />;
}

function ShopperCode({ registration, onClose }: {
    registration: HolidayRegistration;
    onClose: () => void;
}) {
    const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    const [copied, setCopied] = useState(false);
    const shopperUrl = registration.shopperToken && typeof window !== 'undefined'
        ? window.location.origin + '/holiday/shopper?token=' + encodeURIComponent(registration.shopperToken)
        : '';

    useEffect(() => {
        if (!shopperUrl) return;
        let cancelled = false;
        void generateShopperQRCodeDataUrl(shopperUrl).then((dataUrl) => {
            if (!cancelled) {
                setQrCodeDataUrl(dataUrl);
            }
        }).catch(() => {
            if (!cancelled) setFailed(true);
        });

        return () => {
            cancelled = true;
        };
    }, [shopperUrl]);

    const childrenCount = registration.children?.length || 0;
    const checklistCards = registration.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT
        ? 0
        : calculateRecommendedCards(registration.children || [], holidayAllocationDate(registration)).teenCards;

    const handleCopy = async () => {
        if (!shopperUrl) return;
        try {
            await navigator.clipboard.writeText(shopperUrl);
            setCopied(true);
            toast.success(`Shopper link copied for Ticket #${registration.ticketNumber}`);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error('Failed to copy link');
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain border border-slate-200 animate-in fade-in zoom-in duration-150">
                <div className="bg-emerald-900 text-white p-5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-800 text-emerald-300">
                            <ShoppingBag className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                                Volunteer Shopper QR
                            </span>
                            <h2 className="text-lg font-extrabold leading-tight">
                                Ticket #{registration.ticketNumber}
                            </h2>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close shopper QR"
                        className="text-emerald-300 hover:text-white p-1 rounded-lg transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-4 text-center space-y-3">
                    <div className="space-y-1">
                        <p className="text-xs font-semibold text-slate-700">
                            {childrenCount} {childrenCount === 1 ? 'Child' : 'Children'} • {registration.timeSlot}
                        </p>
                        <p className="text-sm text-slate-700">
                            Scan with your phone camera, then check that the ticket numbers match.
                        </p>
                    </div>

                    {registration.status === 'checked_in' && registration.teenCards !== checklistCards && (
                        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                            Teen cards on the checklist: {checklistCards}. Staff recorded: {registration.teenCards}.
                            Confirm the quantity with the shopper.
                        </p>
                    )}
                    <div className="flex justify-center">
                        <div className="relative aspect-square w-full max-w-xs bg-white flex items-center justify-center">
                            {!shopperUrl ? (
                                <p role="alert" className="text-sm text-red-700">Reload registrations to get the shopper link.</p>
                            ) : failed ? (
                                <p role="alert" className="text-sm text-red-700">QR unavailable. Use Copy Link or Open View below.</p>
                            ) : qrCodeDataUrl ? (
                                <Image
                                    src={qrCodeDataUrl}
                                    alt={`Shopper QR Code for Ticket #${registration.ticketNumber}`}
                                    width={320}
                                    height={320}
                                    className="h-full w-full object-contain"
                                    unoptimized
                                />
                            ) : (
                                <div className="text-xs text-slate-600 animate-pulse">Generating QR code...</div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={handleCopy}
                            disabled={!shopperUrl}
                            className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                        >
                            {copied ? (
                                <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Copied!</span>
                                </>
                            ) : (
                                <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy Link</span>
                                </>
                            )}
                        </button>
                        {shopperUrl && (
                            <a
                                href={shopperUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2.5 text-xs font-bold transition-colors shadow-sm"
                            >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open View</span>
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
