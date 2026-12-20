import { describe, expect, it } from 'vitest';
import { getHolidayEventYear } from '@/lib/holiday/constants';

describe('getHolidayEventYear', () => {
    it('keeps the Pacific year before midnight PST even after UTC midnight', () => {
        expect(getHolidayEventYear(new Date('2027-01-01T07:30:00Z'))).toBe(2026);
    });

    it('rolls over to the new year at midnight PST', () => {
        expect(getHolidayEventYear(new Date('2027-01-01T08:30:00Z'))).toBe(2027);
    });
});
