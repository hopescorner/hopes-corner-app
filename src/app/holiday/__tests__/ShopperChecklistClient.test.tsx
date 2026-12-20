import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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
        expect(screen.getByText('9 toys · 3 gift cards left')).toBeInTheDocument();
        expect(screen.getByText('10:00 AM - 10:20 AM')).toBeDefined();
        expect(screen.getByText(/Volunteer Shopper/i)).toBeDefined();

        expect(screen.getByText('Family Grocery Card')).toBeInTheDocument();
        expect(screen.getByText('1 per family')).toBeInTheDocument();
        expect(screen.getByText('Grocery Gift Card')).toBeInTheDocument();
        expect(screen.getByLabelText('Grocery gift card collected for family')).toBeInTheDocument();

        expect(screen.getByText('Child 1')).toBeDefined();
        expect(screen.getByText('Child 2')).toBeDefined();
        expect(screen.getByText('Child 3')).toBeDefined();

        expect(screen.getByText(/Age 3/i)).toBeDefined();
        expect(screen.getByText(/Age 8/i)).toBeDefined();
        expect(screen.getByText(/Age 18/i)).toBeDefined();

        expect(screen.getByRole('heading', { name: 'Toddlers (2–4)' })).toBeDefined();
        expect(screen.getByRole('heading', { name: 'Children (5–12)' })).toBeDefined();
        expect(screen.getByRole('heading', { name: 'Teens (13–18)' })).toBeDefined();

        expect(screen.getByText('Teen Gift Card 1 ($25)')).toBeDefined();
        expect(screen.getByText('Teen Gift Card 2 ($25)')).toBeDefined();
        expect(screen.getByLabelText('Gift card 1 collected for Child 3')).toBeDefined();
        expect(screen.getByLabelText('Gift card 2 collected for Child 3')).toBeDefined();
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

        expect(within(screen.getByLabelText('Child 1, age 1')).getByText('0/3 toys')).toBeInTheDocument();
        expect(within(screen.getByLabelText('Child 2, age 3')).getByText('0/4 toys')).toBeInTheDocument();
        expect(within(screen.getByLabelText('Child 3, age 8')).getByText('0/3 toys')).toBeInTheDocument();
        expect(screen.getAllByText('0/2 toys')).toHaveLength(2);
        // All teen cards use the unified age category label
        expect(screen.getAllByRole('heading', { name: 'Teens (13–18)' })).toHaveLength(1);
        expect(screen.queryByLabelText('Gift card collected for Child 3')).toBeNull();
        expect(screen.getByLabelText('Gift card collected for Child 4')).toBeDefined();
        expect(screen.getByText('Teen Gift Card')).toBeInTheDocument();
        expect(screen.getByLabelText('Gift card 1 collected for Child 5')).toBeDefined();
        expect(screen.getByLabelText('Gift card 2 collected for Child 5')).toBeDefined();
        expect(screen.getByText('Teen Gift Card 1 ($25)')).toBeInTheDocument();
        expect(screen.getByText('Teen Gift Card 2 ($25)')).toBeInTheDocument();
    });

    it('groups mixed ticket order by table and keeps each child number, saved progress and card slots', () => {
        const data: HolidayShopperPayload = {
            ...mockData,
            children: [
                { id: 'older', age: 18, ageGroup: 'teen_16_18' },
                { id: 'kid', age: 12, ageGroup: 'child' },
                { id: 'baby', age: 1, ageGroup: 'infant' },
                { id: 'younger', age: 13, ageGroup: 'teen_13' },
                { id: 'sibling', age: 5, ageGroup: 'child' },
            ],
        };
        localStorage.setItem('hopes_holiday_shopper_104', JSON.stringify({
            older: { toysCollected: 1, teenGiftCardSlots: [false, true] },
        }));
        const view = render(<ShopperChecklistClient data={data} />);
        expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual([
            'Family Grocery Card', 'Infants (0–1)', 'Children (5–12)', 'Teens (13–18)',
        ]);
        const kids = within(screen.getByRole('region', { name: 'Children (5–12)' }));
        expect(kids.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual([
            'Child 2 · Age 12', 'Child 5 · Age 5',
        ]);
        expect(kids.getByText('6 toys to pick')).toBeVisible();
        fireEvent.click(kids.getByLabelText('Increase toys for Child 5'));
        expect(kids.getByText('5 toys to pick')).toBeVisible();

        const teens = within(screen.getByRole('region', { name: 'Teens (13–18)' }));
        expect(teens.getByText('3 toys to pick')).toBeVisible();
        expect(teens.getByLabelText('Gift card 2 collected for Child 1')).toBeChecked();
        expect(teens.getByLabelText('Gift card collected for Child 4')).not.toBeChecked();
        fireEvent.click(teens.getByLabelText('Increase toys for Child 1'));
        fireEvent.click(teens.getByLabelText('Increase toys for Child 4'));
        expect(teens.getByText('1 toy to pick')).toBeVisible();
        fireEvent.click(teens.getByLabelText('Increase toys for Child 4'));
        expect(teens.getByText('Toys collected')).toBeVisible();
        expect(screen.queryByText('All gifts collected')).toBeNull();
        view.unmount();
        render(<ShopperChecklistClient data={data} />);
        expect(within(screen.getByLabelText('Child 5, age 5')).getByText('1/3 toys')).toBeVisible();
        expect(within(screen.getByLabelText('Child 2, age 12')).getByText('0/3 toys')).toBeVisible();
        expect(screen.getByLabelText('Gift card 2 collected for Child 1')).toBeChecked();
    });

    it('tracks per-child toy progress and teen gift card completion', () => {
        render(<ShopperChecklistClient data={mockData} />);

        expect(screen.getByText('0 of 4 done')).toBeDefined();
        expect(screen.getByText('0/4 toys')).toBeInTheDocument();

        const increaseChild1 = screen.getByRole('button', { name: 'Increase toys for Child 1' });
        for (let i = 0; i < 4; i += 1) {
            fireEvent.click(increaseChild1);
        }

        expect(screen.getByText('1 of 4 done')).toBeDefined();

        const increaseChild2 = screen.getByRole('button', { name: 'Increase toys for Child 2' });
        for (let i = 0; i < 3; i += 1) {
            fireEvent.click(increaseChild2);
        }

        expect(screen.getByText('2 of 4 done')).toBeDefined();

        const increaseChild3 = screen.getByRole('button', { name: 'Increase toys for Child 3' });
        for (let i = 0; i < 2; i += 1) {
            fireEvent.click(increaseChild3);
        }

        expect(screen.getByText('3 gift cards left')).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '9');
        expect(screen.getByText('2 of 4 done')).toBeDefined();

        fireEvent.click(screen.getByLabelText('Gift card 1 collected for Child 3'));
        expect(screen.getByText('2 gift cards left')).toBeInTheDocument();
        expect(screen.getByText('2 of 4 done')).toBeDefined();

        fireEvent.click(screen.getByLabelText('Gift card 2 collected for Child 3'));
        expect(screen.getByText('1 gift card left')).toBeInTheDocument();
        expect(screen.getByText('3 of 4 done')).toBeDefined();
        expect(screen.queryByTestId('shopper-complete-card')).toBeNull();

        const groceryCheckbox = screen.getByLabelText('Grocery gift card collected for family');
        fireEvent.click(groceryCheckbox);

        expect(screen.getByText('Grocery card collected')).toBeInTheDocument();
        expect(screen.getByText('4 of 4 done')).toBeDefined();
        expect(screen.getByTestId('shopper-complete-card')).toBeDefined();
        expect(screen.getByText('All gifts collected')).toBeVisible();
        expect(screen.getByText(/wrapping and checkout/i)).toBeVisible();
    });

    it('counts individual toys, resumes on this device and keeps siblings separate', () => {
        const view = render(<ShopperChecklistClient data={mockData} />);
        fireEvent.click(screen.getByLabelText('Increase toys for Child 2'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
        fireEvent.click(screen.getByLabelText('Grocery gift card collected for family'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
        view.unmount();
        render(<ShopperChecklistClient data={mockData} />);
        expect(screen.getByText('8 toys · 2 gift cards left')).toBeInTheDocument();
        expect(screen.getByLabelText('Grocery gift card collected for family')).toBeChecked();
        expect(screen.getByLabelText('Decrease toys for Child 1')).toBeDisabled();
        fireEvent.click(screen.getByLabelText('Grocery gift card collected for family'));
        expect(screen.getByText('8 toys · 3 gift cards left')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Decrease toys for Child 2'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    });

    it('caps existing toy progress at the new limits and keeps collected cards', () => {
        localStorage.setItem('hopes_holiday_shopper_104', JSON.stringify({
            'child-2': { toysCollected: 4 },
            'child-3': { toysCollected: 3, teenGiftCardSlots: [true, false] },
            __grocery_card__: true,
        }));
        render(<ShopperChecklistClient data={mockData} />);
        expect(screen.getByText('3/3 toys')).toBeVisible();
        expect(screen.getByText('2/2 toys')).toBeVisible();
        expect(screen.getByLabelText('Gift card 1 collected for Child 3')).toBeChecked();
        expect(screen.getByText('4 toys · 1 gift card left')).toBeVisible();
    });

    it('works even when the browser refuses storage', () => {
        const setItemMock = vi.mocked(localStorage.setItem);
        const original = setItemMock.getMockImplementation();
        setItemMock.mockImplementation(() => { throw new Error('Quota exceeded'); });
        try {
            render(<ShopperChecklistClient data={{ ...mockData, children: [mockData.children[0]] }} />);
            expect(screen.getByText('1 child')).toBeInTheDocument();
            fireEvent.click(screen.getByLabelText('Increase toys for Child 1'));
            expect(screen.getByText('3 toys · 1 gift card left')).toBeInTheDocument();
            fireEvent.click(screen.getByLabelText('Grocery gift card collected for family'));
            expect(screen.getByLabelText('Grocery gift card collected for family')).toBeChecked();
            expect(screen.getByText('3 toys left')).toBeInTheDocument();
            expect(screen.getByText(/keep this page open/i)).toBeInTheDocument();
        } finally {
            if (original) setItemMock.mockImplementation(original);
        }
    });

    it('allows resetting the checklist', () => {
        render(<ShopperChecklistClient data={mockData} />);

        const increaseChild1 = screen.getByRole('button', { name: 'Increase toys for Child 1' });
        fireEvent.click(increaseChild1);
        fireEvent.click(screen.getByLabelText('Grocery gift card collected for family'));
        expect(screen.getByText('1/4 toys')).toBeDefined();
        expect(screen.getByText('1 of 4 done')).toBeDefined();

        const resetBtn = screen.getByRole('button', { name: /Reset/i });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        fireEvent.click(resetBtn);
        expect(screen.getByText('1/4 toys')).toBeInTheDocument();
        expect(screen.getByLabelText('Grocery gift card collected for family')).toBeChecked();
        fireEvent.click(resetBtn);
        confirm.mockRestore();

        expect(screen.getByText('0/4 toys')).toBeInTheDocument();
        expect(screen.getByLabelText('Grocery gift card collected for family')).not.toBeChecked();
        expect(screen.getByText('0 of 4 done')).toBeDefined();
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
        expect(screen.getByText('0/2 toys')).toBeInTheDocument();
        expect(screen.getByText('2 toys left')).toBeInTheDocument();
        expect(screen.queryByText(/Family Grocery Card/i)).toBeNull();
        expect(screen.queryByText(/Grocery Gift Card/i)).toBeNull();
        expect(screen.queryByLabelText(/Grocery gift card collected/i)).toBeNull();
        expect(screen.queryByText(/Teen Gift Card/i)).toBeNull();
        expect(screen.queryByLabelText(/Gift card collected/i)).toBeNull();
    });

    it('shows only the family grocery card for a regular family without 14+ teens', () => {
        render(
            <ShopperChecklistClient
                data={{
                    ...mockData,
                    ticketNumber: 105,
                    children: [mockData.children[0]],
                }}
            />
        );
        expect(screen.getByText('Grocery Gift Card')).toBeInTheDocument();
        expect(screen.queryByText(/Teen Gift Card/i)).toBeNull();
        expect(screen.getByText('4 toys · 1 gift card left')).toBeInTheDocument();
        expect(screen.getByText('0 of 2 done')).toBeInTheDocument();

        const increaseChild1 = screen.getByRole('button', { name: 'Increase toys for Child 1' });
        for (let i = 0; i < 4; i += 1) {
            fireEvent.click(increaseChild1);
        }
        expect(screen.getByText('1 gift card left')).toBeInTheDocument();
        expect(screen.getByText('1 of 2 done')).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('Grocery gift card collected for family'));
        expect(screen.getByText('2 of 2 done')).toBeInTheDocument();
        expect(screen.getByText('All gifts collected')).toBeVisible();

        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
        fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
        confirm.mockRestore();

        expect(screen.getByLabelText('Grocery gift card collected for family')).not.toBeChecked();
        expect(screen.getByText('0 of 2 done')).toBeInTheDocument();
        expect(screen.getByText('4 toys · 1 gift card left')).toBeInTheDocument();
    });

    it('shows 0 teen cards for age 12, 1 teen card for ages 13-14, and 2 teen cards for ages 15-18', () => {
        render(
            <ShopperChecklistClient
                data={{
                    ...mockData,
                    ticketNumber: 109,
                    children: [
                        { id: 'c12', age: 12, ageGroup: 'child' },
                        { id: 't13', age: 13, ageGroup: 'teen_13' },
                        { id: 't14', age: 14, ageGroup: 'teen_14' },
                        { id: 't15', age: 15, ageGroup: 'teen_15' },
                        { id: 't17', age: 17, ageGroup: 'teen_16_18' },
                    ],
                }}
            />
        );
        expect(screen.getByText('11 toys · 7 gift cards left')).toBeInTheDocument();
        expect(screen.queryByLabelText('Gift card collected for Child 1')).toBeNull();
        expect(screen.getByLabelText('Gift card collected for Child 2')).toBeInTheDocument();
        expect(screen.getByLabelText('Gift card collected for Child 3')).toBeInTheDocument();
        expect(screen.getAllByText('Teen Gift Card')).toHaveLength(2);
        expect(screen.getByLabelText('Gift card 1 collected for Child 4')).toBeInTheDocument();
        expect(screen.getByLabelText('Gift card 2 collected for Child 4')).toBeInTheDocument();
        expect(screen.getByLabelText('Gift card 1 collected for Child 5')).toBeInTheDocument();
        expect(screen.getByLabelText('Gift card 2 collected for Child 5')).toBeInTheDocument();
        expect(screen.getAllByText('Teen Gift Card 1 ($25)')).toHaveLength(2);
        expect(screen.getAllByText('Teen Gift Card 2 ($25)')).toHaveLength(2);
    });
});
