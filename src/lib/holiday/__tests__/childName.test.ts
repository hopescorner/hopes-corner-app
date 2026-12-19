import { describe, it, expect } from 'vitest';
import { normalizeHolidayChildName } from '../childName';

describe('normalizeHolidayChildName', () => {
    it('title-cases lowercase and uppercase names', () => {
        expect(normalizeHolidayChildName('mary jane')).toBe('Mary Jane');
        expect(normalizeHolidayChildName('JOSE GARCIA')).toBe('Jose Garcia');
    });

    it('capitalizes single-word last names', () => {
        expect(normalizeHolidayChildName('hernandez')).toBe('Hernandez');
        expect(normalizeHolidayChildName('CASTILLO')).toBe('Castillo');
    });

    it('capitalizes hyphenated and apostrophe names', () => {
        expect(normalizeHolidayChildName("o'brien-smith")).toBe("O'Brien-Smith");
        expect(normalizeHolidayChildName('jean-luc')).toBe('Jean-Luc');
        expect(normalizeHolidayChildName('d\u2019angelo')).toBe('D\u2019Angelo');
    });

    it('trims and collapses whitespace', () => {
        expect(normalizeHolidayChildName('  ana   maria\t lopez  ')).toBe('Ana Maria Lopez');
    });

    it('preserves intentional mixed-case names', () => {
        expect(normalizeHolidayChildName('McDonald')).toBe('McDonald');
        expect(normalizeHolidayChildName('DeLaCruz')).toBe('DeLaCruz');
    });

    it('handles accented letters and initials', () => {
        expect(normalizeHolidayChildName('jos\u00e9 luis')).toBe('Jos\u00e9 Luis');
        expect(normalizeHolidayChildName('j. r. smith')).toBe('J. R. Smith');
    });

    it('returns an empty string for missing values', () => {
        expect(normalizeHolidayChildName('')).toBe('');
        expect(normalizeHolidayChildName(null)).toBe('');
        expect(normalizeHolidayChildName(undefined)).toBe('');
    });
});
