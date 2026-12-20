export const CARD_SCAN_INTERVAL_MS = 100;
export const CARD_SCAN_MAX_WIDTH = 1280;
export const BARCODE_BAND_TOP_RATIO = 0.23;
export const BARCODE_BAND_HEIGHT_RATIO = 0.54;
export const BARCODE_DETECTOR_FORMATS = [
    'code_128',
    'code_39',
    'code_93',
    'itf',
    'codabar',
    'ean_13',
    'upc_a',
] as const;

export interface CameraZoomCapability {
    min: number;
    max: number;
    step?: number;
    baseZoom: number;
    closeupZoom: number;
}

export interface BarcodeCropRect {
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    dw: number;
    dh: number;
}

type ExtendedCapabilities = MediaTrackCapabilities & {
    zoom?: { min?: number; max?: number; step?: number };
    focusMode?: string[];
    pointsOfInterest?: unknown;
};

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function readTrackCapabilities(track: MediaStreamTrack | null | undefined): ExtendedCapabilities | null {
    if (!track || typeof track.getCapabilities !== 'function') return null;
    try {
        return track.getCapabilities() as ExtendedCapabilities;
    } catch {
        return null;
    }
}

export async function openBarcodeCameraStream(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera unavailable');
    }
    try {
        return await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
            },
            audio: false,
        });
    } catch (error) {
        const name = (error as { name?: string } | null)?.name;
        if (name !== 'OverconstrainedError' && name !== 'NotFoundError') {
            throw error;
        }
        return navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
        });
    }
}

export function getCameraZoomCapability(track: MediaStreamTrack | null | undefined): CameraZoomCapability | null {
    const zoom = readTrackCapabilities(track)?.zoom;
    if (
        !zoom
        || typeof zoom.min !== 'number'
        || typeof zoom.max !== 'number'
        || !Number.isFinite(zoom.min)
        || !Number.isFinite(zoom.max)
        || zoom.max < zoom.min + 0.25
    ) {
        return null;
    }
    const baseZoom = clamp(1, zoom.min, zoom.max);
    let closeupZoom = clamp(2, zoom.min, zoom.max);
    const step = typeof zoom.step === 'number' && Number.isFinite(zoom.step) && zoom.step > 0
        ? zoom.step
        : undefined;
    if (step) {
        closeupZoom = clamp(
            zoom.min + Math.round((closeupZoom - zoom.min) / step) * step,
            zoom.min,
            zoom.max,
        );
    }
    if (closeupZoom <= baseZoom) return null;
    return {
        min: zoom.min,
        max: zoom.max,
        ...(step ? { step } : {}),
        baseZoom,
        closeupZoom,
    };
}

export function formatZoomLabel(zoom: number): string {
    return Number.isInteger(zoom) ? `${zoom}×` : `${zoom.toFixed(1)}×`;
}

export async function setTrackZoom(track: MediaStreamTrack | null | undefined, zoom: number): Promise<boolean> {
    if (!track || typeof track.applyConstraints !== 'function' || !Number.isFinite(zoom)) return false;
    try {
        await track.applyConstraints({
            advanced: [{ zoom } as MediaTrackConstraintSet],
        });
        return true;
    } catch {
        return false;
    }
}

export function canTapToFocus(track: MediaStreamTrack | null | undefined): boolean {
    const caps = readTrackCapabilities(track);
    if (!caps) return false;
    const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
    return focusModes.includes('single-shot') || focusModes.includes('continuous') || 'pointsOfInterest' in caps;
}

export async function enableContinuousAutofocus(track: MediaStreamTrack | null | undefined): Promise<boolean> {
    const caps = readTrackCapabilities(track);
    if (!track || typeof track.applyConstraints !== 'function' || !caps) return false;
    const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
    if (!focusModes.includes('continuous')) return false;
    try {
        await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        });
        return true;
    } catch {
        return false;
    }
}

export async function triggerTapFocus(
    track: MediaStreamTrack | null | undefined,
    xRatio: number,
    yRatio: number,
): Promise<boolean> {
    const caps = readTrackCapabilities(track);
    if (!track || typeof track.applyConstraints !== 'function' || !caps) return false;
    const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
    const hasPoi = 'pointsOfInterest' in caps;
    const x = clamp(xRatio, 0, 1);
    const y = clamp(yRatio, 0, 1);
    const poiConstraint = hasPoi ? { pointsOfInterest: [{ x, y }] } : {};

    try {
        if (focusModes.includes('single-shot')) {
            await track.applyConstraints({
                advanced: [{ focusMode: 'single-shot', ...poiConstraint } as unknown as MediaTrackConstraintSet],
            });
            if (focusModes.includes('continuous')) {
                try {
                    await track.applyConstraints({
                        advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
                    });
                } catch {
                    // Keep single-shot focus if returning to continuous fails
                }
            }
            return true;
        }
        if (focusModes.includes('continuous')) {
            await track.applyConstraints({
                advanced: [{ focusMode: 'continuous', ...poiConstraint } as unknown as MediaTrackConstraintSet],
            });
            return true;
        }
        if (hasPoi) {
            await track.applyConstraints({
                advanced: [poiConstraint as MediaTrackConstraintSet],
            });
            return true;
        }
        return false;
    } catch {
        return false;
    }
}

