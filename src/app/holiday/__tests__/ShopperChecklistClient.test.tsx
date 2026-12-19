import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import ShopperChecklistClient from '../shopper/ShopperChecklistClient';
import { HolidayShopperPayload } from '@/lib/holiday/shopperToken';

describe('ShopperChecklistClient', () => {
    const mockData: HolidayShopperPayload = {
        v: 1,
        ticketNumber: 104,
        timeSlot: '10:00 AM - 10:20 AM',
        children: [
            { id: 'child-1', age: 3, ageGroup: 'toddler', gender: 'girl' },
            { id: 'child-2', age: 8, ageGroup: 'child' },
            { id: 'child-3', age: 18, ageGroup: 'teen_16_18' },
        ],
        iat: 123456789,
    };

    beforeEach(() => {
        localStorage.clear();
    });

    it('renders ticket number, arrival time slot, and non-PII checklist items', () => {
        render(<ShopperChecklistClient data={mockData} />);

        expect(screen.getByText('#104')).toBeDefined();
        expect(screen.getByText('3 children')).toBeInTheDocument();
        expect(screen.getByText('11 toys · 1 gift card left')).toBeInTheDocument();
        expect(screen.getByText('10:00 AM - 10:20 AM')).toBeDefined();
        expect(screen.getByText(/Volunteer Shopper/i)).toBeDefined();

        expect(screen.getByText('Child 1')).toBeDefined();
        expect(screen.getByText('Child 2')).toBeDefined();
        expect(screen.getByText('Child 3')).toBeDefined();

        expect(screen.getByText(/Age 3/i)).toBeDefined();
        expect(screen.getByText(/Age 8/i)).toBeDefined();
        expect(screen.getByText(/Age 18/i)).toBeDefined();

        expect(screen.getByText('Toddler (2-4)')).toBeDefined();
        expect(screen.getByText('Child (5-12)')).toBeDefined();
        expect(screen.getByText('Teen (13-18)')).toBeDefined();

        expect(screen.getByText('Teen Gift Card')).toBeDefined();
        expect(screen.getByLabelText('Gift card collected for Child 3')).toBeDefined();
        expect(screen.queryByText(/no toy gift/i)).toBeNull();

        expect(screen.queryByText(/Carlos/i)).toBeNull();
        expect(screen.queryByText(/Ramirez/i)).toBeNull();
        expect(screen.queryByText(/650-/i)).toBeNull();
    });

    it('displays per-child collected/allocated toy quantities', () => {
        const dataWithVariousAges: HolidayShopperPayload = {
            v: 1,
            ticketNumber: 200,
            timeSlot: '09:00 AM - 09:20 AM',
            children: [
                { id: 'c-infant', age: 1, ageGroup: 'infant' },
                { id: 'c-toddler', age: 3, ageGroup: 'toddler' },
                { id: 'c-child', age: 8, ageGroup: 'child' },
                { id: 'c-teen13', age: 13, ageGroup: 'teen_13' },
                { id: 'c-teen16', age: 16, ageGroup: 'teen_16_18' },
            ],
            iat: 1,
        };

        render(<ShopperChecklistClient data={dataWithVariousAges} />);

        // Infant (0-1): 0/2 toys
        expect(screen.getByText('0/2 toys')).toBeDefined();
        // Toddler (2-4) and child (5-12): 0/4 toys each — two cards show "0/4 toys"
        expect(screen.getAllByText('0/4 toys')).toHaveLength(2);
        // Teens 13-18 both start at 0/3 toys
        expect(screen.getAllByText('0/3 toys')).toHaveLength(2);
        // All teen cards use the unified age category label
        expect(screen.getAllByText('Teen (13-18)')).toHaveLength(2);
        // Gift cards apply only to ages 14-18
        expect(screen.queryByLabelText('Gift card collected for Child 4')).toBeNull();
        expect(screen.getByLabelText('Gift card collected for Child 5')).toBeDefined();
        expect(screen.getAllByText('Teen Gift Card')).toHaveLength(1);
    });

    it('tracks per-child toy progress and teen gift card completion', () => {
        render(<ShopperChecklistClient data={mockData} />);

        expect(screen.getByText('0 of 3 done')).toBeDefined();
        expect(screen.getAllByText('0/4 toys')).toHaveLength(2);

        const increaseChild1 = screen.getByRole('button', { name: 'Increase toys for Child 1' });
        for (let i = 0; i < 4; i += 1) {
            fireEvent.click(increaseChild1);
        }

        expect(screen.getByText('1 of 3 done')).toBeDefined();

        const increaseChild2 = screen.getByRole('button', { name: 'Increase toys for Child 2' });
        for (let i = 0; i < 4; i += 1) {
            fireEvent.click(increaseChild2);
        }

        expect(screen.getByText('2 of 3 done')).toBeDefined();

        const increaseChild3 = screen.getByRole('button', { name: 'Increase toys for Child 3' });
        for (let i = 0; i < 3; i += 1) {
            fireEvent.click(increaseChild3);
        }

        expect(screen.getByText('1 gift card left')).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '11');
        // Teen child still requires gift card checkbox to be complete
        expect(screen.getByText('2 of 3 done')).toBeDefined();

        const giftCardCheckbox = screen.getByLabelText('Gift card collected for Child 3');
        fireEvent.click(giftCardCheckbox);

        expect(screen.getByText('3 of 3 done')).toBeDefined();
        expect(screen.getByTestId('shopper-complete-card')).toBeDefined();
        expect(screen.getByText('All gifts collected')).toBeVisible();
        expect(screen.getByText(/wrapping and checkout/i)).toBeVisible();
    });

    it('counts individual toys, resumes on this device and keeps siblings separate', () => {
        const view = render(<ShopperChecklistClient data={mockData} />);
        fireEvent.click(screen.getByLabelText('Increase toys for Child 2'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
        view.unmount();
        render(<ShopperChecklistClient data={mockData} />);
        expect(screen.getByText('10 toys · 1 gift card left')).toBeInTheDocument();
        expect(screen.getByLabelText('Decrease toys for Child 1')).toBeDisabled();
        fireEvent.click(screen.getByLabelText('Decrease toys for Child 2'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    });

    it('works even when the browser refuses storage', () => {
        vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('Quota exceeded'); });
        render(<ShopperChecklistClient data={{ ...mockData, children: [mockData.children[0]] }} />);
        expect(screen.getByText('1 child')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Increase toys for Child 1'));
        expect(screen.getByText('3 toys left')).toBeInTheDocument();
        expect(screen.getByText(/keep this page open/i)).toBeInTheDocument();
    });

    it('allows resetting the checklist', () => {
        render(<ShopperChecklistClient data={mockData} />);

        const increaseChild1 = screen.getByRole('button', { name: 'Increase toys for Child 1' });
        fireEvent.click(increaseChild1);
        expect(screen.getByText('1/4 toys')).toBeDefined();
        // Child is not complete until all required toys are collected.
        expect(screen.getByText('0 of 3 done')).toBeDefined();

        const resetBtn = screen.getByRole('button', { name: /Reset/i });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        fireEvent.click(resetBtn);
        expect(screen.getByText('1/4 toys')).toBeInTheDocument();
        fireEvent.click(resetBtn);
        confirm.mockRestore();

        expect(screen.getAllByText('0/4 toys')).toHaveLength(2);
        expect(screen.getByText('0 of 3 done')).toBeDefined();
    });

    it('omits guaranteed teen gift cards for waitlist families while keeping toy counts', () => {
        render(
            <ShopperChecklistClient
                data={{
                    ...mockData,
                    ticketNumber: 241,
                    timeSlot: 'Waitlist',
                    children: [{ id: 'w1', age: 16, ageGroup: 'teen_16_18' }],
                }}
            />
        );
        expect(screen.getByText('0/3 toys')).toBeInTheDocument();
        expect(screen.getByText('3 toys left')).toBeInTheDocument();
        expect(screen.queryByText(/Teen Gift Card/i)).toBeNull();
        expect(screen.queryByLabelText(/Gift card collected/i)).toBeNull();
    });
});
