import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { findNextAvailableShowerSlot, findNextAvailableLaundrySlot } from '../nextAvailableSlot';
import { generateShowerSlots, generateLaundrySlots } from '../serviceSlots';
import { MAX_GUESTS_PER_SHOWER_SLOT } from '@/lib/constants/constants';
import { todayPacificDateString } from '@/lib/utils/date';

describe('nextAvailableSlot', () => {
    afterEach(() => vi.useRealTimers());
    it.each([
        ['shower', findNextAvailableShowerSlot, { slotTime: '08:30' }],
        ['laundry', findNextAvailableLaundrySlot, { slotLabel: '08:30 - 10:00' }],
    ] as const)('uses the target Saturday schedule for %s even when today is Monday', (_service, find, expected) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-09T18:00:00Z'));
        expect(find([], () => false, '2026-11-14')).toMatchObject(expected);
    });
    const today = todayPacificDateString();
    beforeEach(() => {
        // Before the first slot of the day.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(`${today}T06:00:00-08:00`));
    });

    it('skips slots that started more than 10 minutes ago', () => {
        const at = (time: string) => new Date(`2026-12-21T${time}:00-08:00`).getTime();
        const shower = (time: string) => findNextAvailableShowerSlot([], () => false, '2026-12-21', undefined, at(time))?.slotTime;
        const laundry = (time: string) => findNextAvailableLaundrySlot([], () => false, '2026-12-21', undefined, at(time))?.slotLabel;
        expect(shower('11:00')).toBe('11:00');
        expect(shower('11:09')).toBe('11:00');
        expect(shower('11:10')).toBe('11:30');
        expect(shower('12:10')).toBeUndefined();
        expect(laundry('08:39')).toBe('08:30 - 09:45');
        expect(laundry('08:40')).toBe('09:00 - 10:15');
        expect(laundry('09:40')).toBeUndefined();
    });
    const isSlotBlocked = () => false;
    // Slot schedules depend on the weekday of the Pacific service day — derive
    // from the same Pacific date the functions under test use, not from the
    // system-local clock (which is a different day in UTC after midnight).
    const showerSlots = generateShowerSlots(new Date(`${today}T12:00:00`));
    const laundrySlots = generateLaundrySlots(new Date(`${today}T12:00:00`));

    describe('findNextAvailableShowerSlot', () => {
        it('returns the earliest open slot when no records exist', () => {
            const result = findNextAvailableShowerSlot([], isSlotBlocked, today);
            expect(result).not.toBeNull();
            expect(result?.slotTime).toBe(showerSlots[0]);
        });

        it('skips full slots and picks next available', () => {
            const firstSlot = showerSlots[0];
            const records = Array.from({ length: MAX_GUESTS_PER_SHOWER_SLOT }, (_, i) => ({
                id: `rec-${i}`,
                guestId: `guest-${i}`,
                date: today,
                slotTime: firstSlot,
                status: 'booked',
            }));

            const result = findNextAvailableShowerSlot(records, isSlotBlocked, today);
            expect(result?.slotTime).toBe(showerSlots[1]);
        });

        it('skips blocked slots', () => {
            const blockedChecker = (_type: any, slot: string) => slot === showerSlots[0];
            const result = findNextAvailableShowerSlot([], blockedChecker, today);
            expect(result?.slotTime).toBe(showerSlots[1]);
        });

        it('treats a half-blocked slot with one occupant as full', () => {
            const firstSlot = showerSlots[0];
            const records = [{
                id: 'rec-1',
                guestId: 'guest-1',
                date: today,
                slotTime: firstSlot,
                status: 'booked',
            }];
            const capacityFn = (_service: any, slot: string) => (slot === firstSlot ? 1 : MAX_GUESTS_PER_SHOWER_SLOT);
            const result = findNextAvailableShowerSlot(records, () => false, today, capacityFn);
            expect(result?.slotTime).toBe(showerSlots[1]);
        });

        it('still offers a half-blocked slot when its one spot is free', () => {
            const firstSlot = showerSlots[0];
            const capacityFn = (_service: any, slot: string) => (slot === firstSlot ? 1 : MAX_GUESTS_PER_SHOWER_SLOT);
            const result = findNextAvailableShowerSlot([], () => false, today, capacityFn);
            expect(result?.slotTime).toBe(firstSlot);
        });

        it('returns null when all slots are full', () => {
            const records: any[] = [];
            showerSlots.forEach((slot, slotIdx) => {
                for (let i = 0; i < MAX_GUESTS_PER_SHOWER_SLOT; i++) {
                    records.push({
                        id: `rec-${slotIdx}-${i}`,
                        guestId: `guest-${slotIdx}-${i}`,
                        date: today,
                        slotTime: slot,
                        status: 'booked',
                    });
                }
            });

            const result = findNextAvailableShowerSlot(records, isSlotBlocked, today);
            expect(result).toBeNull();
        });
    });

    describe('findNextAvailableLaundrySlot', () => {
        it('returns the earliest open onsite laundry slot', () => {
            const result = findNextAvailableLaundrySlot([], isSlotBlocked, today);
            expect(result).not.toBeNull();
            expect(result?.slotLabel).toBe(laundrySlots[0]);
        });

        it('skips occupied laundry slot', () => {
            const firstSlot = laundrySlots[0];
            const records = [{
                id: 'laundry-1',
                guestId: 'guest-1',
                date: today,
                type: 'onsite',
                slotTime: firstSlot,
                status: 'waiting',
            }];

            const result = findNextAvailableLaundrySlot(records, isSlotBlocked, today);
            expect(result?.slotLabel).toBe(laundrySlots[1]);
        });

        it('ignores offsite laundry records when evaluating onsite slots', () => {
            const records = [{
                id: 'laundry-offsite',
                guestId: 'guest-1',
                date: today,
                type: 'offsite',
                slotTime: laundrySlots[0],
                status: 'pending',
            }];

            const result = findNextAvailableLaundrySlot(records, isSlotBlocked, today);
            expect(result?.slotLabel).toBe(laundrySlots[0]);
        });

        it('handles DB row properties (time, laundryType, dateKey)', () => {
            const records = [{
                id: 'laundry-db',
                guestId: 'guest-1',
                dateKey: today,
                laundryType: 'onsite',
                time: laundrySlots[0],
                status: 'waiting',
            }];

            const result = findNextAvailableLaundrySlot(records, isSlotBlocked, today);
            expect(result?.slotLabel).toBe(laundrySlots[1]);
        });
    });
});
