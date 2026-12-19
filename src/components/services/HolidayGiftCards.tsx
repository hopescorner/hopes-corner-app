'use client';

import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode, Printer, X, Flashlight, FlashlightOff, ZoomIn, ZoomOut } from 'lucide-react';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { MAX_HOLIDAY_CARD_COUNT } from '@/lib/holiday/validation';
import { cardNumberError } from '@/lib/holiday/distribution';
import { findTorchTrack, setTrackTorch, type TorchCapableTrack } from '@/lib/holiday/cameraTorch';
import {
    BARCODE_DETECTOR_FORMATS,
    CARD_SCAN_INTERVAL_MS,
    canTapToFocus,
    computeBarcodeCropRect,
    createBarcodeConfirmer,
    enableContinuousAutofocus,
    formatZoomLabel,
    getCameraZoomCapability,
    openBarcodeCameraStream,
    playCardScanFeedback,
    setTrackZoom,
    triggerTapFocus,
    type CameraZoomCapability,
} from '@/lib/holiday/cardCameraControls';
import { HOLIDAY_CARD_BRAND_NAMES, HOLIDAY_CARD_OPTIONS, MAX_CUSTOM_CARD_NAME_LENGTH } from '@/lib/holiday/giftCardBrands';
import { HolidayCardBrandPicker } from './HolidayCardBrandPicker';
import type { HolidayCardBrand, HolidayCardKind, HolidayCardNumbers, HolidayCustomCard, HolidayCardRecord, HolidayRegistration } from '@/types/holiday';

export async function loadCardRecords(signal: AbortSignal, id?: string): Promise<HolidayCardRecord[]> {
    const url = '/api/holiday/staff/gift-cards' + (id ? '?id=' + encodeURIComponent(id) : '');
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load gift cards');
    return (await response.json()).records;
}

