import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { HaircutPhotosGallery } from '../HaircutPhotosGallery';

const sampleDates = [
    { date: '2026-12-16', waiverCount: 1, photoCount: 2 },
    { date: '2026-09-15', waiverCount: 1, photoCount: 1 },
];

const itemToday = {
    id: 'w-1',
    haircutVisitId: 'hc-1',
    guestId: 'g-1',
    guestName: 'Jane Doe',
    guestPrintedName: 'Jane Doe',
    serviceDate: '2026-12-16',
    slotTime: '08:00',
    stylistName: 'Stylist 1',
    visitStatus: 'done',
    signedAt: '2026-12-16T16:30:00Z',
    beforePhotoDataUrl: 'data:image/jpeg;base64,/9j/BEFORE',
    beforePhotoFilename: 'jane-doe-2026-12-16-before.jpg',
    beforePhotoCapturedAt: '2026-12-16T16:31:00Z',
    afterPhotoDataUrl: 'data:image/jpeg;base64,/9j/AFTER',
    afterPhotoFilename: 'jane-doe-2026-12-16-after.jpg',
    afterPhotoCapturedAt: '2026-12-16T16:50:00Z',
    recordedBy: 'staff@example.com',
};

const itemPast = {
    id: 'w-2',
    haircutVisitId: 'hc-2',
    guestId: 'g-2',
    guestName: 'Victor Vega',
    guestPrintedName: 'Victor Vega',
    serviceDate: '2026-09-15',
    slotTime: '09:15',
    stylistName: 'Stylist 2',
    visitStatus: 'done',
    signedAt: '2026-09-15T16:30:00Z',
    beforePhotoDataUrl: 'data:image/jpeg;base64,/9j/VICTOR',
    beforePhotoFilename: 'victor-vega-2026-09-15-before.jpg',
    beforePhotoCapturedAt: '2026-09-15T16:31:00Z',
    afterPhotoDataUrl: null,
    afterPhotoFilename: null,
    afterPhotoCapturedAt: null,
    recordedBy: 'staff@example.com',
};

describe('HaircutPhotosGallery', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders before and after photos, supports filtering by past haircut day, searching, load more, and actions', async () => {
        const fetchMock = vi.fn(async (input: string) => {
            const url = new URL(input, 'http://localhost');
            const date = url.searchParams.get('date');
            const offset = Number(url.searchParams.get('offset') || '0');
            const q = url.searchParams.get('q');

            if (date === '2026-09-15' || q === 'Victor') {
                return {
                    ok: true,
                    json: async () => ({
                        items: [itemPast],
                        total: 1,
                        hasMore: false,
                        dates: sampleDates,
                    }),
                };
            }
            if (offset > 0) {
                return {
                    ok: true,
                    json: async () => ({
                        items: [itemPast],
                        total: 2,
                        hasMore: false,
                        dates: sampleDates,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    items: [itemToday],
                    total: 2,
                    hasMore: true,
                    dates: sampleDates,
                }),
            };
        });
        global.fetch = fetchMock as any;

        const onOpenMedia = vi.fn();
        const onJumpToDate = vi.fn();

        render(
            <HaircutPhotosGallery
                onOpenMedia={onOpenMedia}
                onJumpToDate={onJumpToDate}
            />,
        );

        await waitFor(() => {
            expect(screen.getByText('Jane Doe')).toBeDefined();
            expect(screen.getByText('jane-doe-2026-12-16-before.jpg')).toBeDefined();
            expect(screen.getByText('jane-doe-2026-12-16-after.jpg')).toBeDefined();
        });

        const downloadBefore = screen.getByRole('link', { name: 'Download before photo for Jane Doe' });
        expect(downloadBefore.getAttribute('download')).toBe('jane-doe-2026-12-16-before.jpg');

        fireEvent.click(screen.getByRole('button', { name: 'Load More Photos' }));
        await waitFor(() => {
            expect(screen.getByText('Victor Vega')).toBeDefined();
        });

        fireEvent.change(screen.getByLabelText('Filter photos by haircut day'), {
            target: { value: '2026-09-15' },
        });
        await waitFor(() => {
            expect(screen.queryByText('Jane Doe')).toBeNull();
            expect(screen.getByText('Victor Vega')).toBeDefined();
            expect(screen.getByText('victor-vega-2026-09-15-before.jpg')).toBeDefined();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Take / Add Photo' }));
        expect(onOpenMedia).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'hc-2', serviceDate: '2026-09-15' }),
            'Victor Vega',
        );

        fireEvent.click(screen.getByRole('button', { name: /Sep 15, 2026/i }));
        expect(onJumpToDate).toHaveBeenCalledWith('2026-09-15');
    });
});
