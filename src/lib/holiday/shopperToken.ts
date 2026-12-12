import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { holidayTokenSecret } from './tokenSecret';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { HolidayAgeGroup } from '@/types/holiday';

export interface HolidayShopperChild {
    id: string;
    age: number;
    ageGroup: HolidayAgeGroup;
    gender?: string;
}

export interface HolidayShopperPayload {
    v: 1;
    ticketNumber: number;
    timeSlot: string;
    children: HolidayShopperChild[];
    iat: number;
}

export function generateHolidayShopperToken(payload: {
    ticketNumber: number;
    timeSlot: string;
    children: HolidayShopperChild[];
}): string {
    const fullPayload: HolidayShopperPayload = {
        v: 1,
        ticketNumber: payload.ticketNumber,
        timeSlot: payload.timeSlot,
        children: payload.children.map((c) => ({
            id: c.id,
            age: c.age,
            ageGroup: c.ageGroup,
            ...(c.gender ? { gender: c.gender } : {}),
        })),
        iat: Math.floor(Date.now() / 1000),
    };
    // Compress the same checklist schema, keeping child IDs stable for saved progress.
    const encoded = deflateRawSync(JSON.stringify(fullPayload)).toString('base64url');
    const signed = 'HCS2.' + encoded;
    const signature = createHmac('sha256', holidayTokenSecret()).update(signed).digest('base64url');
    return signed + '.' + signature;
}

export function verifyHolidayShopperToken(
    token: string
): { valid: true; payload: HolidayShopperPayload } | { valid: false; error: string } {
    if (!token || typeof token !== 'string') {
        return { valid: false, error: 'Empty or invalid token format' };
    }
    const parts = token.trim().split('.');
    if (parts.length !== 3 || !['HCS1', 'HCS2'].includes(parts[0])) {
        return { valid: false, error: 'Invalid shopper token header' };
    }
    const [, encodedPayload, providedSignature] = parts;
    const secret = holidayTokenSecret();
    const compressed = parts[0] === 'HCS2';
    const expectedSignature = createHmac('sha256', secret)
        .update(compressed ? 'HCS2.' + encodedPayload : encodedPayload)
        .digest(compressed ? 'base64url' : 'hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf-8');
    const providedBuf = Buffer.from(providedSignature, 'utf-8');
    if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
        return { valid: false, error: 'Invalid signature - token has been tampered with' };
    }

    try {
        const raw = Buffer.from(encodedPayload, 'base64url');
        const decoded = compressed ? inflateRawSync(raw, { maxOutputLength: 32_768 }) : raw;
        const payload = JSON.parse(decoded.toString('utf8')) as HolidayShopperPayload;
        if (payload.v !== 1 || !payload.ticketNumber || !Array.isArray(payload.children)) {
            return { valid: false, error: 'Malformed shopper token payload' };
        }
        return { valid: true, payload };
    } catch {
        return { valid: false, error: 'Failed to decode shopper payload' };
    }
}
