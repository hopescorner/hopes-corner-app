'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { Check, CheckCircle2, Flashlight, FlashlightOff, Loader2, QrCode, Undo2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import {
    CARD_SCAN_INTERVAL_MS,
    createBarcodeConfirmer,
    enableContinuousAutofocus,
    openBarcodeCameraStream,
    playCardScanFeedback,
} from '@/lib/holiday/cardCameraControls';
import { findTorchTrack, setTrackTorch, type TorchCapableTrack } from '@/lib/holiday/cameraTorch';
import {
    WALMART_SHOWER_GC_DEFAULT_STAFF,
    WALMART_SHOWER_GC_STAFF,
    normalizeWalmartGiftCardSerial,
    validateWalmartGiftCardSerial,
    type ShowerWalmartGiftCard,
    type WalmartShowerGCStaff,
} from '@/lib/showers/walmartGiftCards';
import { useShowerGiftCardsStore } from '@/stores/useShowerGiftCardsStore';
import { cn } from '@/lib/utils/cn';

interface WalmartGiftCardModalProps {
    isOpen: boolean;
    onClose: () => void;
    guestId: string;
    guestName: string;
    showerReservationId?: string | null;
    onIssued?: (record: ShowerWalmartGiftCard) => void;
}

interface NativeBarcodeDetector {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function WalmartGiftCardModal({
    isOpen,
    onClose,
    guestId,
    guestName,
    showerReservationId = null,
    onIssued,
}: WalmartGiftCardModalProps) {
    const issueCard = useShowerGiftCardsStore((s) => s.issueCard);
    const undoCard = useShowerGiftCardsStore((s) => s.undoCard);
    const issuedCard = useShowerGiftCardsStore((s) => s.byGuestId[guestId]);
    const issuedCount = useShowerGiftCardsStore((s) => s.records.length);
    const seasonLimit = useShowerGiftCardsStore((s) => s.limit);
    const remainingCount = Math.max(0, seasonLimit - issuedCount);
    const limitReached = !issuedCard && remainingCount === 0;
    const [handedOutBy, setHandedOutBy] = useState<WalmartShowerGCStaff>(WALMART_SHOWER_GC_DEFAULT_STAFF);
    const [serial, setSerial] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [isUndoing, setIsUndoing] = useState(false);
    const [confirmUndo, setConfirmUndo] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const torchTrackRef = useRef<TorchCapableTrack | null>(null);
    const scanStopRef = useRef(false);

    const stopCamera = useCallback(() => {
        scanStopRef.current = true;
        if (torchTrackRef.current) {
            void setTrackTorch(torchTrackRef.current, false);
            torchTrackRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setTorchSupported(false);
        setTorchOn(false);
        setIsScanning(false);
    }, []);

    useEffect(() => {
        if (!isOpen) {
            stopCamera();
            return;
        }
        setHandedOutBy(WALMART_SHOWER_GC_DEFAULT_STAFF);
        setSerial('');
        setError(null);
        setCameraError(null);
        setConfirmUndo(false);
        return () => stopCamera();
    }, [isOpen, guestId, stopCamera]);

    useEffect(() => {
        if (!isOpen || !isScanning) return;
        scanStopRef.current = false;
        let timerId: number | null = null;
        let detector: NativeBarcodeDetector | null = null;
        let detectorFailed = false;
        let zxingReader: import('@zxing/browser').BrowserMultiFormatOneDReader | null = null;
        const confirmer = createBarcodeConfirmer(1, 500);

        const schedule = () => {
            if (scanStopRef.current) return;
            timerId = window.setTimeout(() => {
                timerId = null;
                void scanFrame();
            }, CARD_SCAN_INTERVAL_MS);
        };

        const ensureDetector = () => {
            if (detector || detectorFailed || !('BarcodeDetector' in window)) return detector;
            try {
                const Ctor = (window as unknown as {
                    BarcodeDetector: new (opts: { formats: string[] }) => NativeBarcodeDetector;
                }).BarcodeDetector;
                detector = new Ctor({
                    formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'upc_a', 'itf', 'codabar'],
                });
            } catch {
                detectorFailed = true;
            }
            return detector;
        };

        const ensureZxing = async () => {
            if (zxingReader) return zxingReader;
            const { BarcodeFormat, BrowserMultiFormatOneDReader } = await import('@zxing/browser');
            zxingReader = new BrowserMultiFormatOneDReader(
                new Map<number, boolean | number[]>([
                    [3, true],
                    [2, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13, BarcodeFormat.UPC_A, BarcodeFormat.ITF, BarcodeFormat.CODABAR]],
                ]),
            );
            return zxingReader;
        };

        const scanFrame = async () => {
            if (scanStopRef.current) return;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (video && canvas && video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
                const width = Math.min(video.videoWidth, 640);
                const height = Math.round((video.videoHeight / video.videoWidth) * width);
                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                }
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                    ctx.drawImage(video, 0, 0, width, height);
                    let decoded: string | null = null;

                    const activeDetector = ensureDetector();
                    if (activeDetector) {
                        try {
                            const found = await activeDetector.detect(canvas);
                            if (found.length > 0 && found[0].rawValue) decoded = found[0].rawValue;
                        } catch {
                            detector = null;
                            detectorFailed = true;
                        }
                    }

                    if (!decoded) {
                        const imgData = ctx.getImageData(0, 0, width, height);
                        const qr = jsQR(imgData.data, width, height, { inversionAttempts: 'dontInvert' });
                        if (qr?.data) decoded = qr.data;
                    }

                    if (!decoded && !activeDetector) {
                        try {
                            const reader = await ensureZxing();
                            decoded = reader.decodeFromCanvas(canvas).getText();
                        } catch {
                            decoded = null;
                        }
                    }

                    if (scanStopRef.current) return;
                    if (decoded) {
                        const confirmed = confirmer.push(decoded);
                        if (confirmed) {
                            playCardScanFeedback();
                            setSerial(normalizeWalmartGiftCardSerial(confirmed));
                            setError(null);
                            stopCamera();
                            toast.success('Gift card code scanned');
                            return;
                        }
                    }
                }
            }
            schedule();
        };