interface NativeOneDBarcodeDetector {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

function CardCamera({ onRead, onClose, onScanningChange }: {
    onRead: (value: string) => void;
    onClose: () => void;
    onScanningChange?: (scanning: boolean) => void;
}) {
    const preview = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const canvasCtxRef = useRef<CanvasRenderingContext2D | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const videoTrackRef = useRef<MediaStreamTrack | null>(null);
    const torchTrackRef = useRef<TorchCapableTrack | null>(null);
    const torchOnRef = useRef(false);
    const focusTimerRef = useRef<number | null>(null);
    const [failed, setFailed] = useState(false);
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const [zoomCapability, setZoomCapability] = useState<CameraZoomCapability | null>(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const [focusSupported, setFocusSupported] = useState(false);
    const [focusRing, setFocusRing] = useState<{ x: number; y: number } | null>(null);
    const [confirming, setConfirming] = useState(false);
    const accept = useEffectEvent(onRead);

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

    useEffect(() => {
        onScanningChange?.(true);
        let stopped = false;
        let scanTimer: number | null = null;
        let rafId: number | null = null;
        let detector: NativeOneDBarcodeDetector | null = null;
        let detectorFailed = false;
        let zxingReader: { decodeFromCanvas: (canvas: HTMLCanvasElement) => { getText: () => string } } | null = null;
        const confirmer = createBarcodeConfirmer(2, 700);

        const scheduleNextScan = () => {
            if (stopped) return;
            scanTimer = window.setTimeout(() => {
                scanTimer = null;
                if (stopped) return;
                rafId = requestAnimationFrame(() => {
                    rafId = null;
                    void scanFrame();
                });
            }, CARD_SCAN_INTERVAL_MS);
        };

        const ensureZxingReader = async () => {
            if (zxingReader) return zxingReader;
            const zxing = await import('@zxing/browser');
            const formats = zxing.BarcodeFormat
                ? [
                    zxing.BarcodeFormat.CODE_128,
                    zxing.BarcodeFormat.CODE_39,
                    zxing.BarcodeFormat.CODE_93,
                    zxing.BarcodeFormat.ITF,
                    zxing.BarcodeFormat.CODABAR,
                    zxing.BarcodeFormat.EAN_13,
                    zxing.BarcodeFormat.UPC_A,
                ].filter((value) => value !== undefined)
                : [];
            const hints = new Map<any, any>([[3, true]]);
            if (formats.length > 0) hints.set(2, formats);
            zxingReader = new zxing.BrowserMultiFormatOneDReader(hints);
            return zxingReader;
        };

        const scanFrame = async () => {
            if (stopped) return;
            const video = preview.current;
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
                    let decodedText: string | null = null;
                    let usedNativeDetector = false;

                    if (detector && !detectorFailed) {
                        try {
                            const barcodes = await detector.detect(canvas);
                            if (stopped) return;
                            usedNativeDetector = true;
                            if (barcodes.length > 0 && barcodes[0].rawValue) {
                                decodedText = barcodes[0].rawValue;
                            }
                        } catch {
                            detector = null;
                            detectorFailed = true;
                        }
                    }

                    if (!decodedText && !usedNativeDetector) {
                        try {
                            const reader = await ensureZxingReader();
                            if (stopped) return;
                            decodedText = reader.decodeFromCanvas(canvas).getText();
                        } catch {
                            decodedText = null;
                        }
                    }

                    if (stopped) return;
                    if (decodedText) {
                        const confirmed = confirmer.push(decodedText);
                        if (confirmed) {
                            stopped = true;
                            playCardScanFeedback();
                            accept(confirmed);
                            return;
                        }
                        setConfirming(true);
                    } else if (!confirmer.hasPending()) {
                        setConfirming(false);
                    }
                }
            }
            scheduleNextScan();
        };

        async function start() {
            const stream = await openBarcodeCameraStream();
            if (stopped || !preview.current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            streamRef.current = stream;
            // Bring the preview into view before play(): WebKit can leave play() pending
            // for a MediaStream whose video is still below the fold in a scrolling modal.
            preview.current.scrollIntoView?.({ block: 'center' });
            preview.current.srcObject = stream;
            await preview.current.play();
            if (stopped) return;

            const primaryTrack = stream.getVideoTracks?.()[0] ?? null;
            videoTrackRef.current = primaryTrack;
            void enableContinuousAutofocus(primaryTrack);
            setFocusSupported(canTapToFocus(primaryTrack));

            const zoomCap = getCameraZoomCapability(primaryTrack);
            setZoomCapability(zoomCap);
            if (zoomCap && primaryTrack) {
                const applied = await setTrackZoom(primaryTrack, zoomCap.closeupZoom);
                if (!stopped) setIsZoomed(applied);
            } else {
                setIsZoomed(false);
            }
            if (stopped) return;

            const torchTrack = findTorchTrack(stream);
            torchTrackRef.current = torchTrack;
            torchOnRef.current = false;
            setTorchSupported(Boolean(torchTrack));
            setTorchOn(false);

            if ('BarcodeDetector' in window) {
                try {
                    const DetectorCtor = (window as unknown as {
                        BarcodeDetector: {
                            new (opts: { formats: string[] }): NativeOneDBarcodeDetector;
                            getSupportedFormats?: () => Promise<string[]>;
                        };
                    }).BarcodeDetector;
                    const supported = typeof DetectorCtor.getSupportedFormats === 'function'
                        ? await DetectorCtor.getSupportedFormats()
                        : [...BARCODE_DETECTOR_FORMATS];
                    if (stopped) return;
                    const formats = BARCODE_DETECTOR_FORMATS.filter((format) => supported.includes(format));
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
        }

        void start().catch(() => {
            if (stopped) return;
            setFailed(true);
            onScanningChange?.(false);
        });

        return () => {
            stopped = true;
            if (scanTimer !== null) window.clearTimeout(scanTimer);
            if (rafId !== null) cancelAnimationFrame(rafId);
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
            if (preview.current) {
                preview.current.srcObject = null;
            }
            onScanningChange?.(false);
        };
    }, [onScanningChange]);

    return (
        <div className="space-y-2 rounded-xl bg-slate-900 p-3 text-sm text-white">
            {failed ? <p role="alert">Camera unavailable. Use a barcode reader or type the number.</p> : (
                <>
                    <p>Hold card 6–8 in away, line up the serial barcode inside the box, and tilt slightly to avoid glare.</p>
                    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
                        <video ref={preview} muted playsInline autoPlay className="h-full w-full object-cover" />
                        <canvas ref={canvasRef} className="hidden" />
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                            <div className="h-[23%] w-full bg-slate-950/55" />
                            <div className="relative h-[54%] w-full border-y border-emerald-400/70">
                                <div className="absolute top-0 left-3 h-4 w-4 border-t-2 border-l-2 border-emerald-400" />
                                <div className="absolute top-0 right-3 h-4 w-4 border-t-2 border-r-2 border-emerald-400" />
                                <div className="absolute bottom-0 left-3 h-4 w-4 border-b-2 border-l-2 border-emerald-400" />
                                <div className="absolute bottom-0 right-3 h-4 w-4 border-b-2 border-r-2 border-emerald-400" />
                                <div className="absolute inset-x-4 top-1/2 h-px bg-emerald-400/80" />
                            </div>
                            <div className="h-[23%] w-full bg-slate-950/55" />
                        </div>
                        {focusRing && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300 motion-safe:animate-ping"
                                style={{ left: `${focusRing.x}%`, top: `${focusRing.y}%` }}
                            />
                        )}
                        {focusSupported && (
                            <button
                                type="button"
                                onClick={handleFocusTap}
                                aria-label="Tap to focus camera"
                                className="absolute inset-0 z-10 cursor-crosshair focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-400"
                            />
                        )}
                        {(confirming || focusSupported) && (
                            <span
                                role="status"
                                className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full bg-slate-950/80 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
                            >
                                {confirming ? 'Hold steady…' : 'Tap to focus'}
                            </span>
                        )}
                    </div>
                </>
            )}
            <div className="flex flex-wrap gap-2">
                {!failed && zoomCapability && (
                    <button
                        type="button"
                        onClick={() => void handleToggleZoom()}
                        aria-pressed={isZoomed}
                        aria-label={isZoomed
                            ? `Switch to ${formatZoomLabel(zoomCapability.baseZoom)} zoom`
                            : `Switch to ${formatZoomLabel(zoomCapability.closeupZoom)} zoom`}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold transition-colors ${
                            isZoomed
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'bg-slate-700 text-white hover:bg-slate-600'
                        }`}
                    >
                        {isZoomed ? (
                            <ZoomOut className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                            <ZoomIn className="size-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{formatZoomLabel(isZoomed ? zoomCapability.closeupZoom : zoomCapability.baseZoom)} Zoom</span>
                    </button>
                )}
                {!failed && torchSupported && (
                    <button
                        type="button"
                        onClick={() => void handleToggleTorch()}
                        aria-pressed={torchOn}
                        aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold transition-colors ${
                            torchOn
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'bg-slate-700 text-white hover:bg-slate-600'
                        }`}
                    >
                        {torchOn ? (
                            <Flashlight className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                            <FlashlightOff className="size-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{torchOn ? 'Flashlight On' : 'Flashlight'}</span>
                    </button>
                )}
                <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg bg-slate-700 px-3 font-semibold hover:bg-slate-600">
                    Close camera
                </button>
            </div>
        </div>
    );
}

export function CardProgress({ registration }: { registration: HolidayRegistration }) {
    const count = registration.groceryCards + registration.teenCards;
    const recorded = registration.recordedCardCount ?? 0;
    if (!count || registration.status !== 'checked_in') return null;
    return <span className={`text-xs font-semibold ${recorded < count ? 'text-amber-800' : 'text-emerald-800'}`}>
        {recorded}/{count} numbers recorded
    </span>;
}

// Drop empty rows. Each store stays with its serial; a store without a serial is not saved.
export function compactNumbers(cards: HolidayCardNumbers): HolidayCardNumbers {
    const numbers: HolidayCardNumbers = { grocery: [], teen: [] };
    const brands: NonNullable<HolidayCardNumbers['brands']> = { grocery: [], teen: [] };
    const custom: NonNullable<HolidayCardNumbers['custom']> = { grocery: [], teen: [] };
    for (const kind of ['grocery', 'teen'] as const) {
        cards[kind].forEach((serial, index) => {
            if (!serial) return;
            const brand = cards.brands?.[kind]?.[index] ?? null;
            const detail = cards.custom?.[kind]?.[index];
            numbers[kind].push(serial);
            brands[kind].push(brand);
            custom[kind].push(brand === 'custom'
                ? { name: (detail?.name ?? '').trim(), amount: detail?.amount ?? 0 } : null);
        });
    }
    if ([...brands.grocery, ...brands.teen].some(Boolean)) numbers.brands = brands;
    if ([...custom.grocery, ...custom.teen].some(Boolean)) numbers.custom = custom;
    return numbers;
}

export function CardNumberFields({ cards, grocery, teen, onChange, onAddCard, onScanningChange, eligibleGrocery, eligibleTeen, isWaitlist }: {
    cards: HolidayCardNumbers;
    grocery: number;
    teen: number;
    onChange: (cards: HolidayCardNumbers) => void;
    onAddCard?: (kind: HolidayCardKind) => void;
    onScanningChange?: (scanning: boolean) => void;
    eligibleGrocery?: number;
    eligibleTeen?: number;
    isWaitlist?: boolean;
}) {
    const [camera, setCamera] = useState<string | null>(null);
    const numbers = compactNumbers(cards);
    const error = cardNumberError(numbers, grocery, teen);
    const recorded = numbers.grocery.length + numbers.teen.length;
    const eligibleTotal = (eligibleGrocery ?? 0) + (eligibleTeen ?? 0);
    const groceryAtLimit = !isWaitlist && eligibleGrocery !== undefined && grocery >= eligibleGrocery;
    const teenAtLimit = !isWaitlist && eligibleTeen !== undefined && teen >= eligibleTeen;
    const inputs = useRef<HTMLDivElement>(null);

    function advance(input: HTMLInputElement) {
        const fields = Array.from(inputs.current?.querySelectorAll<HTMLInputElement>('input[data-card-serial]') ?? []);
        const next = fields[fields.indexOf(input) + 1];
        next?.focus();
        next?.select();
    }

    return (
        <div ref={inputs} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-800">
                <span>Gift card numbers</span>
                <span aria-live="polite">
                    {!isWaitlist && eligibleTotal > 0 ? `${recorded} / ${eligibleTotal} counted` : `${recorded} counted`}
                </span>
            </div>
            <p className="text-xs text-slate-600">
                {grocery + teen === 0 && cards.grocery.length + cards.teen.length === 0
                    ? 'No gift cards added yet. Add a card below or at the gift card table—only cards with a serial number are counted.'
                    : 'Tap the store on the card, then scan or type its unique serial. Only cards with a serial number are counted in totals.'}
            </p>
            {onAddCard && (
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={grocery >= MAX_HOLIDAY_CARD_COUNT}
                        title={groceryAtLimit ? 'Eligible limit reached — click to add an extra card' : undefined}
                        onClick={() => onAddCard('grocery')}
                        className={`min-h-11 rounded-lg border px-3 text-xs font-bold disabled:opacity-50 ${
                            groceryAtLimit
                                ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                        }`}
                    >
                        + Add Grocery Card ($50)
                    </button>
                    <button
                        type="button"
                        disabled={teen >= MAX_HOLIDAY_CARD_COUNT}
                        title={teenAtLimit ? 'Eligible limit reached — click to add an extra card' : undefined}
                        onClick={() => onAddCard('teen')}
                        className={`min-h-11 rounded-lg border px-3 text-xs font-bold disabled:opacity-50 ${
                            teenAtLimit
                                ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                                : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        }`}
                    >
                        + Add Teen Card ($25)
                    </button>
                </div>
            )}
            {(['grocery', 'teen'] as const).map(kind => {
                const count = kind === 'grocery' ? grocery : teen;
                const eligibleCount = kind === 'grocery' ? eligibleGrocery : eligibleTeen;
                const size = Math.min(MAX_HOLIDAY_CARD_COUNT, Math.max(count, cards[kind].length));
                const option = HOLIDAY_CARD_OPTIONS[kind];
                return Array.from({ length: size }, (_, index) => {
                    const label = `${kind === 'grocery' ? 'Grocery' : 'Teen'} card ${index + 1}`;
                    const isExtra = !isWaitlist && eligibleCount !== undefined && index >= eligibleCount;
                    const hasSerial = Boolean(cards[kind][index]);
                    function update(value: string) {
                        const list = [...cards[kind]];
                        list[index] = value.replace(/\s/g, '');
                        while (list.length && !list[list.length - 1]) list.pop();
                        onChange({ ...cards, [kind]: list });
                    }
                    function chooseBrand(brand: HolidayCardBrand | null) {
                        const brands = {
                            grocery: [...(cards.brands?.grocery ?? [])],
                            teen: [...(cards.brands?.teen ?? [])],
                        };
                        brands[kind][index] = brand;
                        onChange({ ...cards, brands });
                    }
                    const isCustom = cards.brands?.[kind]?.[index] === 'custom';
                    const detail = cards.custom?.[kind]?.[index] ?? { name: '', amount: 0 };
                    function updateCustom(next: HolidayCustomCard) {
                        const custom = {
                            grocery: [...(cards.custom?.grocery ?? [])],
                            teen: [...(cards.custom?.teen ?? [])],
                        };
                        custom[kind][index] = next;
                        onChange({ ...cards, custom });
                    }
                    return (
                        <div key={label} className="space-y-1.5 rounded-lg bg-slate-50 p-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-slate-700" aria-hidden="true">
                                    {label} · ${isCustom ? detail.amount || '—' : option.amount}
                                </p>
                                <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                        isExtra
                                            ? 'bg-rose-100 text-rose-900'
                                            : hasSerial
                                                ? 'bg-emerald-100 text-emerald-900'
                                                : 'bg-amber-100 text-amber-900'
                                    }`}
                                >
                                    {isExtra ? 'Extra (over limit)' : hasSerial ? 'Counted' : 'Needs serial'}
                                </span>
                            </div>
                            <HolidayCardBrandPicker label={`${label} store ($${option.amount})`} brands={option.brands}
                                value={cards.brands?.[kind]?.[index] ?? null} onChange={chooseBrand} />
                            {isCustom && (
                                <div className="flex gap-2">
                                    <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                                        Store name
                                        <input type="text" autoComplete="off" aria-label={`${label} store name`}
                                            maxLength={MAX_CUSTOM_CARD_NAME_LENGTH} value={detail.name}
                                            onChange={e => updateCustom({ ...detail, name: e.target.value })}
                                            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base" />
                                    </label>
                                    <label className="w-28 text-xs font-semibold text-slate-700">
                                        Amount ($)
                                        <input type="text" inputMode="numeric" autoComplete="off" aria-label={`${label} amount in dollars`}
                                            value={detail.amount ? String(detail.amount) : ''}
                                            onChange={e => updateCustom({
                                                ...detail, amount: Number(e.target.value.replace(/\D/g, '').slice(0, 4)),
                                            })}
                                            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base" />
                                    </label>
                                </div>
                            )}
                            <div className="flex items-end gap-2">
                                <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                                    <span className="sr-only">{label}</span>
                                    <input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} data-card-serial
                                        value={cards[kind][index] ?? ''} onChange={e => update(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                advance(e.currentTarget);
                                            }
                                        }}
                                        placeholder="Card number"
                                        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-base" />
                                </label>
                                <button type="button" aria-label={`Scan ${label}`} onClick={() => setCamera(label)}
                                    className="flex min-h-11 items-center gap-1 rounded-lg bg-emerald-100 px-3 text-sm font-bold text-emerald-900">
                                    <ScanBarcode className="size-5" /> Scan
                                </button>
                            </div>
                            {camera === label && <CardCamera onScanningChange={onScanningChange} onClose={() => setCamera(null)}
                                onRead={value => { update(value); setCamera(null); }} />}
                        </div>
                    );
                });
            })}
            {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
        </div>
    );
}

export interface HolidayCardReportItem {
    serial: string;
    kind: HolidayCardKind;
    ticketNumber: number;
    parentName: string;
    amount: number;
}

export interface HolidayCardReportGroup {
    key: string;
    brandLabel: string;
    amount: number;
    isUnspecified: boolean;
    count: number;
    subtotal: number;
    items: HolidayCardReportItem[];
}

export interface GroupedHolidayCardReport {
    groups: HolidayCardReportGroup[];
    familyCount: number;
    totalCards: number;
    grandTotal: number;
}

export function groupHolidayCardRecords(records: HolidayCardRecord[]): GroupedHolidayCardReport {
    const groupMap = new Map<string, HolidayCardReportGroup>();
    let familyCount = 0;
    let totalCards = 0;
    let grandTotal = 0;

    for (const record of records) {
        const groceryCount = record.cardNumbers.grocery.length;
        const teenCount = record.cardNumbers.teen.length;
        if (groceryCount + teenCount === 0) continue;
        familyCount += 1;

        for (const kind of ['grocery', 'teen'] as const) {
            const numbers = record.cardNumbers[kind];
            const brands = record.cardNumbers.brands?.[kind];
            const customList = record.cardNumbers.custom?.[kind];
            const defaultAmount = HOLIDAY_CARD_OPTIONS[kind].amount;

            for (let index = 0; index < numbers.length; index++) {
                const serial = numbers[index];
                const brand = brands?.[index] ?? null;
                let key: string;
                let brandLabel: string;
                let amount: number;
                let isUnspecified = false;

                if (brand === 'custom') {
                    const detail = customList?.[index];
                    brandLabel = detail?.name?.trim() || HOLIDAY_CARD_BRAND_NAMES.custom;
                    amount = typeof detail?.amount === 'number' && Number.isFinite(detail.amount)
                        ? detail.amount
                        : 0;
                    key = `custom:${brandLabel.toLowerCase()}:${amount}`;
                } else if (brand) {
                    brandLabel = HOLIDAY_CARD_BRAND_NAMES[brand];
                    amount = defaultAmount;
                    key = `${brand}:${amount}`;
                } else {
                    brandLabel = 'Store not specified';
                    amount = defaultAmount;
                    key = `unspecified:${amount}`;
                    isUnspecified = true;
                }

                let group = groupMap.get(key);
                if (!group) {
                    group = {
                        key,
                        brandLabel,
                        amount,
                        isUnspecified,
                        count: 0,
                        subtotal: 0,
                        items: [],
                    };
                    groupMap.set(key, group);
                }

                group.count += 1;
                group.subtotal += amount;
                group.items.push({
                    serial,
                    kind,
                    ticketNumber: record.ticketNumber,
                    parentName: record.parentName,
                    amount,
                });
                totalCards += 1;
                grandTotal += amount;
            }
        }
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
        if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
        const labelCompare = a.brandLabel.localeCompare(b.brandLabel);
        if (labelCompare !== 0) return labelCompare;
        return b.amount - a.amount;
    });

    return { groups, familyCount, totalCards, grandTotal };
}

export function HolidayCardReport({ onClose }: { onClose: () => void }) {
    const [records, setRecords] = useState<HolidayCardRecord[]>();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        void loadCardRecords(controller.signal).then(setRecords).catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, []);
    const report = records ? groupHolidayCardRecords(records) : undefined;
    return createPortal(
        <div id="holiday-card-report" role="dialog" aria-modal="true" aria-label="Gift card report"
            className="fixed inset-0 z-[100] overflow-y-auto bg-slate-900/60 p-3 print:static print:overflow-visible print:bg-white print:p-0">
            <style>{'@media print { body > :not(#holiday-card-report) { display: none !important } html, body { overflow: visible !important; height: auto !important } }'}</style>
            <div className="mx-auto max-w-4xl space-y-5 rounded-xl bg-white p-4 text-slate-900 print:p-0">
                <div className="flex items-center justify-between gap-3 print:hidden">
                    <button type="button" onClick={() => window.print()} disabled={!report?.totalCards}
                        className="flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">
                        <Printer className="size-4" /> Print / Save PDF
                    </button>
                    <button type="button" aria-label="Close gift card report" onClick={onClose} className="p-3"><X /></button>
                </div>
                <div>
                    <h2 className="text-xl font-bold">Holiday gift cards · {HOLIDAY_EVENT_YEAR}</h2>
                    <p className="text-sm">Confidential · Staff only · Checked-in families with cards</p>
                </div>
                {failed ? <p role="alert">Could not load the report. Close and reopen to retry.</p>
                    : !report ? <p>Loading…</p> : !report.totalCards ? <p>No gift cards handed out yet.</p> : (
                        <>
                            <p className="text-sm font-semibold">
                                {report.familyCount} {report.familyCount === 1 ? 'family' : 'families'} · {report.totalCards} gift {report.totalCards === 1 ? 'card' : 'cards'} recorded · ${report.grandTotal.toLocaleString()} total
                            </p>
                            <section data-testid="card-report-summary" className="break-inside-avoid-page space-y-2">
                                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                                    Accounting Summary
                                </h3>
                                <table className="w-full text-left text-xs sm:text-sm print:text-xs">
                                    <thead>
                                        <tr className="border-b-2 border-slate-400">
                                            <th className="p-2">Store / Brand</th>
                                            <th className="p-2 text-right">Amount</th>
                                            <th className="p-2 text-right">Cards</th>
                                            <th className="p-2 text-right">Subtotal</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {report.groups.map((group) => (
                                            <tr key={group.key} className="border-b border-slate-200">
                                                <td className="p-2 font-medium">{group.brandLabel}</td>
                                                <td className="p-2 text-right tabular-nums">${group.amount.toLocaleString()}</td>
                                                <td className="p-2 text-right tabular-nums">{group.count}</td>
                                                <td className="p-2 text-right font-semibold tabular-nums">${group.subtotal.toLocaleString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t-2 border-slate-800 font-bold">
                                            <td className="p-2" colSpan={2}>Grand Total</td>
                                            <td className="p-2 text-right tabular-nums">{report.totalCards}</td>
                                            <td className="p-2 text-right tabular-nums">${report.grandTotal.toLocaleString()}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </section>
                            <div className="space-y-4">
                                {report.groups.map((group) => (
                                    <section key={group.key} data-testid="card-report-group" className="break-inside-avoid-page space-y-1.5 rounded-lg border border-slate-200 p-3 print:rounded-none print:border-slate-400">
                                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5">
                                            <h3 className="text-sm font-bold text-slate-900">
                                                {group.brandLabel} · ${group.amount.toLocaleString()}
                                            </h3>
                                            <span className="text-xs font-semibold tabular-nums text-slate-700">
                                                {group.count} {group.count === 1 ? 'card' : 'cards'} · ${group.subtotal.toLocaleString()}
                                            </span>
                                        </div>
                                        <table className="w-full table-fixed text-left text-xs sm:text-sm print:text-xs">
                                            <thead>
                                                <tr className="border-b border-slate-300 text-slate-600">
                                                    <th className="w-[38%] p-1.5">Card Number</th>
                                                    <th className="w-[14%] p-1.5">Type</th>
                                                    <th className="w-[34%] p-1.5">Ticket / Family</th>
                                                    <th className="w-[14%] p-1.5 text-right">Amount</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {group.items.map((item) => (
                                                    <tr key={`${group.key}-${item.serial}`} className="break-inside-avoid border-b border-slate-100">
                                                        <td className="break-all p-1.5 font-mono">{item.serial}</td>
                                                        <td className="p-1.5">{item.kind === 'grocery' ? 'Grocery' : 'Teen'}</td>
                                                        <td className="break-words p-1.5">#{item.ticketNumber} · {item.parentName}</td>
                                                        <td className="p-1.5 text-right tabular-nums">${item.amount.toLocaleString()}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot>
                                                <tr className="border-t border-slate-400 font-bold">
                                                    <td className="p-1.5" colSpan={2}>Group Subtotal</td>
                                                    <td className="p-1.5 text-right tabular-nums">{group.count} {group.count === 1 ? 'card' : 'cards'}</td>
                                                    <td className="p-1.5 text-right tabular-nums">${group.subtotal.toLocaleString()}</td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </section>
                                ))}
                            </div>
                        </>
                    )}
            </div>
        </div>, document.body
    );
}
