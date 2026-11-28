import { describe, it, expect } from 'vitest';
import { analyzeHolidayChildrenSuspicion } from '../suspiciousEntries';

describe('analyzeHolidayChildrenSuspicion', () => {
    const ref = new Date(2026, 10, 28); // 2026-11-28

    it('returns non-suspicious for normal sibling spacing and genuine infants not in school', () => {
        const result = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Diego Sample', birthdate: '2012-04-10', age: 14, school: 'Graham Middle' },
                { name: 'Clara Sample', birthdate: '2014-03-26', age: 12, school: 'Graham Middle' },
                { name: 'Baby Sample', birthdate: '2026-08-16', age: 0, school: 'not_in_school' },
            ],
            ref
        );

        expect(result.isSuspicious).toBe(false);
        expect(result.reasons).toEqual([]);
        expect(result.flaggedChildIndices.size).toBe(0);
    });

    it('flags two children with current-year birthdates 2 months apart and explains why', () => {
        const result = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Nora Example', birthdate: '2026-10-16', age: 0 },
                { name: 'Clara Example', birthdate: '2014-03-26', age: 12 },
                { name: 'Diego Example', birthdate: '2012-04-10', age: 14 },
                { name: 'Leo Example', birthdate: '2026-08-16', age: 0 },
            ],
            ref
        );

        expect(result.isSuspicious).toBe(true);
        expect(Array.from(result.flaggedChildIndices)).toEqual([0, 3]);
        expect(result.reasons).toHaveLength(1);
        expect(result.reasons[0].code).toBe('birthdates_within_year');
        expect(result.reasons[0].message).toBe(
            'Nora Example (10/16/2026) & Leo Example (08/16/2026) have birthdates 2 months apart in 2026 — likely current-year typo'
        );
    });

    it('flags non-current-year siblings less than 9 months apart and within the same year with distinct reasons', () => {
        const closeSiblings = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Sofia', birthdate: '2019-02-10', age: 7 },
                { name: 'Mateo', birthdate: '2019-05-18', age: 7 },
            ],
            ref
        );
        expect(closeSiblings.isSuspicious).toBe(true);
        expect(closeSiblings.reasons[0].message).toContain('less than 9 months apart');

        const sameYearSiblings = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Leo', birthdate: '2018-01-10', age: 8 },
                { name: 'Mia', birthdate: '2018-11-20', age: 8 },
            ],
            ref
        );
        expect(sameYearSiblings.isSuspicious).toBe(true);
        expect(sameYearSiblings.reasons[0].message).toContain('within the same year');
    });

    it('distinguishes identical birthdates as possible twins or current-year typo', () => {
        const twins = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Alex', birthdate: '2016-04-12', age: 10 },
                { name: 'Sam', birthdate: '2016-04-12', age: 10 },
            ],
            ref
        );
        expect(twins.isSuspicious).toBe(true);
        expect(twins.reasons[0].code).toBe('same_birthdate');
        expect(twins.reasons[0].message).toBe(
            'Alex & Sam share the same birthdate (04/12/2016) — confirm twins or duplicate entry'
        );
    });

    it('summarizes 3+ clustered children into a single readable reason', () => {
        const cluster3 = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Kid A', birthdate: '2026-03-15', age: 0 },
                { name: 'Kid B', birthdate: '2026-05-14', age: 0 },
                { name: 'Kid C', birthdate: '2026-10-19', age: 0 },
            ],
            ref
        );
        expect(cluster3.isSuspicious).toBe(true);
        expect(cluster3.reasons).toHaveLength(1);
        expect(cluster3.reasons[0].message).toContain('3 children have birthdates in 2026');
    });

    it('flags a single infant (age 0–1) who has a school name listed', () => {
        const singleInfantSchool = analyzeHolidayChildrenSuspicion(
            [
                {
                    name: 'Nora Example',
                    birthdate: '2026-10-16',
                    age: 0,
                    school: 'Castro Elementary',
                },
            ],
            ref
        );

        expect(singleInfantSchool.isSuspicious).toBe(true);
        expect(singleInfantSchool.reasons[0].code).toBe('infant_with_school');
        expect(singleInfantSchool.reasons[0].message).toBe(
            'Nora Example is age 0 (10/16/2026) with school "Castro Elementary" — check birth year'
        );
    });

    it('flags duplicate child names on the same registration', () => {
        const duplicateName = analyzeHolidayChildrenSuspicion(
            [
                { name: 'Jordan Tester', birthdate: '2015-03-10', age: 11 },
                { name: '  jordan tester ', birthdate: '2018-07-20', age: 8 },
            ],
            ref
        );

        expect(duplicateName.isSuspicious).toBe(true);
        expect(duplicateName.reasons[0].code).toBe('duplicate_child_name');
        expect(duplicateName.reasons[0].message).toContain('"Jordan Tester" is listed 2 times');
    });
});
