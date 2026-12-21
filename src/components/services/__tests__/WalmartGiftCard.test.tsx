import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WalmartGiftCardBadge } from '../WalmartGiftCardBadge';
import { WalmartGiftCardModal } from '../WalmartGiftCardModal';
import { WalmartGiftCardReportModal } from '../WalmartGiftCardReportModal';
import { useShowerGiftCardsStore } from '@/stores/useShowerGiftCardsStore';

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

describe('WalmartGiftCardBadge', () => {
    it('renders pending Walmart badge when no card is issued', () => {
        const onClick = vi.fn();
        render(<WalmartGiftCardBadge onClick={onClick} />);
        const btn = screen.getByTestId('walmart-gc-pending-badge');
        expect(btn).toHaveTextContent('$25 GC pending');
        fireEvent.click(btn);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('renders issued badge with staff tooltip when card exists', () => {
        const onClick = vi.fn();
        render(
            <WalmartGiftCardBadge
                onClick={onClick}
                card={{
                    id: 'gc-1',
                    guestId: 'g-1',
                    showerReservationId: null,
                    season: '2026-2027',
                    brand: 'walmart',
                    amount: 25,
                    last4: '4321',
                    handedOutBy: 'Priscilla',
                    issuedAt: '2026-12-21T18:00:00Z',
                }}
            />,
        );
        const badge = screen.getByTestId('walmart-gc-issued-badge');
        expect(badge).toHaveTextContent('GC Given');
        expect(badge).toHaveAttribute('title', expect.stringContaining('Priscilla'));
        fireEvent.click(badge);
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});

describe('WalmartGiftCardModal', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        useShowerGiftCardsStore.setState({
            season: '2026-2027',
            limit: 30,
            records: [],
            byGuestId: {},
            isLoading: false,
            isLoaded: true,
            error: null,
        });
    });

    it('defaults staff selection to Isabelle and submits selected staff + code', async () => {
        const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
            new Response(
                JSON.stringify({
                    record: {
                        id: 'gc-1',
                        guestId: '11111111-1111-4111-8111-111111111111',
                        showerReservationId: 'sr-1',
                        season: '2026-2027',
                        brand: 'walmart',
                        amount: 25,
                        last4: '5678',
                        handedOutBy: 'Araceli',
                        issuedAt: '2026-12-21T18:00:00Z',
                    },
                }),
                { status: 201, headers: { 'Content-Type': 'application/json' } },
            ),
        );
        const onClose = vi.fn();

        render(
            <WalmartGiftCardModal
                isOpen={true}
                onClose={onClose}
                guestId="11111111-1111-4111-8111-111111111111"
                guestName="Alex Rivera"
                showerReservationId="sr-1"
            />,
        );

        expect(screen.getByRole('radio', { name: 'Isabelle' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('radio', { name: 'Araceli' })).toHaveAttribute('aria-checked', 'false');
        expect(screen.getByRole('radio', { name: 'Priscilla' })).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(screen.getByRole('radio', { name: 'Araceli' }));
        fireEvent.change(screen.getByLabelText(/QR \/ Card Code/i), { target: { value: '87458600005678' } });
        fireEvent.click(screen.getByRole('button', { name: /Issue \$25 Card/i }));

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        const sentBody = JSON.parse((fetchMock.mock.calls[0][1]?.body as string) || '{}');
        expect(sentBody.handedOutBy).toBe('Araceli');
        expect(sentBody.serial).toBe('87458600005678');
        expect(useShowerGiftCardsStore.getState().byGuestId['11111111-1111-4111-8111-111111111111'].handedOutBy).toBe('Araceli');
    });

    it('shows duplicate conflict error inline when API returns 409', async () => {
        vi.spyOn(global, 'fetch').mockResolvedValue(
            new Response(
                JSON.stringify({ error: 'This guest has already received a Walmart $25 gift card this season.' }),
                { status: 409, headers: { 'Content-Type': 'application/json' } },
            ),
        );

        render(
            <WalmartGiftCardModal
                isOpen={true}
                onClose={vi.fn()}
                guestId="11111111-1111-4111-8111-111111111111"
                guestName="Alex Rivera"
            />,
        );

        fireEvent.change(screen.getByLabelText(/QR \/ Card Code/i), { target: { value: '87458600005678' } });
        fireEvent.click(screen.getByRole('button', { name: /Issue \$25 Card/i }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/already received/i);
    });

    it('shows issued details and lets staff undo an issued gift card', async () => {
        const guestId = '11111111-1111-4111-8111-111111111111';
        const record = {
            id: 'gc-1',
            guestId,
            showerReservationId: 'sr-1',
            season: '2026-2027',
            brand: 'walmart' as const,
            amount: 25 as const,
            last4: '5678',
            handedOutBy: 'Priscilla' as const,
            issuedAt: '2026-12-21T18:00:00Z',
        };
        useShowerGiftCardsStore.setState({
            season: '2026-2027',
            records: [record],
            byGuestId: { [guestId]: record },
            isLoading: false,
            isLoaded: true,
            error: null,
        });
        const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
            new Response(JSON.stringify({ deleted: true }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            }),
        );
        const onClose = vi.fn();

        render(
            <WalmartGiftCardModal
                isOpen={true}
                onClose={onClose}
                guestId={guestId}
                guestName="Alex Rivera"
            />,
        );

        expect(screen.getByText('$25 Walmart Gift Card Issued')).toBeInTheDocument();
        expect(screen.getByText('Priscilla')).toBeInTheDocument();
        expect(screen.getByText('••••5678')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Undo Gift Card/i }));
        fireEvent.click(screen.getByRole('button', { name: /Confirm Undo/i }));

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(fetchMock).toHaveBeenCalledWith(
            `/api/showers/gift-cards/${guestId}?season=2026-2027`,
            { method: 'DELETE' },
        );
        expect(useShowerGiftCardsStore.getState().byGuestId[guestId]).toBeUndefined();
    });

    it('blocks issuing when all 30 seasonal cards are already handed out', () => {
        const records = Array.from({ length: 30 }, (_, i) => ({
            id: `gc-${i}`,
            guestId: `g-${i}`,
            showerReservationId: null,
            season: '2026-2027',
            brand: 'walmart' as const,
            amount: 25 as const,
            last4: String(1000 + i),
            handedOutBy: 'Isabelle' as const,
            issuedAt: '2026-12-21T18:00:00Z',
        }));
        useShowerGiftCardsStore.setState({
            season: '2026-2027',
            limit: 30,
            records,
            byGuestId: {},
            isLoading: false,
            isLoaded: true,
            error: null,
        });

        render(
            <WalmartGiftCardModal
                isOpen={true}
                onClose={vi.fn()}
                guestId="new-guest"
                guestName="New Guest"
            />,
        );

        expect(screen.getByText(/0 of 30 left/i)).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(/All 30 Walmart \$25 gift cards/i);
        fireEvent.change(screen.getByLabelText(/QR \/ Card Code/i), { target: { value: '87458600009999' } });
        expect(screen.getByRole('button', { name: /Issue \$25 Card/i })).toBeDisabled();
    });

    it('strips whitespace from pasted or typed card codes', () => {
        render(
            <WalmartGiftCardModal
                isOpen={true}
                onClose={vi.fn()}
                guestId="g-space"
                guestName="Alex Rivera"
            />,
        );

        const input = screen.getByLabelText(/QR \/ Card Code/i);
        fireEvent.change(input, { target: { value: '8745 8600 0012 3456' } });
        expect(input).toHaveValue('8745860000123456');
    });

    it('enables zoom, tap-to-focus, torch, and filters BarcodeDetector formats when scanning', async () => {
        const applyConstraints = vi.fn().mockResolvedValue(undefined);
        const stopTrack = vi.fn();
        const track = {
            stop: stopTrack,
            getCapabilities: () => ({
                zoom: { min: 1, max: 3, step: 0.5 },
                focusMode: ['continuous', 'single-shot'],
                pointsOfInterest: true,
                torch: true,
            }),
            applyConstraints,
        };
        const stream = {
            getTracks: () => [track],
            getVideoTracks: () => [track],
        } as unknown as MediaStream;

        const originalMediaDevices = navigator.mediaDevices;
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
        });
        const originalPlay = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
        const originalDetector = (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
        const detectFormatsSpy = vi.fn();
        class FakeBarcodeDetector {
            static async getSupportedFormats() {
                return ['qr_code', 'code_128'];
            }
            constructor(opts: { formats: string[] }) {
                detectFormatsSpy(opts.formats);
            }
            async detect() {
                return [];
            }
        }
        (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector = FakeBarcodeDetector;

        try {
            render(
                <WalmartGiftCardModal
                    isOpen={true}
                    onClose={vi.fn()}
                    guestId="g-scan"
                    guestName="Alex Rivera"
                />,
            );

            fireEvent.click(screen.getByRole('button', { name: /Scan QR \/ Barcode/i }));

            expect(await screen.findByRole('button', { name: /Switch to 1× zoom/i })).toHaveAttribute('aria-pressed', 'true');
            expect(screen.getByRole('button', { name: /Tap to focus camera/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Turn on flashlight/i })).toBeInTheDocument();
            expect(screen.getByText(/Hold card 6–8 in away/i)).toBeInTheDocument();
            expect(detectFormatsSpy).toHaveBeenCalledWith(['qr_code', 'code_128']);
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 2 }] });

            fireEvent.click(screen.getByRole('button', { name: /Turn on flashlight/i }));
            await waitFor(() => expect(screen.getByRole('button', { name: /Turn off flashlight/i })).toHaveAttribute('aria-pressed', 'true'));

            fireEvent.click(screen.getByRole('button', { name: /Close camera/i }));
            expect(stopTrack).toHaveBeenCalled();
        } finally {
            Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: originalMediaDevices });
            HTMLMediaElement.prototype.play = originalPlay;
            (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector = originalDetector;
        }
    });
});

