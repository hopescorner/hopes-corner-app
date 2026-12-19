export type TorchCapableTrack = MediaStreamTrack & {
    getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean };
};

export function findTorchTrack(stream: MediaStream | null | undefined): TorchCapableTrack | null {
    const tracks = stream?.getVideoTracks?.() ?? [];
    for (const track of tracks) {
        const candidate = track as TorchCapableTrack;
        try {
            const capabilities = candidate.getCapabilities?.() as
                | (MediaTrackCapabilities & { torch?: boolean })
                | undefined;
            if (capabilities && Boolean(capabilities.torch)) {
                return candidate;
            }
        } catch {
            // Browser does not support reading track capabilities
        }
    }
    return null;
}

export async function setTrackTorch(track: MediaStreamTrack, enabled: boolean): Promise<boolean> {
    if (typeof track.applyConstraints !== 'function') return false;
    try {
        await track.applyConstraints({
            advanced: [{ torch: enabled } as MediaTrackConstraintSet],
        });
        return true;
    } catch {
        return false;
    }
}
