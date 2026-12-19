import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';
import jsQR from 'jsqr';
import {
    HolidayQRScannerModal,
    QR_SCAN_INTERVAL_MS,
    QR_SCAN_MAX_DIMENSION,
} from '../HolidayQRScannerModal';

vi.mock('jsqr', () => ({
    default: vi.fn(),
}));

global.fetch = vi.fn();

describe('HolidayQRScannerModal', () => {
    const mockOnClose = vi.fn();
    const mockOnSelectRegistration = vi.fn();
    const mockOnFastCheckIn = vi.fn();

    const mockVerifiedReg = {
        id: 'reg-scan-1',
        ticketNumber: 77,
        eventYear: 2026,
        parentName: 'Example Parent',
        phone: '650-555-0143',
        city: 'Mountain View',
        housingStatus: 'house_apartment' as const,
        incomeRange: '0_40k' as const,
        timeSlot: '09:40 AM - 10:00 AM',
        language: 'en' as const,
        status: 'registered' as const,
        groceryCards: 1,
        teenCards: 1,
        children: [{ id: 'c1', name: 'Kid A', age: 14, ageGroup: 'teen_14' as const }],
        createdAt: '2026-11-01T12:00:00Z',
        updatedAt: '2026-11-01T12:00:00Z',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mockOnFastCheckIn.mockResolvedValue({ ...mockVerifiedReg, status: 'checked_in' });
    });

    afterEach(() => {
        vi.useRealTimers();
        delete (window as any).BarcodeDetector;
    });

    it('does not render when isOpen is false', () => {
        const { container } = render(
            <HolidayQRScannerModal
                isOpen={false}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );
        expect(container.firstChild).toBeNull();
    });

    it('renders scanner modal and manual input when isOpen is true', () => {
        render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        expect(screen.getByText('Scan Ticket QR Code')).toBeDefined();
        expect(screen.getByPlaceholderText(/Scan with USB reader or paste token\.\.\./i)).toBeDefined();
    });

    it('allows verifying a token manually and displays verified ticket details', async () => {
        (global.fetch as any).mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                success: true,
                verified: true,
                registration: mockVerifiedReg,
            }),
        });

        render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        const input = screen.getByPlaceholderText(/Scan with USB reader or paste token\.\.\./i);
        fireEvent.change(input, { target: { value: 'HCT1.payload.signature' } });

        const verifyBtn = screen.getByRole('button', { name: 'Verify' });
        fireEvent.click(verifyBtn);

        await waitFor(() => {
            expect(screen.getByText('Verified Official Ticket')).toBeDefined();
            expect(screen.getByText('#77')).toBeDefined();
            expect(screen.getByText('Example Parent')).toBeDefined();
            expect(screen.getByText(/Complete Check-In/i)).toBeDefined();
        });

        const completeBtn = screen.getByRole('button', { name: /Complete Check-In/i });
        fireEvent.click(completeBtn);

        expect(mockOnSelectRegistration).toHaveBeenCalledWith(mockVerifiedReg);
        expect(mockOnClose).toHaveBeenCalled();
    });

    it('displays error banner when verification fails or token is tampered', async () => {
        (global.fetch as any).mockResolvedValueOnce({
            ok: false,
            json: async () => ({
                success: false,
                error: 'Invalid signature - token has been tampered with',
            }),
        });

        render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        const input = screen.getByPlaceholderText(/Scan with USB reader or paste token\.\.\./i);
        fireEvent.change(input, { target: { value: 'HCT1.tampered.signature' } });

        const verifyBtn = screen.getByRole('button', { name: 'Verify' });
        fireEvent.click(verifyBtn);

        await waitFor(() => {
            expect(screen.getByText(/Couldn’t confirm ticket status/i)).toBeDefined();
            expect(screen.getByText(/tampered/i)).toBeDefined();
        });
    });

    it('triggers fast check-in automatically when auto check-in checkbox is enabled', async () => {
        (global.fetch as any).mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                success: true,
                verified: true,
                registration: mockVerifiedReg,
            }),
        });

        render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
                onFastCheckIn={mockOnFastCheckIn}
            />
        );

        // Check auto check-in checkbox
        const checkbox = screen.getByLabelText(/Auto Check-In/i);
        fireEvent.click(checkbox);

        const input = screen.getByPlaceholderText(/Scan with USB reader or paste token\.\.\./i);
        fireEvent.change(input, { target: { value: 'HCT1.fast.signature' } });

        const verifyBtn = screen.getByRole('button', { name: 'Verify' });
        fireEvent.click(verifyBtn);

        await waitFor(() => {
            expect(mockOnFastCheckIn).toHaveBeenCalledWith(mockVerifiedReg);
            expect(screen.getByText('Checked In')).toBeVisible();
            expect(screen.queryByText('Complete Check-In')).toBeNull();
        });
    });

    it('opens card entry with the new version after fast check-in', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ success: true, registration: mockVerifiedReg }));
        const checkedIn = { ...mockVerifiedReg, status: 'checked_in', updatedAt: '2026-12-20T18:00:00Z' };
        mockOnFastCheckIn.mockResolvedValueOnce(checkedIn);
        render(<HolidayQRScannerModal isOpen onClose={mockOnClose} onSelectRegistration={mockOnSelectRegistration}
            onFastCheckIn={mockOnFastCheckIn} />);
        fireEvent.click(screen.getByLabelText(/Auto Check-In/i));
        fireEvent.change(screen.getByPlaceholderText(/Scan with USB reader/i), { target: { value: 'HCT1.fast.signature' } });
        fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Record cards' }));
        expect(mockOnSelectRegistration).toHaveBeenCalledWith(checkedIn);
    });

    it('does not check in a late verification after the scanner closes', async () => {
        let finish!: (value: Response) => void;
        vi.mocked(global.fetch).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        const props = { onClose: mockOnClose, onSelectRegistration: mockOnSelectRegistration, onFastCheckIn: mockOnFastCheckIn };
        const view = render(<HolidayQRScannerModal isOpen {...props} />);
        fireEvent.click(screen.getByLabelText('Auto Check-In'));
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'HCT1.late.signature' } });
        fireEvent.click(screen.getByText('Verify'));
        view.rerender(<HolidayQRScannerModal isOpen={false} {...props} />);
        await act(async () => finish(Response.json({ success: true, registration: mockVerifiedReg })));
        expect(mockOnFastCheckIn).not.toHaveBeenCalled();
    });

    it('keeps a failed auto check-in out of the success state', async () => {
        mockOnFastCheckIn.mockResolvedValueOnce(false);
        vi.mocked(global.fetch).mockResolvedValueOnce(Response.json({ success: true, registration: mockVerifiedReg }));
        render(<HolidayQRScannerModal isOpen onClose={mockOnClose}
            onSelectRegistration={mockOnSelectRegistration} onFastCheckIn={mockOnFastCheckIn} />);
        fireEvent.click(screen.getByLabelText('Auto Check-In'));
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'HCT1.failed.signature' } });
        fireEvent.click(screen.getByText('Verify'));
        expect(await screen.findByText(/Could not confirm check-in/)).toBeVisible();
        expect(screen.queryByText('Verified Official Ticket')).toBeNull();
    });

    it('reuses a single BarcodeDetector directly on the video element and throttles scan cadence', async () => {
        vi.useFakeTimers();
        const stopTrack = vi.fn();
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
                getUserMedia: vi.fn().mockResolvedValue({
                    getTracks: () => [{ stop: stopTrack }],
                }),
            },
        });

        const detectSpy = vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ rawValue: 'HCT1.native.sig' }]);
        const detectorCtorSpy = vi.fn().mockImplementation(function (this: any) {
            this.detect = detectSpy;
        });
        (window as any).BarcodeDetector = detectorCtorSpy;

        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            return window.setTimeout(() => cb(performance.now()), 0) as unknown as number;
        });

        (global.fetch as any).mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                success: true,
                verified: true,
                registration: mockVerifiedReg,
            }),
        });

        const { container } = render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        const video = container.querySelector('video') as HTMLVideoElement;
        Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(video, 'HAVE_ENOUGH_DATA', { value: 4, configurable: true });
        Object.defineProperty(video, 'videoWidth', { value: 1280, configurable: true });
        Object.defineProperty(video, 'videoHeight', { value: 720, configurable: true });

        // Flush getUserMedia + play + initial scan frame
        await act(async () => {
            await vi.advanceTimersByTimeAsync(10);
        });

        expect(detectorCtorSpy).toHaveBeenCalledTimes(1);
        expect(detectSpy).toHaveBeenCalledTimes(1);
        expect(detectSpy).toHaveBeenCalledWith(video);
        expect(getContextSpy).not.toHaveBeenCalled();

        // Still throttled before QR_SCAN_INTERVAL_MS elapses
        await act(async () => {
            await vi.advanceTimersByTimeAsync(QR_SCAN_INTERVAL_MS - 30);
        });
        expect(detectSpy).toHaveBeenCalledTimes(1);

        // Next scan fires once throttle interval passes and stops camera on match
        await act(async () => {
            await vi.advanceTimersByTimeAsync(50);
        });
        expect(detectorCtorSpy).toHaveBeenCalledTimes(1);
        expect(detectSpy).toHaveBeenCalledTimes(2);
        expect(stopTrack).toHaveBeenCalled();
        expect(global.fetch).toHaveBeenCalledWith(
            '/api/holiday/staff/scan-ticket',
            expect.objectContaining({ method: 'POST' })
        );

        playSpy.mockRestore();
        getContextSpy.mockRestore();
        rafSpy.mockRestore();
    });

    it('downscales canvas once without per-frame reallocation in jsQR fallback mode', async () => {
        vi.useFakeTimers();
        const stopTrack = vi.fn();
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
                getUserMedia: vi.fn().mockResolvedValue({
                    getTracks: () => [{ stop: stopTrack }],
                }),
            },
        });
        delete (window as any).BarcodeDetector;

        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        const drawImageSpy = vi.fn();
        const getImageDataSpy = vi.fn((_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
        }));
        const getContextSpy = vi
            .spyOn(HTMLCanvasElement.prototype, 'getContext')
            .mockReturnValue({
                drawImage: drawImageSpy,
                getImageData: getImageDataSpy,
            } as unknown as CanvasRenderingContext2D);
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            return window.setTimeout(() => cb(performance.now()), 0) as unknown as number;
        });

        (jsQR as any)
            .mockReturnValueOnce(null)
            .mockReturnValueOnce({ data: 'HCT1.fallback.sig' });
        (global.fetch as any).mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                success: true,
                verified: true,
                registration: mockVerifiedReg,
            }),
        });

        const { container } = render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        const video = container.querySelector('video') as HTMLVideoElement;
        const canvas = container.querySelector('canvas') as HTMLCanvasElement;
        Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(video, 'HAVE_ENOUGH_DATA', { value: 4, configurable: true });
        Object.defineProperty(video, 'videoWidth', { value: 1280, configurable: true });
        Object.defineProperty(video, 'videoHeight', { value: 720, configurable: true });

        let widthWrites = 0;
        let currentW = 0;
        Object.defineProperty(canvas, 'width', {
            configurable: true,
            get: () => currentW,
            set: (val: number) => {
                widthWrites++;
                currentW = val;
            },
        });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(10);
        });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(QR_SCAN_INTERVAL_MS + 20);
        });

        expect(currentW).toBe(QR_SCAN_MAX_DIMENSION);
        expect(canvas.height).toBe(360);
        // Canvas width written once on first frame, NOT reallocated on frame 2
        expect(widthWrites).toBe(1);
        expect(getContextSpy).toHaveBeenCalledTimes(1);
        expect(drawImageSpy).toHaveBeenCalledWith(video, 0, 0, 640, 360);
        expect(jsQR).toHaveBeenCalledTimes(2);
        expect(stopTrack).toHaveBeenCalled();

        playSpy.mockRestore();
        getContextSpy.mockRestore();
        rafSpy.mockRestore();
    });

    it('shows flashlight toggle when torch is supported, toggles on/off, and turns off on unmount', async () => {
        const applyConstraints = vi.fn().mockResolvedValue(undefined);
        const stopTrack = vi.fn();
        const videoTrack = {
            getCapabilities: () => ({ torch: true }),
            applyConstraints,
            stop: stopTrack,
        };
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
                getUserMedia: vi.fn().mockResolvedValue({
                    getVideoTracks: () => [videoTrack],
                    getTracks: () => [videoTrack],
                }),
            },
        });
        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

        const view = render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        const torchBtn = await screen.findByRole('button', { name: 'Turn on flashlight' });
        expect(torchBtn).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(torchBtn);
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
            expect(screen.getByRole('button', { name: 'Turn off flashlight' })).toHaveAttribute('aria-pressed', 'true');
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

        view.unmount();
        expect(applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] });
        expect(stopTrack).toHaveBeenCalled();

        playSpy.mockRestore();
    });

    it('hides flashlight toggle when camera stream does not support torch', async () => {
        const videoTrack = {
            getCapabilities: () => ({ torch: false }),
            applyConstraints: vi.fn(),
            stop: vi.fn(),
        };
        const getUserMedia = vi.fn().mockResolvedValue({
            getVideoTracks: () => [videoTrack],
            getTracks: () => [videoTrack],
        });
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia },
        });
        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

        render(
            <HolidayQRScannerModal
                isOpen={true}
                onClose={mockOnClose}
                onSelectRegistration={mockOnSelectRegistration}
            />
        );

        await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
        await waitFor(() => expect(playSpy).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /flashlight/i })).toBeNull();

        playSpy.mockRestore();
    });
});
