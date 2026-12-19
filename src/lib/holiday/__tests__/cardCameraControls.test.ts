import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    canTapToFocus,
    computeBarcodeCropRect,
    createBarcodeConfirmer,
    enableContinuousAutofocus,
    formatZoomLabel,
    getCameraZoomCapability,
    openBarcodeCameraStream,
    setTrackZoom,
    triggerTapFocus,
} from '../cardCameraControls';

describe('cardCameraControls', () => {
    const originalMediaDevices = navigator.mediaDevices;

    afterEach(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
            value: originalMediaDevices,
            configurable: true,
        });
        vi.restoreAllMocks();
    });

    describe('openBarcodeCameraStream', () => {
        it('requests HD 1080p rear camera constraints first', async () => {
            const fakeStream = { getTracks: () => [] } as unknown as MediaStream;
            const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
            Object.defineProperty(navigator, 'mediaDevices', {
                value: { getUserMedia },
                configurable: true,
            });

            expect(await openBarcodeCameraStream()).toBe(fakeStream);
            expect(getUserMedia).toHaveBeenCalledTimes(1);
            expect(getUserMedia).toHaveBeenCalledWith({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                },
                audio: false,
            });
        });

        it('falls back to basic environment constraints on OverconstrainedError or NotFoundError', async () => {
            const fakeStream = { getTracks: () => [] } as unknown as MediaStream;
            const getUserMedia = vi.fn()
                .mockRejectedValueOnce(Object.assign(new Error('too strict'), { name: 'OverconstrainedError' }))
                .mockResolvedValueOnce(fakeStream);
            Object.defineProperty(navigator, 'mediaDevices', {
                value: { getUserMedia },
                configurable: true,
            });

            expect(await openBarcodeCameraStream()).toBe(fakeStream);
            expect(getUserMedia).toHaveBeenCalledTimes(2);
            expect(getUserMedia).toHaveBeenLastCalledWith({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
            });
        });

        it('does not retry on NotAllowedError and throws when mediaDevices is missing', async () => {
            const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
            const getUserMedia = vi.fn().mockRejectedValue(denied);
            Object.defineProperty(navigator, 'mediaDevices', {
                value: { getUserMedia },
                configurable: true,
            });

            await expect(openBarcodeCameraStream()).rejects.toBe(denied);
            expect(getUserMedia).toHaveBeenCalledTimes(1);

            Object.defineProperty(navigator, 'mediaDevices', {
                value: undefined,
                configurable: true,
            });
            await expect(openBarcodeCameraStream()).rejects.toThrow(/Camera unavailable/i);
        });
    });

    describe('zoom helpers', () => {
        it('computes clamped and step-snapped base/closeup zoom values', () => {
            const track = {
                getCapabilities: () => ({ zoom: { min: 1, max: 5, step: 0.25 } }),
            } as unknown as MediaStreamTrack;
            expect(getCameraZoomCapability(track)).toEqual({
                min: 1,
                max: 5,
                step: 0.25,
                baseZoom: 1,
                closeupZoom: 2,
            });

            const limitedTrack = {
                getCapabilities: () => ({ zoom: { min: 1, max: 1.7, step: 0.2 } }),
            } as unknown as MediaStreamTrack;
            expect(getCameraZoomCapability(limitedTrack)).toEqual({
                min: 1,
                max: 1.7,
                step: 0.2,
                baseZoom: 1,
                closeupZoom: 1.6,
            });

            expect(formatZoomLabel(2)).toBe('2×');
            expect(formatZoomLabel(1.6)).toBe('1.6×');
        });

        it('returns null for unsupported, too-narrow, or throwing zoom capabilities', () => {
            expect(getCameraZoomCapability(null)).toBeNull();
            expect(getCameraZoomCapability({ getCapabilities: () => ({}) } as unknown as MediaStreamTrack)).toBeNull();
            expect(
                getCameraZoomCapability({
                    getCapabilities: () => ({ zoom: { min: 1, max: 1.1 } }),
                } as unknown as MediaStreamTrack),
            ).toBeNull();
            expect(
                getCameraZoomCapability({
                    getCapabilities: () => {
                        throw new Error('unsupported');
                    },
                } as unknown as MediaStreamTrack),
            ).toBeNull();
        });

        it('applies zoom constraints safely', async () => {
            const applyConstraints = vi.fn().mockResolvedValue(undefined);
            const track = { applyConstraints } as unknown as MediaStreamTrack;
            expect(await setTrackZoom(track, 2)).toBe(true);
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 2 }] });

            applyConstraints.mockRejectedValueOnce(new Error('rejected'));
            expect(await setTrackZoom(track, 3)).toBe(false);
            expect(await setTrackZoom(null, 2)).toBe(false);
        });
    });

    describe('autofocus helpers', () => {
        it('enables continuous autofocus only when supported', async () => {
            const applyConstraints = vi.fn().mockResolvedValue(undefined);
            const track = {
                getCapabilities: () => ({ focusMode: ['manual', 'continuous'] }),
                applyConstraints,
            } as unknown as MediaStreamTrack;

            expect(canTapToFocus(track)).toBe(true);
            expect(await enableContinuousAutofocus(track)).toBe(true);
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] });

            const noFocusTrack = {
                getCapabilities: () => ({ focusMode: ['manual'] }),
                applyConstraints,
            } as unknown as MediaStreamTrack;
            expect(canTapToFocus(noFocusTrack)).toBe(false);
            expect(await enableContinuousAutofocus(noFocusTrack)).toBe(false);
        });

        it('triggers single-shot focus with clamped pointsOfInterest and restores continuous mode', async () => {
            const applyConstraints = vi.fn().mockResolvedValue(undefined);
            const track = {
                getCapabilities: () => ({
                    focusMode: ['single-shot', 'continuous'],
                    pointsOfInterest: true,
                }),
                applyConstraints,
            } as unknown as MediaStreamTrack;

            expect(await triggerTapFocus(track, 1.4, -0.2)).toBe(true);
            expect(applyConstraints).toHaveBeenNthCalledWith(1, {
                advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: 1, y: 0 }] }],
            });
            expect(applyConstraints).toHaveBeenNthCalledWith(2, {
                advanced: [{ focusMode: 'continuous' }],
            });
        });

        it('supports continuous-only focus and swallows constraint errors', async () => {
            const applyConstraints = vi.fn().mockResolvedValue(undefined);
            const track = {
                getCapabilities: () => ({ focusMode: ['continuous'] }),
                applyConstraints,
            } as unknown as MediaStreamTrack;
            expect(await triggerTapFocus(track, 0.5, 0.5)).toBe(true);
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] });

            applyConstraints.mockRejectedValueOnce(new Error('nope'));
            expect(await triggerTapFocus(track, 0.5, 0.5)).toBe(false);
        });
    });

    describe('computeBarcodeCropRect', () => {
        it('crops the centered horizontal band for a 1080p landscape stream', () => {
            const crop = computeBarcodeCropRect(1920, 1080, 320, 180);
            expect(crop).toEqual({ sx: 0, sy: 248, sw: 1920, sh: 584, dw: 1280, dh: 389 });
        });

        it('preserves horizontal quiet zones on portrait streams and the 480x240 CT stream', () => {
            const portrait = computeBarcodeCropRect(1080, 1920, 320, 180);
            expect(portrait.sx).toBe(0);
            expect(portrait.sw).toBe(1080);
            expect(portrait.sy).toBeGreaterThan(600);
            expect(portrait.sy + portrait.sh).toBeLessThan(1300);

            const synthetic = computeBarcodeCropRect(480, 240, 320, 180);
            expect(synthetic.sx).toBeLessThan(48);
            expect(synthetic.sx + synthetic.sw).toBeGreaterThan(432);
            expect(synthetic.sy).toBeGreaterThanOrEqual(45);
            expect(synthetic.sy + synthetic.sh).toBeLessThanOrEqual(195);
            expect(synthetic.dw).toBe(synthetic.sw);
            expect(synthetic.dh).toBe(synthetic.sh);
        });

        it('falls back to the full frame when display dimensions are zero', () => {
            expect(computeBarcodeCropRect(640, 480, 0, 0)).toEqual({
                sx: 0,
                sy: 110,
                sw: 640,
                sh: 260,
                dw: 640,
                dh: 260,
            });
        });
    });

    describe('createBarcodeConfirmer', () => {
        it('requires two matching reads within the time window and ignores stray misreads', () => {
            const confirmer = createBarcodeConfirmer(2, 700);
            expect(confirmer.push('123456', 1000)).toBeNull();
            expect(confirmer.hasPending(1100)).toBe(true);
            expect(confirmer.push('123457', 1100)).toBeNull();
            expect(confirmer.push(' 123457 ', 1300)).toBe('123457');
            expect(confirmer.hasPending(1350)).toBe(false);
        });

        it('expires an older candidate after the time window elapses', () => {
            const confirmer = createBarcodeConfirmer(2, 500);
            expect(confirmer.push('000111', 1000)).toBeNull();
            expect(confirmer.hasPending(1600)).toBe(false);
            expect(confirmer.push('000111', 1600)).toBeNull();
            expect(confirmer.push('000111', 1900)).toBe('000111');
        });
    });
});