describe('WalmartGiftCardReportModal', () => {
    it('loads report rows with totals and offers CSV download and printing', async () => {
        vi.spyOn(global, 'fetch').mockResolvedValue(
            new Response(
                JSON.stringify({
                    season: '2026-2027',
                    limit: 30,
                    issuedCount: 2,
                    remainingCount: 28,
                    totalAmount: 50,
                    byStaff: {
                        Araceli: { count: 1, amount: 25 },
                        Isabelle: { count: 1, amount: 25 },
                        Priscilla: { count: 0, amount: 0 },
                    },
                    rows: [
                        {
                            index: 1,
                            id: 'gc-1',
                            guestId: 'g-1',
                            guestExternalId: 'G101',
                            guestName: 'Alex Rivera',
                            serial: '874586-0001-0001',
                            amount: 25,
                            handedOutBy: 'Isabelle',
                            recordedBy: 'staff@test.org',
                            issuedAt: '2026-12-21T18:00:00Z',
                        },
                        {
                            index: 2,
                            id: 'gc-2',
                            guestId: 'g-2',
                            guestExternalId: 'G102',
                            guestName: 'Jamie Lee',
                            serial: '874586-0001-0002',
                            amount: 25,
                            handedOutBy: 'Araceli',
                            recordedBy: 'admin@test.org',
                            issuedAt: '2026-12-21T18:05:00Z',
                        },
                    ],
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
        );

        render(<WalmartGiftCardReportModal isOpen={true} onClose={vi.fn()} season="2026-2027" />);

        expect(await screen.findByText('874586-0001-0001')).toBeInTheDocument();
        expect(screen.getByText('Alex Rivera')).toBeInTheDocument();
        expect(screen.getByText('2 / 30')).toBeInTheDocument();
        expect(screen.getByText('28')).toBeInTheDocument();
        expect(screen.getByText(/Totals \(2 of 30 issued · 28 left\)/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Download CSV/i })).toBeEnabled();
        expect(screen.getByRole('button', { name: /Print Report/i })).toBeEnabled();
    });
});
