import { describe, expect, it } from 'vitest';
import { formatHolidayPhone, normalizeHolidayPhoneDigits } from '../phone';

describe('holiday phone helpers', () => {
    it('formats a 10-digit number for display', () => {
        expect(formatHolidayPhone('6505550123')).toBe('(650) 555-0123');
        expect(formatHolidayPhone('650555')).toBe('(650) 555');
        expect(formatHolidayPhone('650')).toBe('650');
    });

    it('strips a leading +1 before formatting', () => {
        expect(normalizeHolidayPhoneDigits('+1 (650) 555-0123')).toBe('6505550123');
        expect(formatHolidayPhone('+1 (650) 555-0123')).toBe('(650) 555-0123');
        expect(formatHolidayPhone('16505550123')).toBe('(650) 555-0123');
    });

    it('caps input at 10 national digits', () => {
        expect(normalizeHolidayPhoneDigits('650555012399')).toBe('6505550123');
        expect(formatHolidayPhone('650555012399')).toBe('(650) 555-0123');
    });
});
