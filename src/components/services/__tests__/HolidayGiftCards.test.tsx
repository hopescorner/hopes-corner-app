import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CardNumberFields, compactNumbers } from '../HolidayGiftCards';
import { HolidayCardBrandLogo } from '../HolidayCardBrandPicker';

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

describe('CardNumberFields store choice', () => {
    it('offers $50 Walmart, Target and Safeway grocery cards and $25 Target or Walmart teen cards, each with Other', () => {
        render(<CardNumberFields cards={{ grocery: [], teen: [] }} grocery={1} teen={1} onChange={vi.fn()} />);
        const names = (label: string) => Array.from(
            screen.getByRole('group', { name: label }).querySelectorAll('button')
        ).map(button => button.textContent);
        expect(names('Grocery card 1 store ($50)')).toEqual(['Walmart', 'Target', 'Safeway', 'Other']);
        expect(names('Teen card 1 store ($25)')).toEqual(['Target', 'Walmart', 'Other']);
    });

    it('records the tapped store for that card and clears it on a second tap', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <CardNumberFields cards={{ grocery: ['0001', '0002'], teen: [] }} grocery={2} teen={0} onChange={onChange} />
        );
        const second = screen.getByRole('group', { name: 'Grocery card 2 store ($50)' });
        fireEvent.click(second.querySelector('button:nth-child(3)')!);
        const saved = onChange.mock.calls[0][0];
        expect(compactNumbers(saved)).toEqual({
            grocery: ['0001', '0002'], teen: [], brands: { grocery: [null, 'safeway'], teen: [] },
        });

        rerender(<CardNumberFields cards={saved} grocery={2} teen={0} onChange={onChange} />);
        const safeway = second.querySelector('button:nth-child(3)')!;
        expect(safeway).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(safeway);
        expect(compactNumbers(onChange.mock.calls[1][0])).toEqual({ grocery: ['0001', '0002'], teen: [] });
    });

    it('keeps each store with its serial when an earlier row is empty', () => {
        expect(compactNumbers({
            grocery: ['', '0002'], teen: ['T-01'],
            brands: { grocery: ['walmart', 'target'], teen: ['walmart'] },
        })).toEqual({ grocery: ['0002'], teen: ['T-01'], brands: { grocery: ['target'], teen: ['walmart'] } });
    });

    it('shows the store name and amount only for Other, and saves them with the serial', () => {
        let cards: Parameters<typeof compactNumbers>[0] = { grocery: ['0001'], teen: [] };
        const view = (c: typeof cards) => <CardNumberFields cards={c} grocery={1} teen={0}
            onChange={next => { cards = next; }} />;
        const { rerender } = render(view(cards));
        const store = () => screen.getByRole('group', { name: 'Grocery card 1 store ($50)' });
        fireEvent.click(store().querySelector('button:nth-child(1)')!);
        rerender(view(cards));
        expect(screen.queryByLabelText('Grocery card 1 amount in dollars')).toBeNull();

        fireEvent.click(store().querySelector('button:nth-child(4)')!);
        rerender(view(cards));
        expect(screen.getByRole('alert')).toHaveTextContent(/store name/);
        fireEvent.change(screen.getByLabelText('Grocery card 1 store name'), { target: { value: ' Costco ' } });
        rerender(view(cards));
        expect(screen.getByRole('alert')).toHaveTextContent(/whole dollar amount/);
        fireEvent.change(screen.getByLabelText('Grocery card 1 amount in dollars'), { target: { value: '$75' } });
        rerender(view(cards));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(compactNumbers(cards)).toEqual({
            grocery: ['0001'], teen: [],
            brands: { grocery: ['custom'], teen: [] },
            custom: { grocery: [{ name: 'Costco', amount: 75 }], teen: [] },
        });

        // Going back to a listed store drops the custom details from the save.
        fireEvent.click(store().querySelector('button:nth-child(2)')!);
        rerender(view(cards));
        expect(screen.queryByLabelText('Grocery card 1 store name')).toBeNull();
        expect(compactNumbers(cards)).toEqual({ grocery: ['0001'], teen: [], brands: { grocery: ['target'], teen: [] } });
    });

    it('renders the official Safeway SVG mark and the custom brand image', () => {
        const { container } = render(
            <div>
                <HolidayCardBrandLogo brand="safeway" className="size-6" />
                <HolidayCardBrandLogo brand="custom" className="size-6" />
            </div>
        );
        const svg = container.querySelector('svg');
        expect(svg).toHaveAttribute('viewBox', '305 -5.6 84 84');
        expect(svg?.querySelector('path')).toHaveAttribute('fill', '#D6232A');
        const img = container.querySelector('img');
        expect(img).toHaveAttribute('src', '/holiday-card-custom.webp');
        expect(img).toHaveAttribute('alt', '');
        expect(img).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows guidance text when both card counts are zero', () => {
        render(<CardNumberFields cards={{ grocery: [], teen: [] }} grocery={0} teen={0} onChange={vi.fn()} />);
        expect(screen.getByText(/Increase Grocery or Teen card counts above/i)).toBeInTheDocument();
        expect(screen.queryByRole('group')).toBeNull();
    });
});
