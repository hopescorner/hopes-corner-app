import { describe, expect, it } from 'vitest';
import {
    WALMART_SHOWER_GC_DEFAULT_STAFF,
    WALMART_SHOWER_GC_STAFF,
    getSerialLast4,
    getWalmartShowerGiftCardSeason,
    isWalmartShowerGiftCardSeason,
    normalizeWalmartStaffName,
    validateWalmartGiftCardSerial,
} from '../walmartGiftCards';

describe('walmartGiftCards helpers', () => {
    it('enables gift cards only in December and January', () => {
        expect(isWalmartShowerGiftCardSeason('2026-12-01')).toBe(true);
        expect(isWalmartShowerGiftCardSeason('2026-12-31')).toBe(true);
        expect(isWalmartShowerGiftCardSeason('2027-01-01')).toBe(true);
        expect(isWalmartShowerGiftCardSeason('2027-01-31')).toBe(true);
        expect(isWalmartShowerGiftCardSeason('2027-02-01')).toBe(false);
        expect(isWalmartShowerGiftCardSeason('2026-11-30')).toBe(false);
        expect(isWalmartShowerGiftCardSeason('2026-07-15')).toBe(false);
    });

    it('groups December and following January under the same dynamic season', () => {
        expect(getWalmartShowerGiftCardSeason('2026-12-21')).toBe('2026-2027');
        expect(getWalmartShowerGiftCardSeason('2027-01-15')).toBe('2026-2027');
        expect(getWalmartShowerGiftCardSeason('2027-12-05')).toBe('2027-2028');
        expect(getWalmartShowerGiftCardSeason('2028-01-20')).toBe('2027-2028');
        expect(getWalmartShowerGiftCardSeason('2027-05-01')).toBeNull();
    });

    it('defaults staff to Isabelle and accepts only Araceli, Isabelle, or Priscilla', () => {
        expect(WALMART_SHOWER_GC_DEFAULT_STAFF).toBe('Isabelle');
        expect(WALMART_SHOWER_GC_STAFF).toEqual(['Araceli', 'Isabelle', 'Priscilla']);
        expect(normalizeWalmartStaffName(undefined)).toBe('Isabelle');
        expect(normalizeWalmartStaffName('')).toBe('Isabelle');
        expect(normalizeWalmartStaffName('Araceli')).toBe('Araceli');
        expect(normalizeWalmartStaffName('Priscilla')).toBe('Priscilla');
        expect(normalizeWalmartStaffName('Other')).toBeNull();
    });

    it('validates card serials and extracts last 4 digits without hyphens', () => {
        expect(validateWalmartGiftCardSerial('874586-0001-0099')).toBeNull();
        expect(validateWalmartGiftCardSerial('https://walmart.com/gc/1234')).toBeNull();
        expect(validateWalmartGiftCardSerial('123')).toMatch(/at least 4/i);
        expect(validateWalmartGiftCardSerial('1234 5678')).toMatch(/spaces/i);
        expect(validateWalmartGiftCardSerial('a'.repeat(121))).toMatch(/too long/i);
        expect(getSerialLast4('874586-0001-0099')).toBe('0099');
    });
});
