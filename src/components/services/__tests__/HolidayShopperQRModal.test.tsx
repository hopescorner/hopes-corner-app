import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HolidayShopperQRModal } from '../HolidayShopperQRModal';
import type { HolidayRegistration } from '@/types/holiday';
import { generateShopperQRCodeDataUrl } from '@/lib/holiday/shopperQRCode';

vi.mock('@/lib/holiday/shopperQRCode', () => ({
    generateShopperQRCodeDataUrl: vi.fn(async () => 'data:image/png;base64,AAA'),
}));

const registration = {
    id: 'registration-1', ticketNumber: 42, timeSlot: '09:00', children: [],
} as unknown as HolidayRegistration;

describe('HolidayShopperQRModal', () => {
    it('uses the server-signed token in the shopper link', () => {
        render(<HolidayShopperQRModal isOpen onClose={() => {}} registration={{ ...registration, shopperToken: 'HCS1.server.signature' }} />);
        expect(screen.getByRole('link', { name: 'Open View' })).toHaveAttribute('href', expect.stringContaining('token=HCS1.server.signature'));
    });

    it('clears the last family’s image immediately and keeps link options on QR failure', async () => {
        const view = render(<HolidayShopperQRModal isOpen onClose={() => {}} registration={{ ...registration, shopperToken: 'first' }} />);
        expect(await screen.findByAltText(/Ticket #42/)).toBeVisible();
        vi.mocked(generateShopperQRCodeDataUrl).mockRejectedValueOnce(new Error('QR failed'));
        view.rerender(<HolidayShopperQRModal isOpen onClose={() => {}} registration={{ ...registration, ticketNumber: 43, shopperToken: 'second' }} />);
        expect(screen.queryByRole('img')).toBeNull();
        expect(await screen.findByRole('alert')).toHaveTextContent('QR unavailable');
        expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringContaining('token=second'));
    });

    it('asks staff to reload if the server token is unavailable', () => {
        render(<HolidayShopperQRModal isOpen onClose={() => {}} registration={registration} />);
        expect(screen.getByRole('alert')).toHaveTextContent('Reload registrations');
        expect(screen.queryByRole('link', { name: 'Open View' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Copy Link' })).toBeDisabled();
    });
});
