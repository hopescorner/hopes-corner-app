import { describe, expect, it } from 'vitest';
import { fillMissingHolidayCardBrands, inferHolidayCardBrand } from '../giftCardBrands';
import type { HolidayCardNumbers } from '@/types/holiday';

describe('inferHolidayCardBrand', () => {
    it('detects Walmart cards from 30-digit and SC-prefixed serials', () => {
        expect(inferHolidayCardBrand('874586051340006351738606130313', 'grocery')).toBe('walmart');
        expect(inferHolidayCardBrand('874586051340006318811151353919', 'teen')).toBe('walmart');
        expect(inferHolidayCardBrand('SC87458605236051553', 'teen')).toBe('walmart');
        expect(inferHolidayCardBrand('  sc-87458605236051553 ', 'grocery')).toBe('walmart');
    });

    it('detects Target cards from all confirmed barcode formats', () => {
        expect(inferHolidayCardBrand('0418178169067378101041913605', 'teen')).toBe('target');
        expect(inferHolidayCardBrand('0418180034880001009471629105', 'teen')).toBe('target');
        expect(inferHolidayCardBrand('04200001462801007900126144', 'teen')).toBe('target');
        expect(inferHolidayCardBrand('at305170896', 'teen')).toBe('target');
        expect(inferHolidayCardBrand('AT-305170898', 'grocery')).toBe('target');
        expect(inferHolidayCardBrand('196742075636058120066829455524', 'teen')).toBe('target');
    });

    it('detects Safeway cards only for grocery and only with the full Safeway prefix', () => {
        expect(inferHolidayCardBrand('799366968676394252225297234659', 'grocery')).toBe('safeway');
        expect(inferHolidayCardBrand('799366968676394252225297234659', 'teen')).toBeNull();
        expect(inferHolidayCardBrand('799366937726058120046220783880', 'grocery')).toBeNull();
        expect(inferHolidayCardBrand('799366937726058120046220783880', 'teen')).toBeNull();
    });

    it('returns null for short or unrecognized serials', () => {
        expect(inferHolidayCardBrand('0001', 'teen')).toBeNull();
        expect(inferHolidayCardBrand('001234', 'grocery')).toBeNull();
        expect(inferHolidayCardBrand('874586123', 'grocery')).toBeNull();
        expect(inferHolidayCardBrand('at12345', 'teen')).toBeNull();
    });
});

describe('fillMissingHolidayCardBrands', () => {
    it('fills missing and null brands without overwriting existing or custom brands', () => {
        const input: HolidayCardNumbers = {
            grocery: [
                '799366968676394252225297234659',
                '874586051340006351738606130313',
                '04200001462801007900126144',
            ],
            teen: [
                'SC87458605236051553',
                'at305170896',
                '001234',
            ],
            brands: {
                grocery: [null, 'target', 'custom'],
                teen: ['walmart'],
            },
            custom: {
                grocery: [null, null, { name: 'Costco', amount: 75 }],
                teen: [null, null, null],
            },
        };

        const result = fillMissingHolidayCardBrands(input);
        expect(result).toEqual({
            ...input,
            brands: {
                grocery: ['safeway', 'target', 'custom'],
                teen: ['walmart', 'target', null],
            },
        });
        expect(input.brands?.grocery).toEqual([null, 'target', 'custom']);
        expect(input.brands?.teen).toEqual(['walmart']);
    });

    it('fills brands when brands property is omitted', () => {
        const input: HolidayCardNumbers = {
            grocery: ['799366968676394252225297234659'],
            teen: ['04200001462801007900126144'],
        };
        expect(fillMissingHolidayCardBrands(input)).toEqual({
            ...input,
            brands: {
                grocery: ['safeway'],
                teen: ['target'],
            },
        });
    });

    it('returns the exact same reference when nothing changes', () => {
        const unrecognized: HolidayCardNumbers = { grocery: ['001234'], teen: ['567890'] };
        expect(fillMissingHolidayCardBrands(unrecognized)).toBe(unrecognized);

        const alreadyLabeled: HolidayCardNumbers = {
            grocery: ['874586051340006351738606130313'],
            teen: ['04200001462801007900126144'],
            brands: { grocery: ['walmart'], teen: ['target'] },
        };
        expect(fillMissingHolidayCardBrands(alreadyLabeled)).toBe(alreadyLabeled);
    });
});
