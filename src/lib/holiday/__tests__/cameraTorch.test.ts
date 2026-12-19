import { describe, it, expect, vi } from 'vitest';
import { findTorchTrack, setTrackTorch } from '../cameraTorch';

describe('cameraTorch', () => {
    describe('findTorchTrack', () => {
        it('returns the first video track reporting torch capability true', () => {
            const nonTorchTrack = {
                getCapabilities: vi.fn(() => ({ torch: false })),
            };
            const torchTrack = {
                getCapabilities: vi.fn(() => ({ torch: true })),
            };
            const stream = {
                getVideoTracks: () => [nonTorchTrack, torchTrack],
            } as unknown as MediaStream;

            expect(findTorchTrack(stream)).toBe(torchTrack);
        });

        it('returns null when torch is false, missing, throws, or stream is empty', () => {
            const falseTorch = {
                getCapabilities: vi.fn(() => ({ torch: false })),
            };
            const missingCaps = {};
            const throwingCaps = {
                getCapabilities: vi.fn(() => {
                    throw new Error('unsupported');
                }),
            };

            expect(findTorchTrack(null)).toBeNull();
            expect(findTorchTrack(undefined)).toBeNull();
            expect(findTorchTrack({} as MediaStream)).toBeNull();
            expect(findTorchTrack({ getVideoTracks: () => [] } as unknown as MediaStream)).toBeNull();
            expect(
                findTorchTrack({
                    getVideoTracks: () => [falseTorch, missingCaps, throwingCaps],
                } as unknown as MediaStream)
            ).toBeNull();
        });
    });

    describe('setTrackTorch', () => {
        it('applies torch constraint for both on and off', async () => {
            const applyConstraints = vi.fn().mockResolvedValue(undefined);
            const track = { applyConstraints } as unknown as MediaStreamTrack;

            expect(await setTrackTorch(track, true)).toBe(true);
            expect(applyConstraints).toHaveBeenCalledWith({
                advanced: [{ torch: true }],
            });

            expect(await setTrackTorch(track, false)).toBe(true);
            expect(applyConstraints).toHaveBeenLastCalledWith({
                advanced: [{ torch: false }],
            });
        });

        it('returns false when applyConstraints is missing or rejects', async () => {
            expect(await setTrackTorch({} as MediaStreamTrack, true)).toBe(false);

            const failingTrack = {
                applyConstraints: vi.fn().mockRejectedValue(new Error('not supported')),
            } as unknown as MediaStreamTrack;
            expect(await setTrackTorch(failingTrack, true)).toBe(false);
        });
    });
});
