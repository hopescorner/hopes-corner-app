import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CardNumberFields, HolidayCardReport, compactNumbers, groupHolidayCardRecords } from '../HolidayGiftCards';
import { HolidayCardBrandLogo } from '../HolidayCardBrandPicker';

const mockDecodeFromCanvas = vi.fn();
const mockReaderHints: Array<Map<number, unknown> | undefined> = [];

vi.mock('@zxing/browser', () => ({
    BarcodeFormat: {
        CODE_128: 4,
        CODE_39: 2,
        CODE_93: 3,
        ITF: 8,
        CODABAR: 1,
        EAN_13: 7,
        UPC_A: 14,
    },
    BrowserMultiFormatOneDReader: class {
        constructor(hints?: Map<number, unknown>) {
            mockReaderHints.push(hints);
        }
        decodeFromCanvas = mockDecodeFromCanvas;
    },
}));

function stubVideoStream(track: Record<string, unknown>) {
    const fakeStream = {
        getVideoTracks: () => [track],
        getTracks: () => [track],
    } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia },
        configurable: true,
    });
    return { fakeStream, getUserMedia };
}

describe('CardNumberFields camera controls and decoding', () => {
    const originalMediaDevices = navigator.mediaDevices;
    const originalPlay = HTMLMediaElement.prototype.play;
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const mockDrawImage = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mockReaderHints.length = 0;
        mockDecodeFromCanvas.mockImplementation(() => {
            throw new Error('NotFound');
        });
        delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
        HTMLMediaElement.prototype.play = vi.fn().mockImplementation(function (this: HTMLVideoElement) {
            Object.defineProperty(this, 'readyState', { value: 2, configurable: true });
            Object.defineProperty(this, 'HAVE_CURRENT_DATA', { value: 2, configurable: true });
            Object.defineProperty(this, 'videoWidth', { value: 1920, configurable: true });
            Object.defineProperty(this, 'videoHeight', { value: 1080, configurable: true });
            return Promise.resolve();
        });
        HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
            drawImage: mockDrawImage,
        })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    });

    afterEach(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
            value: originalMediaDevices,
            configurable: true,
        });
        HTMLMediaElement.prototype.play = originalPlay;
        HTMLCanvasElement.prototype.getContext = originalGetContext;
        delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    });

    it('shows flashlight toggle when torch is supported, toggles on/off, and turns off on close', async () => {
        const applyConstraints = vi.fn().mockResolvedValue(undefined);
        const stop = vi.fn();
        const videoTrack = {
            getCapabilities: () => ({ torch: true }),
            applyConstraints,
            stop,
        };
        stubVideoStream(videoTrack);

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
            expect(stop).toHaveBeenCalled();
        });
    });

    it('hides flashlight and zoom toggles when unsupported', async () => {
        const videoTrack = {
            getCapabilities: () => ({ torch: false }),
            applyConstraints: vi.fn(),
            stop: vi.fn(),
        };
        const { getUserMedia } = stubVideoStream(videoTrack);

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));

        await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /flashlight/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /zoom/i })).toBeNull();
        expect(screen.getByRole('button', { name: 'Close camera' })).toBeInTheDocument();
    });

    it('applies default 2x zoom, enables continuous autofocus, and supports toggling zoom and tap-to-focus', async () => {
        const applyConstraints = vi.fn().mockResolvedValue(undefined);
        const videoTrack = {
            getCapabilities: () => ({
                zoom: { min: 1, max: 4, step: 0.5 },
                focusMode: ['single-shot', 'continuous'],
                pointsOfInterest: true,
            }),
            applyConstraints,
            stop: vi.fn(),
        };
        stubVideoStream(videoTrack);

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));

        const zoomBtn = await screen.findByRole('button', { name: 'Switch to 1× zoom' });
        expect(zoomBtn).toHaveAttribute('aria-pressed', 'true');
        expect(zoomBtn).toHaveTextContent('2× Zoom');
        expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] });
        expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 2 }] });

        fireEvent.click(zoomBtn);
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1 }] });
            expect(screen.getByRole('button', { name: 'Switch to 2× zoom' })).toHaveAttribute('aria-pressed', 'false');
        });

        const focusOverlay = screen.getByRole('button', { name: 'Tap to focus camera' });
        fireEvent.click(focusOverlay, { clientX: 100, clientY: 50 });
        await waitFor(() => {
            expect(applyConstraints).toHaveBeenCalledWith({
                advanced: [{ focusMode: 'single-shot', pointsOfInterest: [expect.any(Object)] }],
            });
        });
    });

    it('confirms two matching cropped ZXing reads with TRY_HARDER and ignores a single misread', async () => {
        const onChange = vi.fn();
        const reads = ['MISREAD', '001234', '001234'];
        let index = 0;
        mockDecodeFromCanvas.mockImplementation(() => {
            const text = reads[index++];
            if (!text) throw new Error('NotFound');
            return { getText: () => text };
        });
        stubVideoStream({ getCapabilities: () => ({}), applyConstraints: vi.fn(), stop: vi.fn() });

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={onChange}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));
        expect(await screen.findByText('Hold steady…')).toBeInTheDocument();
        await waitFor(() => {
            expect(onChange).toHaveBeenCalledWith({ grocery: ['001234'], teen: [] });
        });
        expect(mockReaderHints[0]?.get(3)).toBe(true);
        expect(mockReaderHints[0]?.get(2)).toContain(4);
        expect(mockDrawImage).toHaveBeenCalled();
    });

    it('uses native BarcodeDetector fast path when supported and requires two matching reads', async () => {
        const onChange = vi.fn();
        const detect = vi.fn()
            .mockResolvedValueOnce([{ rawValue: '998877' }])
            .mockResolvedValueOnce([{ rawValue: '998877' }]);
        const detectorCtor = vi.fn().mockImplementation(function () {
            return { detect };
        });
        Object.assign(detectorCtor, {
            getSupportedFormats: vi.fn().mockResolvedValue(['code_128', 'qr_code']),
        });
        (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = detectorCtor;
        stubVideoStream({ getCapabilities: () => ({}), applyConstraints: vi.fn(), stop: vi.fn() });

        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                onChange={onChange}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Scan Grocery card 1' }));
        await waitFor(() => {
            expect(onChange).toHaveBeenCalledWith({ grocery: ['998877'], teen: [] });
        });
        expect(detectorCtor).toHaveBeenCalledWith({ formats: ['code_128'] });
        expect(mockDecodeFromCanvas).not.toHaveBeenCalled();
    });

    it('shows camera unavailable alert when getUserMedia rejects', async () => {
        Object.defineProperty(navigator, 'mediaDevices', {
            value: { getUserMedia: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')) },
            configurable: true,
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
        expect(await screen.findByRole('alert')).toHaveTextContent(/Camera unavailable/i);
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

    it('shows guidance text when both card counts are zero without quick add buttons', () => {
        render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={0}
                teen={0}
                onChange={vi.fn()}
            />
        );
        expect(screen.getByText('0 counted')).toBeInTheDocument();
        expect(screen.getByText(/No gift cards added yet/i)).toBeInTheDocument();
        expect(screen.queryByRole('group')).toBeNull();
        expect(screen.queryByRole('button', { name: /Add Grocery Card/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /Add Teen Card/i })).toBeNull();
    });

    it('shows eligible count and per-row Needs serial / Counted / Extra badges', () => {
        const { rerender } = render(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={1}
                teen={0}
                eligibleGrocery={1}
                eligibleTeen={0}
                onChange={vi.fn()}
            />
        );
        expect(screen.getByText('0 / 1 counted')).toBeInTheDocument();
        expect(screen.getByText('Needs serial')).toBeInTheDocument();

        rerender(
            <CardNumberFields
                cards={{ grocery: ['0001', '0002'], teen: [] }}
                grocery={2}
                teen={0}
                eligibleGrocery={1}
                eligibleTeen={0}
                onChange={vi.fn()}
            />
        );
        expect(screen.getByText('2 / 1 counted')).toBeInTheDocument();
        expect(screen.getByText('Counted')).toBeInTheDocument();
        expect(screen.getByText('Extra (over limit)')).toBeInTheDocument();
    });

    it('marks empty serial inputs invalid when missing serial validation is shown', () => {
        const { rerender } = render(
            <CardNumberFields
                cards={{ grocery: ['0001'], teen: [] }}
                grocery={1}
                teen={1}
                onChange={vi.fn()}
                showMissingSerialErrors
            />
        );
        expect(screen.getByLabelText('Grocery card 1')).not.toHaveAttribute('aria-invalid');
        const teenInput = screen.getByLabelText('Teen card 1');
        expect(teenInput).toHaveAttribute('aria-invalid', 'true');
        expect(teenInput.className).toContain('border-rose-400');

        rerender(
            <CardNumberFields
                cards={{ grocery: ['0001'], teen: ['T-001'] }}
                grocery={1}
                teen={1}
                onChange={vi.fn()}
                showMissingSerialErrors
            />
        );
        expect(screen.getByLabelText('Teen card 1')).not.toHaveAttribute('aria-invalid');
    });

    it('auto-selects inferred store when typing or entering a recognized serial without a brand', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <CardNumberFields cards={{ grocery: [], teen: [] }} grocery={2} teen={2} onChange={onChange} />
        );

        fireEvent.change(screen.getByLabelText('Grocery card 2'), {
            target: { value: '799366968676394252225297234659' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: [undefined, '799366968676394252225297234659'],
            teen: [],
            brands: { grocery: [null, 'safeway'], teen: [] },
        });

        fireEvent.change(screen.getByLabelText('Teen card 1'), {
            target: { value: '04200001462801007900126144' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: [],
            teen: ['04200001462801007900126144'],
            brands: { grocery: [], teen: ['target'] },
        });

        rerender(
            <CardNumberFields
                cards={{ grocery: [], teen: [] }}
                grocery={0}
                teen={2}
                onChange={onChange}
            />
        );
        fireEvent.change(screen.getByLabelText('Teen card 1'), {
            target: { value: 'SC87458605236051553' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: [],
            teen: ['SC87458605236051553'],
            brands: { grocery: [], teen: ['walmart'] },
        });

        fireEvent.change(screen.getByLabelText('Teen card 2'), {
            target: { value: '799366968676394252225297234659' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: [],
            teen: [undefined, '799366968676394252225297234659'],
        });
    });

    it('preserves an already selected brand including custom when typing a recognized serial', () => {
        const onChange = vi.fn();
        render(
            <CardNumberFields
                cards={{
                    grocery: [''],
                    teen: [''],
                    brands: { grocery: ['walmart'], teen: ['custom'] },
                    custom: { grocery: [null], teen: [{ name: 'Old Navy', amount: 25 }] },
                }}
                grocery={1}
                teen={1}
                onChange={onChange}
            />
        );

        fireEvent.change(screen.getByLabelText('Grocery card 1'), {
            target: { value: '0418178169067378101041913605' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: ['0418178169067378101041913605'],
            teen: [''],
            brands: { grocery: ['walmart'], teen: ['custom'] },
            custom: { grocery: [null], teen: [{ name: 'Old Navy', amount: 25 }] },
        });

        fireEvent.change(screen.getByLabelText('Teen card 1'), {
            target: { value: 'SC87458605236051553' },
        });
        expect(onChange).toHaveBeenLastCalledWith({
            grocery: [''],
            teen: ['SC87458605236051553'],
            brands: { grocery: ['walmart'], teen: ['custom'] },
            custom: { grocery: [null], teen: [{ name: 'Old Navy', amount: 25 }] },
        });
    });
});

describe('groupHolidayCardRecords & HolidayCardReport', () => {
    const sampleRecords = [
        {
            id: 'r1',
            ticketNumber: 101,
            parentName: 'Example Family One',
            groceryCards: 2,
            teenCards: 2,
            updatedAt: '2026-12-20T18:00:00Z',
            cardNumbers: {
                grocery: ['W-G1', 'UNSPEC-1'],
                teen: ['W-T1', 'C-1'],
                brands: { grocery: ['walmart' as const, null], teen: ['walmart' as const, 'custom' as const] },
                custom: { grocery: [null, null], teen: [null, { name: 'Old Navy', amount: 25 }] },
            },
        },
        {
            id: 'r2',
            ticketNumber: 102,
            parentName: 'Example Family Two',
            groceryCards: 1,
            teenCards: 1,
            updatedAt: '2026-12-20T18:05:00Z',
            cardNumbers: {
                grocery: ['W-G2'],
                teen: ['C-2'],
                brands: { grocery: ['walmart' as const], teen: ['custom' as const] },
                custom: { grocery: [null], teen: [{ name: ' old navy ', amount: 25 }] },
            },
        },
        {
            id: 'r3',
            ticketNumber: 103,
            parentName: 'Zero Card Family',
            groceryCards: 0,
            teenCards: 0,
            updatedAt: '2026-12-20T18:10:00Z',
            cardNumbers: { grocery: [], teen: [] },
        },
    ];

    it('groups cards by brand and amount, merges custom names case-insensitively, and puts unspecified last', () => {
        const grouped = groupHolidayCardRecords(sampleRecords);
        expect(grouped.familyCount).toBe(2);
        expect(grouped.totalCards).toBe(6);
        expect(grouped.grandTotal).toBe(225);
        expect(grouped.groups.map((g) => ({
            brand: g.brandLabel,
            amount: g.amount,
            count: g.count,
            subtotal: g.subtotal,
        }))).toEqual([
            { brand: 'Old Navy', amount: 25, count: 2, subtotal: 50 },
            { brand: 'Walmart', amount: 50, count: 2, subtotal: 100 },
            { brand: 'Walmart', amount: 25, count: 1, subtotal: 25 },
            { brand: 'Store not specified', amount: 50, count: 1, subtotal: 50 },
        ]);
        expect(grouped.groups[1].items.map((i) => i.serial)).toEqual(['W-G1', 'W-G2']);
    });

    it('renders the accounting summary, grouped serial sections, group subtotals, and grand total', async () => {
        const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ records: sampleRecords }));
        try {
            render(<HolidayCardReport onClose={vi.fn()} />);
            expect(await screen.findByText('2 families · 6 gift cards recorded · $225 total')).toBeInTheDocument();
            const summary = screen.getByTestId('card-report-summary');
            expect(summary).toHaveTextContent('Accounting Summary');
            expect(summary).toHaveTextContent('Old Navy');
            expect(summary).toHaveTextContent('$50');
            expect(summary).toHaveTextContent('Walmart');
            expect(summary).toHaveTextContent('$100');
            expect(summary).toHaveTextContent('$25');
            expect(summary).toHaveTextContent('Store not specified');
            expect(summary).toHaveTextContent('Grand Total');
            expect(summary).toHaveTextContent('$225');

            const groups = screen.getAllByTestId('card-report-group');
            expect(groups).toHaveLength(4);
            expect(groups[0]).toHaveTextContent('Old Navy · $25');
            expect(groups[0]).toHaveTextContent('2 cards · $50');
            expect(groups[0]).toHaveTextContent('C-1');
            expect(groups[0]).toHaveTextContent('C-2');
            expect(groups[1]).toHaveTextContent('Walmart · $50');
            expect(groups[1]).toHaveTextContent('W-G1');
            expect(groups[1]).toHaveTextContent('W-G2');
            expect(groups[1]).toHaveTextContent('Group Subtotal');
            expect(groups[2]).toHaveTextContent('Walmart · $25');
            expect(groups[2]).toHaveTextContent('W-T1');
            expect(groups[3]).toHaveTextContent('Store not specified · $50');
            expect(groups[3]).toHaveTextContent('UNSPEC-1');
            expect(screen.queryByTestId('card-report-over-limit-audit')).toBeNull();
        } finally {
            fetchSpy.mockRestore();
        }
    });

    it('flags over-limit families and extra cards when eligibility fields are present', async () => {
        const records = [
            {
                id: 'r-over',
                ticketNumber: 225,
                parentName: 'Over Limit Family',
                groceryCards: 2,
                teenCards: 1,
                eligibleGrocery: 1,
                eligibleTeen: 0,
                updatedAt: '2026-12-20T18:00:00Z',
                cardNumbers: {
                    grocery: ['G-1', 'G-2'],
                    teen: ['T-1'],
                    brands: { grocery: ['walmart' as const, 'safeway' as const], teen: ['target' as const] },
                },
            },
            {
                id: 'r-ok',
                ticketNumber: 226,
                parentName: 'Normal Family',
                groceryCards: 1,
                teenCards: 0,
                eligibleGrocery: 1,
                eligibleTeen: 0,
                updatedAt: '2026-12-20T18:05:00Z',
                cardNumbers: {
                    grocery: ['G-3'],
                    teen: [],
                    brands: { grocery: ['walmart' as const], teen: [] },
                },
            },
        ];

        const grouped = groupHolidayCardRecords(records);
        expect(grouped.overLimitFamilies).toEqual([
            {
                ticketNumber: 225,
                parentName: 'Over Limit Family',
                extraCards: 2,
                summary: 'Over GC limit: received 2 Grocery (eligible 1) and 1 Teen (eligible 0)',
            },
        ]);
        const safewayGroup = grouped.groups.find((g) => g.brandLabel === 'Safeway');
        expect(safewayGroup?.items[0].isOverLimit).toBe(true);
        const walmartGroup = grouped.groups.find((g) => g.brandLabel === 'Walmart');
        expect(walmartGroup?.items.every((i) => !i.isOverLimit)).toBe(true);

        const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ records }));
        try {
            render(<HolidayCardReport onClose={vi.fn()} />);
            const audit = await screen.findByTestId('card-report-over-limit-audit');
            expect(audit).toHaveTextContent('Over Gift Card Limit Audit (1)');
            expect(audit).toHaveTextContent('#225 · Over Limit Family');
            expect(audit).toHaveTextContent('Over GC limit: received 2 Grocery (eligible 1) and 1 Teen (eligible 0)');
            expect(screen.getAllByText('Over limit')).toHaveLength(2);
        } finally {
            fetchSpy.mockRestore();
        }
    });
});
