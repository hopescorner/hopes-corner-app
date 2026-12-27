'use client';

import React, { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { Check, CheckCircle2, Flashlight, FlashlightOff, Loader2, QrCode, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import {
    BARCODE_DETECTOR_FORMATS,
    CARD_SCAN_INTERVAL_MS,
    canTapToFocus,
    computeBarcodeCropRect,
    createBarcodeConfirmer,
    enableContinuousAutofocus,
    filterRedBarcode,
    formatZoomLabel,
    getCameraZoomCapability,
    openBarcodeCameraStream,
    playCardScanFeedback,
    setTrackZoom,
    triggerTapFocus,
    type CameraZoomCapability,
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

const WALMART_DETECTOR_FORMATS = ['qr_code', ...BARCODE_DETECTOR_FORMATS] as const;

interface NativeBarcodeDetector {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorCtor {
    new (opts: { formats: string[] }): NativeBarcodeDetector;
    getSupportedFormats?: () => Promise<string[]>;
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
    const [zoomCapability, setZoomCapability] = useState<CameraZoomCapability | null>(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const [focusSupported, setFocusSupported] = useState(false);
    const [focusRing, setFocusRing] = useState<{ x: number; y: number } | null>(null);
    const [confirming, setConfirming] = useState(false);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const canvasCtxRef = useRef<CanvasRenderingContext2D | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const videoTrackRef = useRef<MediaStreamTrack | null>(null);
    const torchTrackRef = useRef<TorchCapableTrack | null>(null);
    const torchOnRef = useRef(false);
    const focusTimerRef = useRef<number | null>(null);
    const scanStopRef = useRef(false);

    const stopCamera = useCallback(() => {
        scanStopRef.current = true;
        if (focusTimerRef.current !== null) {
            window.clearTimeout(focusTimerRef.current);
            focusTimerRef.current = null;
        }
        canvasCtxRef.current = null;
        if (torchTrackRef.current && torchOnRef.current) {
            void setTrackTorch(torchTrackRef.current, false);
        }
        torchTrackRef.current = null;
        torchOnRef.current = false;
        videoTrackRef.current = null;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setTorchSupported(false);
        setTorchOn(false);
        setZoomCapability(null);
        setIsZoomed(false);
        setFocusSupported(false);
        setFocusRing(null);
        setConfirming(false);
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
        let rafId: number | null = null;
        let detector: NativeBarcodeDetector | null = null;
        let detectorFailed = false;
        type Reader = import('@zxing/browser').BrowserMultiFormatOneDReader;
        let readers: { standard: Reader; filtered: Reader } | null = null;
        const confirmer = createBarcodeConfirmer(2, 700);

        const schedule = () => {
            if (scanStopRef.current) return;
            timerId = window.setTimeout(() => {
                timerId = null;
                if (scanStopRef.current) return;
                rafId = requestAnimationFrame(() => {
                    rafId = null;
                    void scanFrame();
                });
            }, CARD_SCAN_INTERVAL_MS);
        };

        const ensureZxingReaders = async () => {
            if (readers) return readers;
            const { BarcodeFormat, BrowserMultiFormatOneDReader } = await import('@zxing/browser');
            const makeReader = (formats: number[]) => new BrowserMultiFormatOneDReader(
                new Map<number, boolean | number[]>([[3, true], [2, formats]]),
            );
            readers = {
                standard: makeReader([
                    BarcodeFormat.CODE_128,
                    BarcodeFormat.CODE_39,
                    BarcodeFormat.CODE_93,
                    BarcodeFormat.ITF,
                    BarcodeFormat.CODABAR,
                    BarcodeFormat.EAN_13,
                    BarcodeFormat.UPC_A,
                ]),
                filtered: makeReader([BarcodeFormat.CODE_128]),
            };
            return readers;
        };

        const scanFrame = async () => {
            if (scanStopRef.current) return;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (
                video
                && canvas
                && video.readyState >= video.HAVE_CURRENT_DATA
                && video.videoWidth > 0
                && video.videoHeight > 0
            ) {
                const crop = computeBarcodeCropRect(
                    video.videoWidth,
                    video.videoHeight,
                    video.clientWidth,
                    video.clientHeight,
                );
                if (canvas.width !== crop.dw || canvas.height !== crop.dh) {
                    canvas.width = crop.dw;
                    canvas.height = crop.dh;
                    canvasCtxRef.current = null;
                }
                const ctx = canvasCtxRef.current || canvas.getContext('2d', { willReadFrequently: true });
                canvasCtxRef.current = ctx;

                if (ctx) {
                    ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.dw, crop.dh);
                    let decoded: string | null = null;

                    if (detector && !detectorFailed) {
                        try {
                            const found = await detector.detect(canvas);
                            if (scanStopRef.current) return;
                            if (found.length > 0 && found[0].rawValue) {
                                decoded = found[0].rawValue;
                            }
                        } catch {
                            detector = null;
                            detectorFailed = true;
                        }
                    }

                    if (!decoded && !scanStopRef.current) {
                        const imgData = ctx.getImageData(0, 0, crop.dw, crop.dh);
                        const qr = jsQR(imgData.data, crop.dw, crop.dh, { inversionAttempts: 'attemptBoth' });
                        if (qr?.data) decoded = qr.data;
                    }

                    if (!decoded && !scanStopRef.current) {
                        try {
                            const { standard } = await ensureZxingReaders();
                            if (scanStopRef.current) return;
                            decoded = standard.decodeFromCanvas(canvas).getText();
                        } catch {
                            decoded = null;
                        }
                    }

                    if (!decoded && !scanStopRef.current) {
                        try {
                            if (filterRedBarcode(ctx)) {
                                const { filtered } = await ensureZxingReaders();
                                if (scanStopRef.current) return;
                                decoded = filtered.decodeFromCanvas(canvas).getText();
                            }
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
                        setConfirming(true);
                    } else if (!confirmer.hasPending()) {
                        setConfirming(false);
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
                videoRef.current.scrollIntoView?.({ block: 'center' });
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
                if (scanStopRef.current) return;

                const primaryTrack = stream.getVideoTracks?.()[0] ?? null;
                videoTrackRef.current = primaryTrack;
                void enableContinuousAutofocus(primaryTrack);
                setFocusSupported(canTapToFocus(primaryTrack));

                const zoomCap = getCameraZoomCapability(primaryTrack);
                setZoomCapability(zoomCap);
                if (zoomCap && primaryTrack) {
                    const applied = await setTrackZoom(primaryTrack, zoomCap.closeupZoom);
                    if (!scanStopRef.current) setIsZoomed(applied);
                } else {
                    setIsZoomed(false);
                }
                if (scanStopRef.current) return;

                const torchTrack = findTorchTrack(stream);
                torchTrackRef.current = torchTrack;
                torchOnRef.current = false;
                setTorchSupported(Boolean(torchTrack));
                setTorchOn(false);

                if ('BarcodeDetector' in window) {
                    try {
                        const DetectorCtor = (window as unknown as {
                            BarcodeDetector: NativeBarcodeDetectorCtor;
                        }).BarcodeDetector;
                        const supported = typeof DetectorCtor.getSupportedFormats === 'function'
                            ? await DetectorCtor.getSupportedFormats()
                            : [...WALMART_DETECTOR_FORMATS];
                        if (scanStopRef.current) return;
                        const formats = WALMART_DETECTOR_FORMATS.filter((format) => supported.includes(format));
                        if (formats.length > 0) {
                            detector = new DetectorCtor({ formats });
                        }
                    } catch {
                        detector = null;
                        detectorFailed = true;
                    }
                }

                rafId = requestAnimationFrame(() => {
                    rafId = null;
                    void scanFrame();
                });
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
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [isOpen, isScanning, stopCamera]);

    const handleToggleTorch = async () => {
        const track = torchTrackRef.current;
        if (!track) return;
        const next = !torchOnRef.current;
        const applied = await setTrackTorch(track, next);
        if (applied && torchTrackRef.current === track) {
            torchOnRef.current = next;
            setTorchOn(next);
        }
    };

    const handleToggleZoom = async () => {
        const track = videoTrackRef.current;
        if (!track || !zoomCapability) return;
        const next = !isZoomed;
        const applied = await setTrackZoom(track, next ? zoomCapability.closeupZoom : zoomCapability.baseZoom);
        if (applied && videoTrackRef.current === track) {
            setIsZoomed(next);
        }
    };

    const handleFocusTap = (event: MouseEvent<HTMLButtonElement>) => {
        const track = videoTrackRef.current;
        if (!track || !focusSupported) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const xRatio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
        const yRatio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
        setFocusRing({
            x: Math.min(94, Math.max(6, xRatio * 100)),
            y: Math.min(94, Math.max(6, yRatio * 100)),
        });
        if (focusTimerRef.current !== null) {
            window.clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = window.setTimeout(() => {
            focusTimerRef.current = null;
            setFocusRing(null);
        }, 700);
        void triggerTapFocus(track, xRatio, yRatio);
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
                className="w-full max-w-md max-h-[90vh] max-h-[90dvh] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200"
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
                            <div className="space-y-2 rounded-xl bg-slate-900 p-3 text-xs text-white">
                                <p className="text-white/90">
                                    Hold card 6–8 in away, line up the barcode or QR code inside the box, and tilt slightly to avoid glare.
                                </p>
                                <div className="relative overflow-hidden rounded-lg bg-black aspect-video">
                                    <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
                                    <canvas ref={canvasRef} className="hidden" />
                                    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                                        <div className="h-[23%] w-full bg-slate-950/55" />
                                        <div className="relative h-[54%] w-full border-y border-[#FFC220]/70">
                                            <div className="absolute top-0 left-3 h-4 w-4 border-t-2 border-l-2 border-[#FFC220]" />
                                            <div className="absolute top-0 right-3 h-4 w-4 border-t-2 border-r-2 border-[#FFC220]" />
                                            <div className="absolute bottom-0 left-3 h-4 w-4 border-b-2 border-l-2 border-[#FFC220]" />
                                            <div className="absolute bottom-0 right-3 h-4 w-4 border-b-2 border-r-2 border-[#FFC220]" />
                                            <div className="absolute inset-x-4 top-1/2 h-px bg-[#FFC220]/80" />
                                        </div>
                                        <div className="h-[23%] w-full bg-slate-950/55" />
                                    </div>
                                    {focusRing && (
                                        <span
                                            aria-hidden="true"
                                            className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#FFC220] motion-safe:animate-ping"
                                            style={{ left: `${focusRing.x}%`, top: `${focusRing.y}%` }}
                                        />
                                    )}
                                    {focusSupported && (
                                        <button
                                            type="button"
                                            onClick={handleFocusTap}
                                            aria-label="Tap to focus camera"
                                            className="absolute inset-0 z-10 cursor-crosshair focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#FFC220]"
                                        />
                                    )}
                                    {(confirming || focusSupported) && (
                                        <span
                                            role="status"
                                            className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full bg-slate-950/80 px-2.5 py-0.5 text-xs font-semibold text-[#FFC220]"
                                        >
                                            {confirming ? 'Hold steady…' : 'Tap to focus'}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {zoomCapability && (
                                        <button
                                            type="button"
                                            onClick={() => void handleToggleZoom()}
                                            aria-pressed={isZoomed}
                                            aria-label={isZoomed
                                                ? `Switch to ${formatZoomLabel(zoomCapability.baseZoom)} zoom`
                                                : `Switch to ${formatZoomLabel(zoomCapability.closeupZoom)} zoom`}
                                            className={cn(
                                                'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold transition-colors',
                                                isZoomed
                                                    ? 'bg-[#FFC220] text-slate-950 hover:bg-[#ffcf4f]'
                                                    : 'bg-slate-700 text-white hover:bg-slate-600',
                                            )}
                                        >
                                            {isZoomed ? (
                                                <ZoomOut className="size-4 shrink-0" aria-hidden="true" />
                                            ) : (
                                                <ZoomIn className="size-4 shrink-0" aria-hidden="true" />
                                            )}
                                            <span>{formatZoomLabel(isZoomed ? zoomCapability.closeupZoom : zoomCapability.baseZoom)} Zoom</span>
                                        </button>
                                    )}
                                    {torchSupported && (
                                        <button
                                            type="button"
                                            onClick={() => void handleToggleTorch()}
                                            aria-pressed={torchOn}
                                            aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                                            className={cn(
                                                'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold transition-colors',
                                                torchOn
                                                    ? 'bg-[#FFC220] text-slate-950 hover:bg-[#ffcf4f]'
                                                    : 'bg-slate-700 text-white hover:bg-slate-600',
                                            )}
                                        >
                                            {torchOn ? (
                                                <Flashlight className="size-4 shrink-0" aria-hidden="true" />
                                            ) : (
                                                <FlashlightOff className="size-4 shrink-0" aria-hidden="true" />
                                            )}
                                            <span>{torchOn ? 'Flashlight On' : 'Flashlight'}</span>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={stopCamera}
                                        className="min-h-10 flex-1 rounded-lg bg-slate-700 px-3 font-semibold text-white hover:bg-slate-600"
                                    >
                                        Close camera
                                    </button>
                                </div>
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
                                setSerial(e.target.value.replace(/\s/g, ''));
                                if (error) setError(null);
                            }}
                            placeholder="Scan or enter card number / QR code"
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            className="w-full min-h-11 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-[16px] font-semibold text-slate-900 placeholder:font-sans placeholder:text-slate-500 focus:border-[#0053E2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0053E2]/20"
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
