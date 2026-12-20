import { describe, expect, it } from 'vitest';
import { formatCardOverAllocationSummary, holidayCardOverAllocation, holidayRosterProgress } from '../distribution';
import type { HolidayRegistration } from '@/types/holiday';

function makeReg(overrides: Partial<HolidayRegistration> = {}): HolidayRegistration {
    return {
        id: 'reg-1',
        ticketNumber: 225,
        eventYear: 2026,
        parentName: 'Example Parent',
        phone: '(650) 555-0100',
        city: 'Mountain View',
        housingStatus: 'house_apartment',
        incomeRange: '0_40k',
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'en',
        status: 'checked_in',
        groceryCards: 1,
        teenCards: 0,
        checkedInAt: '2026-12-20T18:00:00Z',
        children: [
            { id: 'c1', name: 'Kid A', birthdate: '2018-05-01', age: 8, ageGroup: 'child' },
        ],
        createdAt: '2026-12-01T12:00:00Z',
        updatedAt: '2026-12-20T18:00:00Z',
        ...overrides,
    };
}

describe('formatCardOverAllocationSummary', () => {
    it('returns empty string when within limits and describes exceeded kinds', () => {
        expect(formatCardOverAllocationSummary(1, 1, 0, 0)).toBe('');
        expect(formatCardOverAllocationSummary(2, 1, 0, 0)).toBe('Over GC limit: received 2 Grocery (eligible 1)');
        expect(formatCardOverAllocationSummary(1, 1, 3, 2)).toBe('Over GC limit: received 3 Teen (eligible 2)');
        expect(formatCardOverAllocationSummary(2, 1, 2, 1)).toBe(
            'Over GC limit: received 2 Grocery (eligible 1) and 2 Teen (eligible 1)'
        );
    });
});

describe('holidayCardOverAllocation', () => {
    it('ignores non-checked-in registrations', () => {
        for (const status of ['registered', 'waitlisted', 'cancelled', 'no_show'] as const) {
            expect(holidayCardOverAllocation(makeReg({ status, groceryCards: 5, teenCards: 5 }), '2026-12-20')).toEqual({
                isOverLimit: false,
                groceryEligible: 0,
                teenEligible: 0,
                groceryActual: 0,
                teenActual: 0,
                groceryOver: 0,
                teenOver: 0,
                totalOver: 0,
                summary: '',
            });
        }
    });

    it('flags regular checked-in families exceeding grocery, teen, or both limits', () => {
        expect(holidayCardOverAllocation(makeReg({ groceryCards: 2, teenCards: 0 }), '2026-12-20')).toMatchObject({
            isOverLimit: true,
            groceryEligible: 1,
            teenEligible: 0,
            groceryActual: 2,
            teenActual: 0,
            groceryOver: 1,
            teenOver: 0,
            totalOver: 1,
            summary: 'Over GC limit: received 2 Grocery (eligible 1)',
        });

        const withTeen = makeReg({
            groceryCards: 2,
            teenCards: 3,
            children: [
                { id: 'c1', name: 'Teen 13', birthdate: '2013-06-01', age: 13, ageGroup: 'teen_13' },
            ],
        });
        expect(holidayCardOverAllocation(withTeen, '2026-12-20')).toMatchObject({
            isOverLimit: true,
            groceryEligible: 1,
            teenEligible: 1,
            groceryActual: 2,
            teenActual: 3,
            groceryOver: 1,
            teenOver: 2,
            totalOver: 3,
            summary: 'Over GC limit: received 2 Grocery (eligible 1) and 3 Teen (eligible 1)',
        });
    });

    it('does not flag exact or under-limit allocations', () => {
        expect(holidayCardOverAllocation(makeReg({ groceryCards: 1, teenCards: 0 }), '2026-12-20').isOverLimit).toBe(false);
        expect(holidayCardOverAllocation(makeReg({ groceryCards: 0, teenCards: 0 }), '2026-12-20').isOverLimit).toBe(false);
    });

    it('does not flag a checked-in waitlist family given 1 grocery card, but flags 2', () => {
        expect(
            holidayCardOverAllocation(makeReg({ timeSlot: 'Waitlist', groceryCards: 1, teenCards: 0 }), '2026-12-20').isOverLimit
        ).toBe(false);
        expect(
            holidayCardOverAllocation(makeReg({ timeSlot: 'Waitlist', groceryCards: 2, teenCards: 0 }), '2026-12-20')
        ).toMatchObject({
            isOverLimit: true,
            groceryOver: 1,
            totalOver: 1,
        });
    });

    it('prefers giftCards array counts over fallback columns when present', () => {
        const reg = makeReg({
            groceryCards: 1,
            teenCards: 0,
            giftCards: [
                { kind: 'grocery', brand: 'walmart', amount: 50 },
                { kind: 'grocery', brand: 'safeway', amount: 50 },
            ],
        });
        expect(holidayCardOverAllocation(reg, '2026-12-20')).toMatchObject({
            isOverLimit: true,
            groceryActual: 2,
            groceryOver: 1,
        });
    });

    it('uses checkedInAt Pacific date for age-based teen card eligibility', () => {
        const reg = makeReg({
            checkedInAt: '2026-12-20T18:00:00Z',
            groceryCards: 1,
            teenCards: 2,
            children: [
                { id: 'c1', name: 'Birthday Teen', birthdate: '2011-12-21', age: 15, ageGroup: 'teen_15' },
            ],
        });
        expect(holidayCardOverAllocation(reg, '2026-12-25')).toMatchObject({
            isOverLimit: true,
            teenEligible: 1,
            teenActual: 2,
            teenOver: 1,
        });
    });
});

describe('holidayRosterProgress', () => {
    it('moves families with fewer or zero cards to completed only when marked complete', () => {
        const partial = makeReg({
            groceryCards: 1,
            teenCards: 1,
            recordedCardCount: 2,
            children: [
                { id: 'c1', name: 'Teen 15', birthdate: '2011-05-01', age: 15, ageGroup: 'teen_15' },
            ],
        });
        expect(holidayRosterProgress(partial, '2026-12-20')).toEqual({
            status: 'checked_in',
            recorded: 2,
            total: 3,
            markedComplete: false,
        });
        expect(holidayRosterProgress({ ...partial, cardsCompleted: true }, '2026-12-20')).toEqual({
            status: 'completed',
            recorded: 2,
            total: 3,
            markedComplete: true,
        });

        const zeroCards = makeReg({ groceryCards: 0, teenCards: 0, recordedCardCount: 0 });
        expect(holidayRosterProgress(zeroCards, '2026-12-20')).toEqual({
            status: 'checked_in',
            recorded: 0,
            total: 1,
            markedComplete: false,
        });
        expect(holidayRosterProgress({ ...zeroCards, cardsCompleted: true }, '2026-12-20')).toEqual({
            status: 'completed',
            recorded: 0,
            total: 1,
            markedComplete: true,
        });

        const waitlistZero = makeReg({ timeSlot: 'Waitlist', groceryCards: 0, teenCards: 0, recordedCardCount: 0 });
        expect(holidayRosterProgress({ ...waitlistZero, cardsCompleted: true }, '2026-12-20')).toEqual({
            status: 'completed',
            recorded: 0,
            total: 0,
            markedComplete: true,
        });
    });
});
