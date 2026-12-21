import { describe, expect, it } from 'vitest';
import { getServiceBookingBlock } from '../serviceBookingBlock';
import { defaultServiceStatus } from '@/stores/selectors/todayStatusSelectors';

const guest = { firstName: 'Maria' };
const shower = (status: string, time: string | null = '10:30') => ({ ...defaultServiceStatus, hasShower: true, showerRecord: { id: 's1', status, time } });

describe('getServiceBookingBlock', () => {
    it('allows a guest with nothing in the way', () => {
        expect(getServiceBookingBlock(guest, 'shower', defaultServiceStatus)).toBeNull();
        expect(getServiceBookingBlock(guest, 'laundry')).toBeNull();
    });
    it('describes the current booking', () => {
        expect(getServiceBookingBlock(guest, 'shower', shower('awaiting'))).toBe('Maria already has a shower booked at 10:30 AM');
        expect(getServiceBookingBlock(guest, 'shower', shower('waitlisted', null))).toBe('Maria is already on the shower waitlist');
        expect(getServiceBookingBlock(guest, 'shower', shower('done'))).toBe('Maria already had a shower today');
        expect(getServiceBookingBlock(guest, 'laundry', { ...defaultServiceStatus, hasLaundry: true, laundryRecord: { id: 'l1', status: 'pending', time: null } })).toBe('Maria already has laundry booked today');
        expect(getServiceBookingBlock(guest, 'laundry', shower('awaiting'))).toBeNull();
    });
    it('applies service bans only to that service', () => {
        const banned = { ...guest, isBanned: true, bannedFromShower: true };
        expect(getServiceBookingBlock(banned, 'shower')).toBe('Maria is banned from showers');
        expect(getServiceBookingBlock(banned, 'laundry')).toBeNull();
    });
    it('blocks shelter guests and guests over the weekly laundry limit', () => {
        expect(getServiceBookingBlock({ ...guest, shelterGuest: true }, 'shower')).toMatch(/provided at shelter/);
        expect(getServiceBookingBlock(guest, 'laundry', undefined, true)).toMatch(/laundry limit.*Monday/);
        expect(getServiceBookingBlock(guest, 'shower', undefined, true)).toBeNull();
    });
});
