import { describe, expect, it } from 'vitest';
import {
    WALMART_SHOWER_GC_DEFAULT_STAFF,
    WALMART_SHOWER_GC_SEASON_LIMIT,
    WALMART_SHOWER_GC_STAFF,
    buildWalmartGiftCardReportCsv,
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

    it('builds CSV report with totals, staff counts, and neutralized formulas', () => {
        expect(WALMART_SHOWER_GC_SEASON_LIMIT).toBe(30);
        const csv = buildWalmartGiftCardReportCsv({
            season: '2026-2027',
            limit: 30,
            issuedCount: 2,
            remainingCount: 28,
            totalAmount: 50,
            byStaff: {
                Araceli: { count: 1, amount: 25 },
                Isabelle: { count: 1, amount: 25 },
                Priscilla: { count: 0, amount: 0 },
            },
            rows: [
                {
                    index: 1,
                    id: 'gc-1',
                    guestId: 'g-1',
                    guestExternalId: 'G101',
                    guestName: '=Alex, Rivera',
                    serial: '874586-0001-0001',
                    amount: 25,
                    handedOutBy: 'Isabelle',
                    recordedBy: 'staff@test.org',
                    issuedAt: '2026-12-21T18:00:00Z',
                },
                {
                    index: 2,
                    id: 'gc-2',
                    guestId: 'g-2',
                    guestExternalId: 'G102',
                    guestName: 'Jamie Lee',
                    serial: '874586-0001-0002',
                    amount: 25,
                    handedOutBy: 'Araceli',
                    recordedBy: 'staff@test.org',
                    issuedAt: '2026-12-21T18:05:00Z',
                },
            ],
        });
        expect(csv).toContain('"\'=Alex, Rivera"');
        expect(csv).toContain('874586-0001-0001');
        expect(csv).toContain('Total Cards Issued,2');
        expect(csv).toContain('Remaining Cards,28');
        expect(csv).toContain('Total Dollar Value ($),50.00');
        expect(csv).toContain('Handed Out by Araceli,1 cards,$25.00');
    });
});
