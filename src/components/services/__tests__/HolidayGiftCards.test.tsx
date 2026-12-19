import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CardNumberFields } from '../HolidayGiftCards';

const mockDecodeFromConstraints = vi.fn();
const mockStop = vi.fn();

vi.mock('@zxing/browser', () => ({
    BrowserMultiFormatOneDReader: class {
        decodeFromConstraints = mockDecodeFromConstraints;
    },
}));

describe('CardNumberFields camera flashlight toggle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockStop.mockReset();
    });

    it('shows flashlight toggle when torch is supported, toggles on/off, and turns off on close', async () => {
        const applyConstraints = vi.fn().mockResolvedValue(undefined);
        const videoTrack = {
            getCapabilities: () => ({ torch: true }),
            applyConstraints,
            stop: vi.fn(),
        };
        const fakeStream = {
            getVideoTracks: () => [videoTrack],
            getTracks: () => [videoTrack],
        } as unknown as MediaStream;

        mockDecodeFromConstraints.mockImplementation(async (_constraints: unknown, videoEl: HTMLVideoElement) => {
            Object.defineProperty(videoEl, 'srcObject', {
                value: fakeStream,
                configurable: true,
            });
            return { stop: mockStop };
        });

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));

        const torchBtn = await screen.findByRole('button', { name: 'Turn on flashlight' });
        expect(torchBtn).toHaveAttribute('aria-pressed', 'false');
        expect(torchBtn).toHaveTextContent('Flashlight');

        fireEvent.click(torchBtn);
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
            expect(screen.getByRole('button', { name: 'Turn off flashlight' })).toHaveAttribute('aria-pressed', 'true');
            expect(screen.getByRole('button', { name: 'Turn off flashlight' })).toHaveTextContent('Flashlight On');
        });

        fireEvent.click(screen.getByRole('button', { name: 'Turn off flashlight' }));
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] });
            expect(screen.getByRole('button', { name: 'Turn on flashlight' })).toHaveAttribute('aria-pressed', 'false');
        });

        fireEvent.click(screen.getByRole('button', { name: 'Turn on flashlight' }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Turn off flashlight' })).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] });
            expect(mockStop).toHaveBeenCalled();
        });
    });

    it('hides flashlight toggle when torch is not supported', async () => {
        const videoTrack = {
            getCapabilities: () => ({ torch: false }),
            applyConstraints: vi.fn(),
            stop: vi.fn(),
        };
        const fakeStream = {
            getVideoTracks: () => [videoTrack],
            getTracks: () => [videoTrack],
        } as unknown as MediaStream;

        mockDecodeFromConstraints.mockImplementation(async (_constraints: unknown, videoEl: HTMLVideoElement) => {
            Object.defineProperty(videoEl, 'srcObject', {
                value: fakeStream,
                configurable: true,
            });
            return { stop: mockStop };
        });

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));

        await waitFor(() => expect(mockDecodeFromConstraints).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /flashlight/i })).toBeNull();
        expect(screen.getByRole('button', { name: 'Close camera' })).toBeInTheDocument();
    });
});
