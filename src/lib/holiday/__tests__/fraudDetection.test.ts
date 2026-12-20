import { describe, expect, it } from 'vitest';
import {
    evaluateHolidayRegistrationFraud,
    findSameYearPhoneMatch,
    hasSameYearPhoneDuplicate,
    type HistoricalHolidayRegistration,
} from '@/lib/holiday/fraudDetection';

describe('holiday fraudDetection', () => {
    const referenceDate = '2027-12-20';

    const prior2026Family: HistoricalHolidayRegistration = {
        id: 'reg-2026-1',
        eventYear: 2026,
        ticketNumber: 12,
        parentName: 'Maria Gonzalez',
        phone: '(650) 555-0100',
        status: 'checked_in',
        children: [
            { name: 'Sofia Gonzalez', birthdate: '2016-04-10', age: 10, school: 'Castro' },
            { name: 'Mateo Gonzalez', birthdate: '2019-08-22', age: 7, school: 'Castro' },
        ],
    };

    describe('hasSameYearPhoneDuplicate', () => {
        const regs: HistoricalHolidayRegistration[] = [
            { ...prior2026Family, eventYear: 2026, status: 'checked_in' },
            {
                id: 'reg-2027-cancelled',
                eventYear: 2027,
                ticketNumber: 5,
                parentName: 'Other',
                phone: '650-555-0200',
                status: 'cancelled',
                children: [],
            },
            {
                id: 'reg-2027-active',
                eventYear: 2027,
                ticketNumber: 6,
                parentName: 'Active',
                phone: '(650) 555-0300',
                status: 'registered',
                children: [],
            },
        ];

        it('detects normalized duplicate phone in the same year', () => {
            expect(hasSameYearPhoneDuplicate('6505550300', regs, 2027)).toBe(true);
            expect(hasSameYearPhoneDuplicate('+1 (650) 555-0300', regs, 2027)).toBe(true);
        });

        it('ignores prior-year and cancelled registrations', () => {
            expect(hasSameYearPhoneDuplicate('6505550100', regs, 2027)).toBe(false);
            expect(hasSameYearPhoneDuplicate('6505550200', regs, 2027)).toBe(false);
        });

        it('returns matching registration with reviewStatus via findSameYearPhoneMatch', () => {
            const held: HistoricalHolidayRegistration = {
                id: 'reg-2027-held',
                eventYear: 2027,
                ticketNumber: 8,
                parentName: 'Held Family',
                phone: '650-555-0400',
                status: 'registered',
                reviewStatus: 'needs_review',
                children: [],
            };
            expect(findSameYearPhoneMatch('(650) 555-0400', [...regs, held], 2027)?.reviewStatus).toBe('needs_review');
            expect(findSameYearPhoneMatch('(650) 555-9999', [...regs, held], 2027)).toBeNull();
        });
    });

    describe('evaluateHolidayRegistrationFraud', () => {
        it('allows returning family with exact matching birthdates', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '6505550100',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2016-04-10', age: 11, school: 'Castro' },
                    { name: 'Mateo Gonzalez', birthdate: '2019-08-22', age: 8, school: 'Castro' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('none');
            expect(result.flags).toEqual([]);
        });

        it('flags prior-year birthdate mismatch when matched by phone', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '650-555-0100',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2012-04-10', age: 15, school: 'MVHS' },
                    { name: 'Mateo Gonzalez', birthdate: '2019-08-22', age: 8, school: 'Castro' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toContain('prior_year_birthdate_mismatch');
            const mismatch = result.flags.find((f) => f.code === 'prior_year_birthdate_mismatch');
            expect(mismatch?.priorYear).toBe(2026);
            expect(mismatch?.message).toContain('04/10/2012');
            expect(mismatch?.message).toContain('04/10/2016');
        });

        it('flags prior-year birthdate mismatch when phone changed but parent and child match', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'maria  gonzalez',
                phone: '(650) 555-9999',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2011-04-10', age: 16, school: 'MVHS' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toContain('prior_year_birthdate_mismatch');
        });

        it('allows 1 new newborn/infant (age <= 1) for a returning family', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '6505550100',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2016-04-10', age: 11, school: 'Castro' },
                    { name: 'Mateo Gonzalez', birthdate: '2019-08-22', age: 8, school: 'Castro' },
                    { name: 'Luna Gonzalez', birthdate: '2027-06-01', age: 0, school: 'not_in_school' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('none');
            expect(result.flags).toEqual([]);
        });

        it('flags adding more than 1 new child for a returning family', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '6505550100',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2016-04-10', age: 11, school: 'Castro' },
                    { name: 'Baby A', birthdate: '2027-05-01', age: 0, school: 'not_in_school' },
                    { name: 'Baby B', birthdate: '2027-05-01', age: 0, school: 'not_in_school' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toContain('prior_year_too_many_new_children');
        });

        it('flags adding an older unlisted child (age >= 2) for a returning family', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '6505550100',
                children: [
                    { name: 'Sofia Gonzalez', birthdate: '2016-04-10', age: 11, school: 'Castro' },
                    { name: 'Cousin Leo', birthdate: '2022-03-15', age: 5, school: 'Castro' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toContain('prior_year_older_unlisted_child');
        });

        it('treats minor spelling change with exact matching prior birthdate as returning child', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Maria Gonzalez',
                phone: '6505550100',
                children: [
                    { name: 'Sophia Gonzalez', birthdate: '2016-04-10', age: 11, school: 'Castro' },
                    { name: 'Mateo Gonzalez', birthdate: '2019-08-22', age: 8, school: 'Castro' },
                ],
                existingRegistrations: [prior2026Family],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('none');
            expect(result.flags).toEqual([]);
        });

        it('flags a child already registered under another ticket in the same year', () => {
            const sameYearOther: HistoricalHolidayRegistration = {
                id: 'reg-2027-44',
                eventYear: 2027,
                ticketNumber: 44,
                parentName: 'Juan Perez',
                phone: '6505550888',
                status: 'registered',
                children: [
                    { name: 'Daniel Perez', birthdate: '2018-02-14', age: 9, school: 'Landels' },
                ],
            };

            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Elena Perez',
                phone: '6505550777',
                children: [
                    { name: 'daniel  perez', birthdate: '2018-02-14', age: 9, school: 'Landels' },
                ],
                existingRegistrations: [sameYearOther],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            const flag = result.flags.find((f) => f.code === 'shared_child_across_families');
            expect(flag?.relatedTicketNumber).toBe(44);
            expect(flag?.message).toContain('Ticket #44');
        });

        it('flags siblings born 3 months apart as impossible_sibling_gap without duplicating birthdates_within_year', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'New Family',
                phone: '6505550444',
                children: [
                    { name: 'Kid One', birthdate: '2018-01-10', age: 9, school: 'Landels' },
                    { name: 'Kid Two', birthdate: '2018-04-12', age: 9, school: 'Landels' },
                ],
                existingRegistrations: [],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toEqual(['impossible_sibling_gap']);
            expect(result.flags[0].severity).toBe('high');
            expect(result.flags[0].message).toContain('3 months apart');
        });

        it('flags twins as same_birthdate and not impossible_sibling_gap', () => {
            const result = evaluateHolidayRegistrationFraud({
                currentYear: 2027,
                parentName: 'Twin Family',
                phone: '6505550555',
                children: [
                    { name: 'Twin A', birthdate: '2018-05-10', age: 9, school: 'Landels' },
                    { name: 'Twin B', birthdate: '2018-05-10', age: 9, school: 'Landels' },
                ],
                existingRegistrations: [],
                referenceDate,
            });

            expect(result.reviewStatus).toBe('needs_review');
            expect(result.flags.map((f) => f.code)).toEqual(['same_birthdate']);
            expect(result.flags[0].severity).toBe('medium');
        });
    });
});
