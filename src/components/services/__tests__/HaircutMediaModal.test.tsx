import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { HaircutMediaModal } from '../HaircutMediaModal';

const mockPatchFlags = vi.fn();

vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: () => ({
        patchHaircutMediaFlags: mockPatchFlags,
    }),
}));

vi.mock('../SignaturePad', () => ({
    SignaturePad: ({ onChange }: { onChange: (val: string | null) => void }) => (
        <div>
            <button
                type="button"
                onClick={() => onChange('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==')}
            >
                Mock Sign
            </button>
            <button type="button" onClick={() => onChange(null)}>
                Mock Clear
            </button>
        </div>
    ),
}));

vi.mock('@/lib/utils/imageCompression', () => ({
    compressPhotoFile: vi.fn().mockResolvedValue('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
}));

const visitRecord = {
    id: '11111111-1111-4111-8111-111111111111',
    guestId: 'g1',
    date: '2026-12-16T16:00:00Z',
    serviceDate: '2026-12-16',
    slotTime: '08:00',
    stylistName: 'Stylist 1',
    status: 'waiting',
    type: 'haircut',
};

describe('HaircutMediaModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('keeps photos locked until optional waiver is signed, then allows saving signature and photos', async () => {
        const signedMedia = {
            id: 'waiver-1',
            haircutVisitId: visitRecord.id,
            guestId: 'g1',
            guestPrintedName: 'Jane Doe',
            consentVersion: 'v1',
            consentText: 'Consent',
            signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
            signedAt: '2026-12-16T16:05:00Z',
            beforePhotoDataUrl: null,
            beforePhotoCapturedAt: null,
            afterPhotoDataUrl: null,
            afterPhotoCapturedAt: null,
            recordedBy: 'staff@example.com',
            createdAt: '2026-12-16T16:05:00Z',
            updatedAt: '2026-12-16T16:05:00Z',
        };

        const withBeforePhoto = {
            ...signedMedia,
            beforePhotoDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
            beforePhotoFilename: 'jane-doe-2026-12-16-before.jpg',
            beforePhotoCapturedAt: '2026-12-16T16:06:00Z',
        };

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ media: null }),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ media: signedMedia }),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ media: withBeforePhoto }),
            });
        global.fetch = fetchMock as any;

        render(
            <HaircutMediaModal
                isOpen={true}
                record={visitRecord as any}
                guestName="Jane Doe"
                onClose={vi.fn()}
            />,
        );

        await waitFor(() => {
            expect(screen.getAllByText(/Waiver required/i)).toHaveLength(2);
        });

        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: 'Mock Sign' }));
        fireEvent.click(screen.getByRole('button', { name: /Sign & Save Photo Waiver/i }));

        await waitFor(() => {
            expect(screen.getByText('Photo Waiver Signed')).toBeDefined();
            expect(mockPatchFlags).toHaveBeenCalledWith(visitRecord.id, {
                photoWaiverSignedAt: signedMedia.signedAt,
                beforePhotoCaptured: false,
                afterPhotoCaptured: false,
            });
        });

        const beforeInput = screen.getByLabelText('Upload before photo');
        const file = new File(['dummy'], 'before.jpg', { type: 'image/jpeg' });
        fireEvent.change(beforeInput, { target: { files: [file] } });

        await waitFor(() => {
            expect(mockPatchFlags).toHaveBeenCalledWith(visitRecord.id, {
                photoWaiverSignedAt: signedMedia.signedAt,
                beforePhotoCaptured: true,
                afterPhotoCaptured: false,
            });
            expect(screen.getByText('jane-doe-2026-12-16-before.jpg')).toBeDefined();
            const downloadLink = screen.getByRole('link', { name: /Download/i });
            expect(downloadLink.getAttribute('download')).toBe('jane-doe-2026-12-16-before.jpg');
        });
    });
});