export function computeBarcodeCropRect(
    videoWidth: number,
    videoHeight: number,
    displayWidth: number,
    displayHeight: number,
    maxCanvasWidth = CARD_SCAN_MAX_WIDTH,
): BarcodeCropRect {
    let visX = 0;
    let visY = 0;
    let visW = videoWidth;
    let visH = videoHeight;

    if (displayWidth > 0 && displayHeight > 0 && videoWidth > 0 && videoHeight > 0) {
        const videoAspect = videoWidth / videoHeight;
        const displayAspect = displayWidth / displayHeight;
        if (videoAspect > displayAspect) {
            visW = videoHeight * displayAspect;
            visX = (videoWidth - visW) / 2;
        } else if (videoAspect < displayAspect) {
            visH = videoWidth / displayAspect;
            visY = (videoHeight - visH) / 2;
        }
    }

    const sx = Math.max(0, Math.floor(visX));
    const sw = Math.max(1, Math.min(videoWidth - sx, Math.ceil(visW)));
    const rawSy = visY + visH * BARCODE_BAND_TOP_RATIO;
    const rawSh = visH * BARCODE_BAND_HEIGHT_RATIO;
    const sy = Math.max(0, Math.floor(rawSy));
    const sh = Math.max(1, Math.min(videoHeight - sy, Math.ceil(rawSh)));
    const scale = sw > maxCanvasWidth ? maxCanvasWidth / sw : 1;
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    return { sx, sy, sw, sh, dw, dh };
}

// Red artwork can look as dark as the bars in grayscale. In the red channel
// the ink is brighter, even when the card is in shadow. Only modify the
// hidden scan canvas on a miss; the next frame redraws it from the video.
export function filterRedBarcode(ctx: CanvasRenderingContext2D): boolean {
    const { width, height } = ctx.canvas;
    const image = ctx.getImageData(0, 0, width, height);
    const pixels = image.data;
    let redSum = 0;
    let redCount = 0;
    for (let i = 0; i < pixels.length; i += 4) {
        const red = pixels[i];
        if (red > Math.max(pixels[i + 1], pixels[i + 2]) + 40) {
            redSum += red;
            redCount++;
        }
    }
    // Skip incidental red pixels. Scale the cutoff with the ink's brightness
    // so the same card can be read in different lighting.
    if (redCount < width * height * 0.01) return false;
    const cutoff = (redSum / redCount) * 0.6;
    for (let i = 0; i < pixels.length; i += 4) {
        const value = pixels[i] < cutoff ? 0 : 255;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
    }
    ctx.putImageData(image, 0, 0);
    return true;
}

export function createBarcodeConfirmer(requiredMatches = 2, windowMs = 700) {
    let candidate = '';
    let matches = 0;
    let firstAt = 0;

    return {
        push(rawValue: string, now = Date.now()): string | null {
            const cleaned = rawValue.replace(/\s/g, '');
            if (!cleaned) return null;
            if (candidate === cleaned && now - firstAt <= windowMs) {
                matches += 1;
            } else {
                candidate = cleaned;
                matches = 1;
                firstAt = now;
            }
            if (matches >= requiredMatches) {
                const confirmed = candidate;
                candidate = '';
                matches = 0;
                firstAt = 0;
                return confirmed;
            }
            return null;
        },
        hasPending(now = Date.now()): boolean {
            return matches > 0 && now - firstAt <= windowMs;
        },
        reset(): void {
            candidate = '';
            matches = 0;
            firstAt = 0;
        },
    };
}

export function playCardScanFeedback(): void {
    try {
        const AudioCtor = window.AudioContext
            || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
            const ctx = new AudioCtor();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime);
            osc.frequency.setValueAtTime(880, ctx.currentTime + 0.07);
            gain.gain.setValueAtTime(0.12, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.onended = () => {
                void ctx.close();
            };
            osc.start();
            osc.stop(ctx.currentTime + 0.2);
        }
        navigator.vibrate?.(50);
    } catch {
        // Feedback is optional
    }
}
