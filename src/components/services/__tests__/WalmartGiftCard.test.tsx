import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WalmartGiftCardBadge } from '../WalmartGiftCardBadge';
import { WalmartGiftCardModal } from '../WalmartGiftCardModal';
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
});