        const start = async () => {
            try {
                const stream = await openBarcodeCameraStream();
                if (scanStopRef.current || !videoRef.current) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                streamRef.current = stream;
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
                const primaryTrack = stream.getVideoTracks?.()[0] ?? null;
                void enableContinuousAutofocus(primaryTrack);
                const torchTrack = findTorchTrack(stream);
                torchTrackRef.current = torchTrack;
                setTorchSupported(Boolean(torchTrack));
                schedule();
            } catch {
                if (!scanStopRef.current) {
                    setCameraError('Could not access camera. Check permissions or enter the card code manually.');
                    setIsScanning(false);
                }
            }
        };

        void start();

        return () => {
            scanStopRef.current = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [isOpen, isScanning, stopCamera]);

    const handleToggleTorch = async () => {
        const track = torchTrackRef.current;
        if (!track) return;
        const next = !torchOn;
        if (await setTrackTorch(track, next)) setTorchOn(next);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaving) return;
        const validationError = validateWalmartGiftCardSerial(serial);
        if (validationError) {
            setError(validationError);
            return;
        }
        setIsSaving(true);
        setError(null);
        try {
            const result = await issueCard({
                guestId,
                showerReservationId,
                serial: normalizeWalmartGiftCardSerial(serial),
                handedOutBy,
            });
            if (!result.ok) {
                setError(result.error);
                return;
            }
            toast.success(`Walmart $25 gift card logged for ${guestName}`);
            onIssued?.(result.record);
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    const handleUndo = async () => {
        if (!issuedCard || isUndoing) return;
        setIsUndoing(true);
        setError(null);
        try {
            const result = await undoCard(guestId, issuedCard.season);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            toast.success(`Removed Walmart $25 gift card for ${guestName}`);
            setConfirmUndo(false);
            onClose();
        } finally {
            setIsUndoing(false);
        }
    };

    if (!isOpen || typeof document === 'undefined') return null;

    const busy = isSaving || isUndoing;

    return createPortal(
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={(e) => {
                if (e.target === e.currentTarget && !busy) {
                    stopCamera();
                    onClose();
                }
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="walmart-gc-modal-title"
                className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl border border-slate-200"
            >
                <div className="flex items-center justify-between bg-[#0053E2] px-5 py-4 text-white">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                            <HolidayCardBrandLogo brand="walmart" className="size-7" />
                        </div>
                        <div className="min-w-0">
                            <h2 id="walmart-gc-modal-title" className="text-lg font-extrabold tracking-tight leading-tight">
                                Walmart $25 Gift Card
                            </h2>
                            <p className="text-xs font-medium text-white/90 truncate">
                                {guestName} · {remainingCount} of {seasonLimit} left
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            stopCamera();
                            onClose();
                        }}
                        disabled={busy}
                        aria-label="Close"
                        className="min-h-11 min-w-11 flex items-center justify-center rounded-full text-white/90 hover:bg-white/15 transition-colors disabled:opacity-50"
                    >
                        <X size={22} />
                    </button>
                </div>

                {issuedCard ? (
                    <div className="p-5 space-y-4">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                            <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-sm">
                                <CheckCircle2 size={18} className="shrink-0 text-emerald-700" aria-hidden="true" />
                                <span>$25 Walmart Gift Card Issued</span>
                            </div>
                            <dl className="grid grid-cols-2 gap-2 text-xs text-slate-700 pt-1">
                                <div>
                                    <dt className="font-semibold text-slate-600">Handed out by</dt>
                                    <dd className="font-bold text-slate-900">{issuedCard.handedOutBy}</dd>
                                </div>
                                <div>
                                    <dt className="font-semibold text-slate-600">Card ending</dt>
                                    <dd className="font-bold text-slate-900">••••{issuedCard.last4}</dd>
                                </div>
                                <div>
                                    <dt className="font-semibold text-slate-600">Season</dt>
                                    <dd className="font-bold text-slate-900">{issuedCard.season}</dd>
                                </div>
                                <div>
                                    <dt className="font-semibold text-slate-600">Issued date</dt>
                                    <dd className="font-bold text-slate-900">{new Date(issuedCard.issuedAt).toLocaleDateString()}</dd>
                                </div>
                            </dl>
                        </div>

                        {error && (
                            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">
                                {error}
                            </p>
                        )}

                        {confirmUndo ? (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-3">
                                <p className="text-xs font-semibold text-amber-900">
                                    Remove this record so the guest and card can be issued again?
                                </p>
                                <div className="flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        disabled={isUndoing}
                                        onClick={() => setConfirmUndo(false)}
                                        className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                    >
                                        Keep Record
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isUndoing}
                                        onClick={() => void handleUndo()}
                                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                                    >
                                        {isUndoing ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />}
                                        <span>Confirm Undo</span>
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setConfirmUndo(true)}
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-900 hover:bg-amber-100 transition-colors"
                                >
                                    <Undo2 size={16} />
                                    <span>Undo Gift Card</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
                                >
                                    Close
                                </button>
                            </div>
                        )}
                    </div>
                ) : (
                <form onSubmit={handleSubmit} className="p-5 space-y-5">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                            Staff member handing out card
                        </p>
                        <div role="radiogroup" aria-label="Staff member handing out card" className="grid grid-cols-3 gap-2">
                            {WALMART_SHOWER_GC_STAFF.map((staffName) => {
                                const selected = handedOutBy === staffName;
                                return (
                                    <button
                                        key={staffName}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() => setHandedOutBy(staffName)}
                                        className={cn(
                                            'min-h-11 rounded-xl border-2 px-2 py-2 text-sm font-bold transition-all flex items-center justify-center gap-1.5',
                                            selected
                                                ? 'border-[#0053E2] bg-[#0053E2]/10 text-[#003D99]'
                                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400',
                                        )}
                                    >
                                        {selected && <Check size={14} className="shrink-0" aria-hidden="true" />}
                                        <span>{staffName}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <label htmlFor="walmart-gc-serial" className="text-xs font-bold uppercase tracking-wider text-slate-600">
                                QR / Card Code
                            </label>
                            <button
                                type="button"
                                onClick={() => {
                                    setCameraError(null);
                                    if (isScanning) stopCamera();
                                    else setIsScanning(true);
                                }}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#0053E2]/35 bg-[#0053E2]/10 px-3 py-1.5 text-xs font-bold text-[#003D99] hover:bg-[#0053E2]/15 transition-colors"
                            >
                                <QrCode size={14} aria-hidden="true" />
                                <span>{isScanning ? 'Stop Camera' : 'Scan QR / Barcode'}</span>
                            </button>
                        </div>

                        {isScanning && (
                            <div className="relative overflow-hidden rounded-xl border-2 border-[#0053E2] bg-slate-900 aspect-video">
                                <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                                <canvas ref={canvasRef} className="hidden" />
                                <div className="pointer-events-none absolute inset-4 rounded-lg border-2 border-[#FFC220]/90" />
                                {torchSupported && (
                                    <button
                                        type="button"
                                        onClick={handleToggleTorch}
                                        aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                                        className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white"
                                    >
                                        {torchOn ? <FlashlightOff size={18} /> : <Flashlight size={18} />}
                                    </button>
                                )}
                            </div>
                        )}

                        {cameraError && (
                            <p role="alert" className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                {cameraError}
                            </p>
                        )}

                        <input
                            id="walmart-gc-serial"
                            type="text"
                            value={serial}
                            onChange={(e) => {
                                setSerial(e.target.value);
                                if (error) setError(null);
                            }}
                            placeholder="Scan or enter card number / QR code"
                            autoComplete="off"
                            className="w-full min-h-11 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-500 focus:border-[#0053E2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0053E2]/20"
                        />
                        <p className="text-[11px] font-medium text-slate-600">
                            Limit 1 Walmart $25 gift card per guest per Dec–Jan season.
                        </p>
                    </div>

                    {limitReached && (
                        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-900">
                            All {seasonLimit} Walmart $25 gift cards for this season have been handed out.
                        </p>
                    )}

                    {error && (
                        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">
                            {error}
                        </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                stopCamera();
                                onClose();
                            }}
                            disabled={isSaving}
                            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving || limitReached || !serial.trim()}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0053E2] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0041B3] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSaving && <Loader2 size={16} className="animate-spin" />}
                            <span>Issue $25 Card</span>
                        </button>
                    </div>
                </form>
                )}
            </div>
        </div>,
        document.body,
    );
}
