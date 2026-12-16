import { describe, expect, it } from 'vitest';
import {
    HAIRCUT_STYLISTS,
    buildHaircutPhotoFilename,
    displayHaircutSlotTime,
    findNextAvailableHaircutSlot,
    generateHaircutSlots,
    isHaircutActiveStatus,
    isHaircutCompletedForReports,
    normalizeHaircutSlotTime,
} from '../haircutSlots';

describe('haircutSlots', () => {
    it('generates 15-minute slots from 08:00 to 10:00', () => {
        const slots = generateHaircutSlots();
        expect(slots[0]).toBe('08:00');
        expect(slots[slots.length - 1]).toBe('10:00');
        expect(slots).toHaveLength(9);
    });

    it('normalizes Postgres time strings with seconds', () => {
        expect(normalizeHaircutSlotTime('08:15:00')).toBe('08:15');
        expect(normalizeHaircutSlotTime('8:00')).toBe('08:00');
        expect(normalizeHaircutSlotTime(null)).toBeUndefined();
    });

    it('formats slot times cleanly for display', () => {
        expect(displayHaircutSlotTime('08:00:00')).toBe('8:00 AM');
        expect(displayHaircutSlotTime('10:00')).toBe('10:00 AM');
        expect(displayHaircutSlotTime('')).toBe('');
    });

    it('treats cancelled and no_show as inactive and frees their slot', () => {
        expect(isHaircutActiveStatus('assigned')).toBe(true);
        expect(isHaircutActiveStatus('waiting')).toBe(true);
        expect(isHaircutActiveStatus('done')).toBe(true);
        expect(isHaircutActiveStatus('cancelled')).toBe(false);
        expect(isHaircutActiveStatus('no_show')).toBe(false);

        const next = findNextAvailableHaircutSlot(
            [
                { serviceDate: '2026-12-16', slotTime: '08:00:00', stylistName: 'Stylist 1', status: 'cancelled' },
                { serviceDate: '2026-12-16', slotTime: '08:00', stylistName: 'Stylist 2', status: 'assigned' },
            ],
            '2026-12-16',
        );
        expect(next).toEqual({
            slotTime: '08:00',
            stylistName: 'Stylist 1',
            label: '8:00 AM · Stylist 1',
        });
    });

    it('advances across stylists then time slots and returns null when full', () => {
        const slots = generateHaircutSlots();
        const records = slots.flatMap((slotTime) =>
            HAIRCUT_STYLISTS.map((stylistName) => ({
                serviceDate: '2026-12-16',
                slotTime,
                stylistName,
                status: 'assigned',
            })),
        );

        expect(findNextAvailableHaircutSlot(records, '2026-12-16')).toBeNull();

        const partial = records.slice(0, 4);
        expect(findNextAvailableHaircutSlot(partial, '2026-12-16')).toEqual({
            slotTime: '08:15',
            stylistName: 'Stylist 1',
            label: '8:15 AM · Stylist 1',
        });
    });

    it('counts done and legacy status-less records as completed for reports', () => {
        expect(isHaircutCompletedForReports('done')).toBe(true);
        expect(isHaircutCompletedForReports(undefined)).toBe(true);
        expect(isHaircutCompletedForReports('assigned')).toBe(false);
        expect(isHaircutCompletedForReports('waiting')).toBe(false);
        expect(isHaircutCompletedForReports('cancelled')).toBe(false);
        expect(isHaircutCompletedForReports('no_show')).toBe(false);
    });

    it('builds organized photo filenames from guest name, service date, and stage', () => {
        expect(
            buildHaircutPhotoFilename('Jane Doe', '2026-12-16', 'before', 'data:image/jpeg;base64,/9j/'),
        ).toBe('jane-doe-2026-12-16-before.jpg');
        expect(
            buildHaircutPhotoFilename("José O'Connor", '2026-12-16', 'after', 'image/png'),
        ).toBe('jose-o-connor-2026-12-16-after.png');
        expect(
            buildHaircutPhotoFilename('   !!!   ', '2026-12-16', 'before', 'data:image/webp;base64,UklG'),
        ).toBe('guest-2026-12-16-before.webp');
        expect(
            buildHaircutPhotoFilename('Ada Lovelace', '2026-12-16T18:00:00Z', 'after'),
        ).toBe('ada-lovelace-2026-12-16-after.jpg');
    });
});
