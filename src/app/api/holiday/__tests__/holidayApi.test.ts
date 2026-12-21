import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { calculateAge } from '@/lib/holiday/ageGroups';
import { verifyHolidayShopperToken } from '@/lib/holiday/shopperToken';

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockAuth = vi.fn();

function mockRegistrationMutation(status: string, timeSlot = 'Waitlist') {
    let row: {
        id: string;
        status: string;
        time_slot: string;
        updated_at: string;
        checked_in_by: string | null;
        checked_in_at: string | null;
        grocery_cards: number;
        teen_cards: number;
        notes: string | null;
    } | null = {
        id: 'reg-1', status, time_slot: timeSlot, updated_at: '2026-12-20T18:01:00Z',
        checked_in_by: 'Original staff', checked_in_at: '2026-12-20T18:00:00Z',
        grocery_cards: 2, teen_cards: 3, notes: 'Event note',
    };
    mockRpc.mockImplementation(async (name, args) => {
        if (name === 'undo_holiday_check_in') {
            const matches = row && row.id === args.p_id &&
                args.p_year === 2026 &&
                row.status === 'checked_in' &&
                (!args.p_expected || args.p_expected === row.updated_at);
            if (!matches || !row) return { data: null, error: null };
            const isWaitlist = row.time_slot === 'Waitlist';
            row = {
                ...row,
                status: isWaitlist ? 'waitlisted' : 'registered',
                checked_in_at: null,
                checked_in_by: null,
                grocery_cards: isWaitlist ? 0 : 1,
                teen_cards: isWaitlist ? 0 : 1,
                notes: null,
                updated_at: '2026-12-20T18:02:00Z',
            };
            return { data: row, error: null };
        }
        expect(name).toBe('save_holiday_check_in');
        const matches = row && row.id === args.p_id &&
            (!args.p_expected || args.p_expected === row.updated_at) &&
            (args.p_editing ? row.status === 'checked_in' : ['registered', 'waitlisted'].includes(row.status));
        if (!matches || !row) return { data: null, error: null };
        row.status = 'checked_in';
        return { data: { ...row, notes: args.p_notes, grocery_cards: args.p_grocery, teen_cards: args.p_teen }, error: null };
    });
    mockFrom.mockImplementation(() => {
        let matches = true;
        let updates: Partial<NonNullable<typeof row>> | null = null;
        let deleting = false;
        function execute() {
            if (!matches || !row) return { data: null, error: null };
            const data = { ...row, ...updates };
            row = deleting ? null : data;
            return { data, error: null };
        }
        const query = {
            update: (values: Partial<NonNullable<typeof row>>) => { updates = values; return query; },
            delete: () => { deleting = true; return query; },
            eq: (key: keyof NonNullable<typeof row>, value: string) => {
                matches = matches && row?.[key] === value;
                return query;
            },
            in: (key: keyof NonNullable<typeof row>, values: string[]) => {
                matches = matches && !!row && values.includes(row[key]);
                return query;
            },
            select: () => query,
            single: async () => execute(),
            maybeSingle: async () => execute(),
            then: (resolve: (result: ReturnType<typeof execute>) => void) => resolve(execute()),
        };
        return query;
    });
    return () => row?.status;
}

vi.mock('@/lib/holiday/server', () => ({
    getHolidayServiceClient: vi.fn(() => ({
        rpc: mockRpc,
        from: mockFrom,
    })),
}));

vi.mock('@/lib/auth/config', () => ({
    auth: () => mockAuth(),
}));

describe('Holiday API Routes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXTAUTH_SECRET = 'holiday-api-test-secret';
        mockAuth.mockResolvedValue({
            user: { id: 'staff-1', name: 'Staff User', email: 'staff@example.com', role: 'staff' },
        });
        mockRpc.mockImplementation((functionName: string) => {
            if (functionName === 'consume_holiday_registration_attempt') {
                return Promise.resolve({ data: true, error: null });
            }
            return Promise.resolve({ data: null, error: null });
        });
        mockFrom.mockImplementation(() => ({
            select: () => ({
                neq: () => Promise.resolve({ data: [], error: null }),
            }),
            update: () => ({
                eq: () => Promise.resolve({ error: null }),
            }),
        }));
    });

    describe('POST /api/holiday/register', () => {
        it('validates missing required fields', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({}),
            });

            const res = await POST(req);
            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/Please enter the parent\/guardian full name/i);
        });

        it('validates at least one child is required', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    children: [],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/Please add at least one child/i);
        });

        it('rejects submissions with bot honeypot fields', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Bot Parent',
                    phone: '6505550123',
                    city: 'Mountain View',
                    website: 'http://spam.com',
                    children: [{ name: 'Child A', age: 5 }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/Invalid submission/i);
        });

        it('returns 429 when the durable registration limiter rejects the client', async () => {
            mockRpc.mockImplementation((functionName: string) => {
                if (functionName === 'consume_holiday_registration_attempt') {
                    return Promise.resolve({ data: false, error: null });
                }
                return Promise.resolve({ data: { id: 'must-not-register' }, error: null });
            });

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                headers: { 'x-forwarded-for': '203.0.113.10' },
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    children: [{ name: 'Child A', age: 7 }],
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(429);
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('rejects online registrations with more than three children and explains the in-person option in the form language', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    language: 'es',
                    children: Array.from({ length: 4 }, (_, index) => ({
                        name: `Child ${index + 1}`,
                        birthdate: '2019-03-15',
                        age: 7,
                        school: 'Mountain View High',
                    })),
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/más de 3 niños/i);
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('accepts exactly three children online', async () => {
            mockRpc.mockImplementation((functionName: string) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : {
                        data: {
                            id: 'reg-three-kids',
                            ticketNumber: 4,
                            eventYear: 2026,
                            parentName: 'Jane Doe',
                            phone: '6505550123',
                            city: 'Mountain View',
                            housingStatus: 'house_apartment',
                            incomeRange: '0_40k',
                            timeSlot: '09:00 AM - 09:20 AM',
                            language: 'en',
                            status: 'registered',
                            groceryCards: 1,
                            teenCards: 0,
                            children: [
                                { id: 'c-1', name: 'Child 1', age: 7, ageGroup: 'child' },
                                { id: 'c-2', name: 'Child 2', age: 8, ageGroup: 'child' },
                                { id: 'c-3', name: 'Child 3', age: 9, ageGroup: 'child' },
                            ],
                            createdAt: '2026-11-01T12:00:00Z',
                            updatedAt: '2026-11-01T12:00:00Z',
                        },
                        error: null,
                    }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    children: [1, 2, 3].map((n) => ({
                        name: `Child ${n}`,
                        birthdate: `${2015 + n * 2}-03-15`,
                        age: 11 - n * 2,
                        school: 'Mountain View High',
                    })),
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('requires a school name for every child on the public form', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7 }],
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/Please enter the school name for each child/i);
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('rejects a non-string arrival time slot as malformed input', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    timeSlot: 900,
                    children: [{ name: 'Child A', age: 7 }],
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(400);
        });

        it('invokes register_holiday_family RPC and returns assigned slot & ticket number', async () => {
            mockRpc.mockImplementation((functionName: string) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : { data: {
                    id: 'new-reg-uuid',
                    ticketNumber: 1,
                    eventYear: 2026,
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    housingStatus: 'house_apartment',
                    incomeRange: '0_40k',
                    timeSlot: '09:00 AM - 09:20 AM',
                    language: 'en',
                    status: 'registered',
                    groceryCards: 1,
                    teenCards: 0,
                    children: [
                        { id: 'c-1', name: 'Child A', age: 7, ageGroup: 'child' },
                    ],
                    createdAt: '2026-11-01T12:00:00Z',
                    updatedAt: '2026-11-01T12:00:00Z',
                    }, error: null }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    language: 'en',
                    children: [{ name: '  child   a  ', birthdate: '2019-03-15', age: 7, school: 'Mountain View High', gender: 'girl' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(200);
            const json = await res.json();
            expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.objectContaining({
                p_parent_name: 'Jane Doe',
                p_phone: '6505550123',
                p_city: 'Mountain View',
                p_children: [expect.objectContaining({ name: 'Child A', gender: 'girl' })],
                p_review_status: 'none',
                p_fraud_flags: [],
            }));
            expect(json.registration.timeSlot).toBe('09:00 AM - 09:20 AM');
            expect(json.registration.ticketNumber).toBe(1);
            expect(json.registration.ticketToken).toMatch(/^HCT1\./);
            expect(json.registration.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
            expect(json.registration.fraudFlags).toBeUndefined();
            expect(json.registration.reviewStatus).toBeUndefined();
        });

        it('returns 409 with a neutral localized error on same-year duplicate phone', async () => {
            mockFrom.mockImplementation(() => ({
                select: () => ({
                    neq: () => Promise.resolve({
                        data: [
                            {
                                id: 'existing-1',
                                event_year: new Date().getFullYear(),
                                ticket_number: 7,
                                parent_name: 'Jane Doe',
                                phone: '(650) 555-0123',
                                status: 'registered',
                                holiday_children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7, school: 'School' }],
                            },
                        ],
                        error: null,
                    }),
                }),
                update: () => ({ eq: () => Promise.resolve({ error: null }) }),
            }));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '650-555-0123',
                    city: 'Mountain View',
                    language: 'es',
                    children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7, school: 'School' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(409);
            const json = await res.json();
            expect(json.error).toMatch(/Buscar Mi Boleto/i);
            expect(json.fraudFlags).toBeUndefined();
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('silently accepts fraud-flagged registrations and persists review flags atomically in the RPC', async () => {
            mockFrom.mockImplementation(() => ({
                select: () => ({
                    neq: () => Promise.resolve({
                        data: [
                            {
                                id: 'prior-1',
                                event_year: new Date().getFullYear() - 1,
                                ticket_number: 2,
                                parent_name: 'Maria Test',
                                phone: '(650) 555-0456',
                                status: 'checked_in',
                                holiday_children: [{ name: 'Sofia Test', birthdate: '2016-04-10', age: 10, school: 'Castro' }],
                            },
                        ],
                        error: null,
                    }),
                }),
            }));
            mockRpc.mockImplementation((functionName: string, args?: Record<string, unknown>) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : {
                        data: {
                            id: 'flagged-reg-uuid',
                            ticketNumber: 9,
                            eventYear: new Date().getFullYear(),
                            parentName: 'Maria Test',
                            phone: '6505550456',
                            city: 'Mountain View',
                            timeSlot: '09:00 AM - 09:20 AM',
                            language: 'en',
                            status: 'registered',
                            reviewStatus: 'needs_review',
                            fraudFlags: args?.p_fraud_flags,
                            groceryCards: 1,
                            teenCards: 2,
                            children: [
                                { id: 'c-1', name: 'Sofia Test', birthdate: '2011-04-10', age: 15, ageGroup: 'teen_15' },
                                { id: 'c-2', name: 'Other Kid', birthdate: '2011-07-15', age: 15, ageGroup: 'teen_15' },
                            ],
                        },
                        error: null,
                    }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Maria Test',
                    phone: '6505550456',
                    city: 'Mountain View',
                    language: 'en',
                    children: [
                        { name: 'Sofia Test', birthdate: '2011-04-10', age: 15, school: 'MVHS' },
                        { name: 'Other Kid', birthdate: '2011-07-15', age: 15, school: 'MVHS' },
                    ],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(422);
            const json = await res.json();
            expect(json.error).toMatch(/see a Hope's Corner staff member/i);
            expect(json.registration).toBeUndefined();
            expect(json.fraudFlags).toBeUndefined();
            expect(json.reviewStatus).toBeUndefined();
            expect(JSON.stringify(json)).not.toMatch(/prior_year_birthdate_mismatch|impossible_sibling_gap|needs_review|ticketNumber|qrCodeDataUrl/i);
            expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.objectContaining({
                p_review_status: 'needs_review',
                p_fraud_flags: expect.arrayContaining([
                    expect.objectContaining({ code: 'prior_year_birthdate_mismatch' }),
                    expect.objectContaining({ code: 'prior_year_older_unlisted_child' }),
                    expect.objectContaining({ code: 'impossible_sibling_gap' }),
                ]),
            }));
        });

        it('fails closed when existing registrations cannot be loaded for fraud checks', async () => {
            mockFrom.mockImplementation(() => ({
                select: () => ({
                    neq: () => Promise.resolve({
                        data: null,
                        error: { message: 'history unavailable' },
                    }),
                }),
            }));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    language: 'en',
                    children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7, school: 'School' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(503);
            const json = await res.json();
            expect(json.error).toMatch(/temporarily unavailable/i);
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it.each([
            ['needs_review', 422, /see a Hope's Corner staff member/i],
            ['none', 409, /already has a registration for this year/i],
        ])('maps an atomic duplicate-phone race with existing review status %s to %i', async (existingReviewStatus, expectedStatus, expectedError) => {
            mockRpc.mockImplementation((functionName: string) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : {
                        data: {
                            duplicatePhone: true,
                            existingReviewStatus,
                            relatedTicketNumber: 12,
                        },
                        error: null,
                    }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Jane Doe',
                    phone: '6505550123',
                    city: 'Mountain View',
                    language: 'en',
                    children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7, school: 'School' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(expectedStatus);
            const json = await res.json();
            expect(json.error).toMatch(expectedError);
            expect(json.registration).toBeUndefined();
        });

        it('returns 422 see-staff message when re-submitting a phone already held for review', async () => {
            mockFrom.mockImplementation(() => ({
                select: () => ({
                    neq: () => Promise.resolve({
                        data: [
                            {
                                id: 'held-1',
                                event_year: new Date().getFullYear(),
                                ticket_number: 11,
                                parent_name: 'Maria Test',
                                phone: '(650) 555-0456',
                                status: 'registered',
                                review_status: 'needs_review',
                                holiday_children: [{ name: 'Sofia Test', birthdate: '2016-04-10', age: 10, school: 'Castro' }],
                            },
                        ],
                        error: null,
                    }),
                }),
                update: () => ({ eq: () => Promise.resolve({ error: null }) }),
            }));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Maria Test',
                    phone: '650-555-0456',
                    city: 'Mountain View',
                    language: 'es',
                    children: [{ name: 'Sofia Test', birthdate: '2016-04-10', age: 10, school: 'Castro' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(422);
            const json = await res.json();
            expect(json.error).toMatch(/miembro del personal de Hope's Corner/i);
            expect(json.error).not.toMatch(/Buscar Mi Boleto/i);
            expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
        });

        it('returns 409 error when RPC returns ALL_SLOTS_FULL error', async () => {
            mockRpc.mockImplementation((functionName: string) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : { data: null, error: { message: 'ALL_SLOTS_FULL' } }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Late Parent',
                    phone: '6505550100',
                    city: 'Mountain View',
                    children: [{ name: 'Child C', birthdate: '2021-04-10', age: 5, school: 'Castro Elementary' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(409);
            const json = await res.json();
            expect(json.error).toMatch(/full capacity/i);
        });

        it('returns 409 error when RPC returns SLOT_FULL error', async () => {
            mockRpc.mockImplementation((functionName: string) => Promise.resolve(
                functionName === 'consume_holiday_registration_attempt'
                    ? { data: true, error: null }
                    : { data: null, error: { message: 'SLOT_FULL' } }
            ));

            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Late Parent',
                    phone: '6505550100',
                    city: 'Mountain View',
                    timeSlot: '09:00 AM - 09:20 AM',
                    children: [{ name: 'Child C', birthdate: '2021-04-10', age: 5, school: 'Castro Elementary' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(409);
            const json = await res.json();
            expect(json.error).toMatch(/specified time slot is full/i);
        });

        it('returns validation errors in the language the family used', async () => {
            const { POST } = await import('../register/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/register', {
                method: 'POST',
                body: JSON.stringify({
                    parentName: 'Familia Ejemplo',
                    phone: '6505550123',
                    city: 'Mountain View',
                    language: 'es',
                    children: [{ name: 'Niño', birthdate: '2019-03-15', age: 7 }],
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(400);
            const json = await res.json();
            expect(json.error).toMatch(/nombre de la escuela/i);
        });
    });

    describe('POST /api/holiday/lookup', () => {
        const lookupRow = {
            id: 'reg-lookup',
            ticket_number: 77,
            event_year: 2026,
            parent_name: 'Example Parent',
            phone: '(650) 555-0122',
            city: 'Mountain View',
            time_slot: '10:00 AM - 10:20 AM',
            language: 'es',
            status: 'registered',
        };

        function mockLookupSources(rows: any[] = [lookupRow], childReadFailed = false) {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => ({
                                order: () => Promise.resolve({ data: rows, error: null }),
                            }),
                        }),
                    };
                }
                if (table === 'holiday_children') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: childReadFailed ? null : [{ id: 'c1' }, { id: 'c2' }],
                                error: childReadFailed ? { code: 'ERR' } : null,
                            }),
                        }),
                    };
                }
                return {};
            });
        }

        it('returns ticket metadata and never child records', async () => {
            mockLookupSources();

            const { POST } = await import('../lookup/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '+1 (650) 555-0122',
                    parentName: 'example parent',
                    language: 'es',
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json.registration.ticketNumber).toBe(77);
            expect(json.registration.childrenCount).toBe(2);
            expect(json.registration.language).toBe('es');
            expect(json.registration.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
            expect(json.registration.children).toBeUndefined();
            expect(json.registration.phone).toBe('(650) 555-0122');
        });

        it('does not issue a ticket with zero children if the child lookup fails', async () => {
            mockLookupSources([lookupRow], true);
            const { POST } = await import('../lookup/route');
            const res = await POST(new NextRequest('http://localhost/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({ phone: lookupRow.phone, parentName: lookupRow.parent_name }),
            }));
            expect(res.status).toBe(503);
            expect((await res.json()).registration).toBeUndefined();
        });

        it('returns a localized 404 when the phone and name do not match', async () => {
            mockLookupSources([]);

            const { POST } = await import('../lookup/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-0122',
                    parentName: 'Example Parent',
                    language: 'es',
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(404);
            const json = await res.json();
            expect(json.error).toMatch(/No encontramos un boleto/i);
        });

        it('prefers a confirmed ticket over a newer waitlist entry', async () => {
            mockLookupSources([
                { ...lookupRow, id: 'waitlist', ticket_number: 241, time_slot: 'Waitlist', status: 'waitlisted' },
                lookupRow,
            ]);

            const { POST } = await import('../lookup/route');
            const res = await POST(new NextRequest('http://localhost/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({ phone: lookupRow.phone, parentName: lookupRow.parent_name }),
            }));

            expect(res.status).toBe(200);
            expect((await res.json()).registration.ticketNumber).toBe(77);
        });

        it.each(['waitlisted', 'checked_in'])('shows %s waitlist status without issuing a ticket', async (status) => {
            mockLookupSources([
                { ...lookupRow, id: 'waitlist', ticket_number: 241, time_slot: 'Waitlist', status },
            ]);

            const { POST } = await import('../lookup/route');
            const res = await POST(new NextRequest('http://localhost/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({ phone: lookupRow.phone, parentName: lookupRow.parent_name, language: 'es' }),
            }));

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json.waitlistStatus).toBe(status);
            expect(json.message).toMatch(/lista de espera/i);
            expect(json.registration).toBeUndefined();
            expect(mockFrom).not.toHaveBeenCalledWith('holiday_children');
        });

        it('returns 429 when the lookup limiter rejects the client', async () => {
            mockRpc.mockImplementation(() => Promise.resolve({ data: false, error: null }));

            const { POST } = await import('../lookup/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-0122',
                    parentName: 'Example Parent',
                    language: 'es',
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(429);
            expect(mockFrom).not.toHaveBeenCalled();
        });

        it('blocks lookup with 422 when held for staff review and allows it once approved', async () => {
            mockLookupSources([{ ...lookupRow, review_status: 'needs_review' }]);
            const { POST } = await import('../lookup/route');
            const heldRes = await POST(new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-0122',
                    parentName: 'Example Parent',
                    language: 'en',
                }),
            }));
            expect(heldRes.status).toBe(422);
            const heldJson = await heldRes.json();
            expect(heldJson.error).toMatch(/see a Hope's Corner staff member/i);
            expect(heldJson.registration).toBeUndefined();

            mockLookupSources([{ ...lookupRow, review_status: 'approved' }]);
            const approvedRes = await POST(new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-0122',
                    parentName: 'Example Parent',
                    language: 'en',
                }),
            }));
            expect(approvedRes.status).toBe(200);
            const approvedJson = await approvedRes.json();
            expect(approvedJson.registration.ticketNumber).toBe(77);
        });
    });

    describe('POST /api/holiday/duplicate-check', () => {
        it('returns only an existence flag for a matching phone', async () => {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: [{ phone: '(650) 555-0123' }],
                                error: null,
                            }),
                        }),
                    };
                }
                return {};
            });

            const { POST } = await import('../duplicate-check/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/duplicate-check', {
                method: 'POST',
                body: JSON.stringify({ phone: '+1 650 555 0123', language: 'es' }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json).toEqual({ exists: true });
        });

        it('returns false when matching rows are held for review or cancelled', async () => {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: [
                                    { phone: '(650) 555-0123', status: 'registered', review_status: 'needs_review' },
                                    { phone: '(650) 555-0124', status: 'cancelled', review_status: 'none' },
                                ],
                                error: null,
                            }),
                        }),
                    };
                }
                return {};
            });

            const { POST } = await import('../duplicate-check/route');
            const heldRes = await POST(new NextRequest('http://localhost:3000/api/holiday/duplicate-check', {
                method: 'POST',
                body: JSON.stringify({ phone: '6505550123', language: 'en' }),
            }));
            expect(await heldRes.json()).toEqual({ exists: false });

            const cancelledRes = await POST(new NextRequest('http://localhost:3000/api/holiday/duplicate-check', {
                method: 'POST',
                body: JSON.stringify({ phone: '6505550124', language: 'en' }),
            }));
            expect(await cancelledRes.json()).toEqual({ exists: false });
        });

        it('returns false when the phone is not registered', async () => {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: [{ phone: '(408) 555-0199' }],
                                error: null,
                            }),
                        }),
                    };
                }
                return {};
            });

            const { POST } = await import('../duplicate-check/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/duplicate-check', {
                method: 'POST',
                body: JSON.stringify({ phone: '6505550123', language: 'en' }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json).toEqual({ exists: false });
        });
    });

    describe('GET /api/holiday/slots', () => {
        it('does not advertise 240 empty spots when capacity cannot be read', async () => {
            mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'ERR' } });
            const { GET } = await import('../slots/route');
            const res = await GET();
            expect(res.status).toBe(503);
            expect((await res.json()).slots).toBeUndefined();
        });

        it('queries get_holiday_slot_capacities RPC and returns 15 20-minute time slots', async () => {
            mockRpc.mockResolvedValueOnce({
                data: [
                    { time_slot: '09:00 AM - 09:20 AM', booked_count: 2 },
                ],
                error: null,
            });

            const { GET } = await import('../slots/route');
            const res = await GET();
            expect(res.status).toBe(200);
            const json = await res.json();
            expect(mockRpc).toHaveBeenCalledWith('get_holiday_slot_capacities', { p_event_year: 2026 });
            expect(json.slots).toHaveLength(15);

            const firstSlot = json.slots.find((s: any) => s.slot === '09:00 AM - 09:20 AM');
            expect(firstSlot).toBeDefined();
            expect(firstSlot.bookedCount).toBe(2);
            expect(firstSlot.remaining).toBe(14);
            expect(firstSlot.isFull).toBe(false);
        });
    });

    describe('Staff API Routes', () => {
        describe('GET /api/holiday/staff/registrations', () => {
            it('returns 401 when user is not authenticated', async () => {
                mockAuth.mockResolvedValueOnce(null);
                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(401);
            });

            it('returns registrations and children when authenticated', async () => {
                mockFrom.mockImplementation((table: string) => {
                    if (table === 'holiday_registrations') {
                        return {
                            select: () => ({
                                eq: () => ({
                                    order: () => Promise.resolve({
                                        data: [
                                            {
                                                id: 'reg-1',
                                                ticket_number: 1,
                                                event_year: 2026,
                                                parent_name: 'Parent One',
                                                phone: '650-555-0111',
                                                city: 'Mountain View',
                                                housing_status: 'house_apartment',
                                                income_range: '0_40k',
                                                time_slot: '09:00 AM - 09:20 AM',
                                                language: 'en',
                                                status: 'registered',
                                                grocery_cards: 1,
                                                teen_cards: 0,
                                                holiday_children: [{
                                                    id: 'child-1',
                                                    registration_id: 'reg-1',
                                                    name: 'Kid A',
                                                    age: 6,
                                                    age_group: 'child',
                                                }],
                                            },
                                        ],
                                        error: null,
                                    }),
                                }),
                            }),
                        };
                    }
                    return {};
                });

                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.registrations).toHaveLength(1);
                expect(json.registrations[0].parentName).toBe('Parent One');
                expect(json.registrations[0].children).toHaveLength(1);
            });

            it('resolves child age, ageGroup, teenCards, and shopperToken from birthdate when stored age is 0', async () => {
                const currentYear = new Date().getFullYear();
                const bday15 = `${currentYear - 15}-01-01`;
                mockFrom.mockImplementation((table: string) => {
                    if (table === 'holiday_registrations') {
                        return {
                            select: () => ({
                                eq: () => ({
                                    order: () =>
                                        Promise.resolve({
                                            data: [
                                                {
                                                    id: 'reg-9',
                                                    ticket_number: 9,
                                                    event_year: currentYear,
                                                    parent_name: 'Sample Parent',
                                                    phone: '(650) 555-0109',
                                                    city: 'Mountain View',
                                                    housing_status: 'house_apartment',
                                                    income_range: '0_40k',
                                                    time_slot: '09:00 AM - 09:20 AM',
                                                    language: 'es',
                                                    status: 'registered',
                                                    grocery_cards: 1,
                                                    teen_cards: 0,
                                                    holiday_children: [{
                                                        id: 'child-maya',
                                                        registration_id: 'reg-9',
                                                        name: 'Sample Teen',
                                                        birthdate: bday15,
                                                        age: 0,
                                                        age_group: 'infant',
                                                    }],
                                                },
                                            ],
                                            error: null,
                                        }),
                                }),
                            }),
                        };
                    }
                    return {};
                });

                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.registrations[0].teenCards).toBe(2);
                expect(json.registrations[0].children[0].age).toBe(15);
                expect(json.registrations[0].children[0].ageGroup).toBe('teen_15');

                const verifiedShopper = verifyHolidayShopperToken(json.registrations[0].shopperToken);
                expect(verifiedShopper.valid).toBe(true);
                if (verifiedShopper.valid) {
                    expect(verifiedShopper.payload.children[0].age).toBe(15);
                    expect(verifiedShopper.payload.children[0].ageGroup).toBe('teen_15');
                }
            });

            it('returns gift card summaries without serials and zeroes guaranteed cards for waitlisted families', async () => {
                const currentYear = new Date().getFullYear();
                const selectSpy = vi.fn().mockReturnValue({
                    eq: () => ({
                        order: () => Promise.resolve({
                            data: [
                                {
                                    id: 'reg-checked',
                                    ticket_number: 10,
                                    event_year: currentYear,
                                    parent_name: 'Checked In Family',
                                    phone: '(650) 555-0110',
                                    city: 'Mountain View',
                                    housing_status: 'house_apartment',
                                    income_range: '0_40k',
                                    time_slot: '09:00 AM - 09:20 AM',
                                    language: 'en',
                                    status: 'checked_in',
                                    grocery_cards: 1,
                                    teen_cards: 1,
                                    holiday_children: [{
                                        id: 'c1',
                                        name: 'Teen One',
                                        birthdate: `${currentYear - 15}-01-01`,
                                        age: 15,
                                        age_group: 'teen_15',
                                    }],
                                    holiday_gift_cards: [
                                        { kind: 'teen', position: 1, brand: 'custom', brand_name: 'Old Navy', amount: 20 },
                                        { kind: 'grocery', position: 1, brand: 'safeway', brand_name: null, amount: null },
                                    ],
                                },
                                {
                                    id: 'reg-wait',
                                    ticket_number: 241,
                                    event_year: currentYear,
                                    parent_name: 'Waitlisted Family',
                                    phone: '(650) 555-0141',
                                    city: 'Sunnyvale',
                                    housing_status: 'outside',
                                    income_range: '0_40k',
                                    time_slot: 'Waitlist',
                                    language: 'en',
                                    status: 'waitlisted',
                                    grocery_cards: 1,
                                    teen_cards: 1,
                                    holiday_children: [{
                                        id: 'c2',
                                        name: 'Wait Teen',
                                        birthdate: `${currentYear - 16}-01-01`,
                                        age: 16,
                                        age_group: 'teen_16_18',
                                    }],
                                    holiday_gift_cards: [],
                                },
                            ],
                            error: null,
                        }),
                    }),
                });
                mockFrom.mockReturnValueOnce({ select: selectSpy });

                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(200);
                expect(selectSpy.mock.calls[0][0]).not.toContain('serial');
                const json = await res.json();
                expect(json.registrations[0].giftCards).toEqual([
                    { kind: 'grocery', brand: 'safeway', amount: 50 },
                    { kind: 'teen', brand: 'custom', brandName: 'Old Navy', amount: 20 },
                ]);
                expect(json.registrations[0].recordedCardCount).toBe(2);
                expect(json.registrations[1].groceryCards).toBe(0);
                expect(json.registrations[1].teenCards).toBe(0);
            });

            it('normalizes checked-in registrations with no recorded gift cards to zero counts', async () => {
                const currentYear = new Date().getFullYear();
                mockFrom.mockReturnValueOnce({
                    select: vi.fn().mockReturnValue({
                        eq: () => ({
                            order: () => Promise.resolve({
                                data: [{
                                    id: 'reg-no-serials',
                                    ticket_number: 11,
                                    event_year: currentYear,
                                    parent_name: 'No Serials Family',
                                    phone: '(650) 555-0111',
                                    city: 'Mountain View',
                                    housing_status: 'house_apartment',
                                    income_range: '0_40k',
                                    time_slot: '09:00 AM - 09:20 AM',
                                    language: 'en',
                                    status: 'checked_in',
                                    grocery_cards: 1,
                                    teen_cards: 1,
                                    holiday_children: [{
                                        id: 'c1',
                                        name: 'Teen One',
                                        birthdate: `${currentYear - 15}-01-01`,
                                        age: 15,
                                        age_group: 'teen_15',
                                    }],
                                    holiday_gift_cards: [],
                                }],
                                error: null,
                            }),
                        }),
                    }),
                });

                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.registrations[0].groceryCards).toBe(0);
                expect(json.registrations[0].teenCards).toBe(0);
                expect(json.registrations[0].recordedCardCount).toBe(0);
            });

            it('normalizes a registered 13 year old to 1 teen card and a 15 year old to 2 teen cards even when stored teen_cards is stale', async () => {
                const currentYear = new Date().getFullYear();
                mockFrom.mockReturnValueOnce({
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnValue({
                            order: vi.fn().mockResolvedValue({
                                data: [
                                    {
                                        id: 'reg-teen-13',
                                        ticket_number: 21,
                                        event_year: currentYear,
                                        parent_name: 'Sample Parent',
                                        phone: '(650) 555-0121',
                                        city: 'Mountain View',
                                        housing_status: 'house_apartment',
                                        income_range: '0_40k',
                                        time_slot: '09:00 AM - 09:20 AM',
                                        language: 'en',
                                        status: 'registered',
                                        grocery_cards: 1,
                                        teen_cards: 0,
                                        holiday_children: [{
                                            id: 'c1',
                                            name: 'Teen Thirteen',
                                            birthdate: `${currentYear - 13}-01-01`,
                                            age: 13,
                                            age_group: 'teen_13',
                                        }],
                                        holiday_gift_cards: [],
                                    },
                                    {
                                        id: 'reg-teen-15',
                                        ticket_number: 22,
                                        event_year: currentYear,
                                        parent_name: 'Sample Parent Two',
                                        phone: '(650) 555-0122',
                                        city: 'Mountain View',
                                        housing_status: 'house_apartment',
                                        income_range: '0_40k',
                                        time_slot: '09:20 AM - 09:40 AM',
                                        language: 'en',
                                        status: 'registered',
                                        grocery_cards: 1,
                                        teen_cards: 1,
                                        holiday_children: [{
                                            id: 'c2',
                                            name: 'Teen Fifteen',
                                            birthdate: `${currentYear - 15}-01-01`,
                                            age: 15,
                                            age_group: 'teen_15',
                                        }],
                                        holiday_gift_cards: [],
                                    },
                                ],
                                error: null,
                            }),
                        }),
                    }),
                });

                const { GET } = await import('../staff/registrations/route');
                const res = await GET();
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.registrations[0].teenCards).toBe(1);
                expect(json.registrations[1].teenCards).toBe(2);
            });
        });

        it('loads only checked-in card assignments for the event and groups serials in scan order', async () => {
            const query = {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                order: vi.fn().mockResolvedValue({ data: [{
                    id: 'reg-1', ticket_number: 7, parent_name: 'Parent', updated_at: '2026-12-20T18:00:00Z',
                    grocery_cards: 1, teen_cards: 2, holiday_gift_cards: [
                        { kind: 'teen', serial: '0022', position: 2, brand: 'custom', brand_name: 'Old Navy', amount: 20 },
                        { kind: 'grocery', serial: '9900', position: 1, brand: 'safeway' },
                        { kind: 'teen', serial: '0011', position: 1, brand: null },
                    ],
                }], error: null }),
            };
            mockFrom.mockReturnValueOnce(query);
            const { GET } = await import('../staff/gift-cards/route');
            const res = await GET(new NextRequest('http://localhost/api/holiday/staff/gift-cards'));
            expect(query.eq).toHaveBeenCalledWith('status', 'checked_in');
            expect(query.eq).toHaveBeenCalledWith('event_year', expect.any(Number));
            expect(res.headers.get('Cache-Control')).toContain('no-store');
            expect((await res.json()).records[0]).toMatchObject({
                ticketNumber: 7, parentName: 'Parent', cardNumbers: {
                    grocery: ['9900'], teen: ['0011', '0022'], brands: { grocery: ['safeway'], teen: [null, 'custom'] },
                    custom: { grocery: [null], teen: [null, { name: 'Old Navy', amount: 20 }] },
                },
            });
        });

        it('computes eligibleGrocery and eligibleTeen from children and checked_in_at when returned', async () => {
            const query = {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                order: vi.fn().mockResolvedValue({ data: [{
                    id: 'reg-225', ticket_number: 225, parent_name: 'Parent', updated_at: '2026-12-20T18:00:00Z',
                    checked_in_at: '2026-12-20T18:00:00Z', grocery_cards: 2, teen_cards: 0,
                    holiday_children: [
                        { age: 8, birthdate: '2018-05-01', age_group: 'child' },
                        { age: 15, birthdate: '2011-12-21', age_group: 'teen_15' },
                    ],
                    holiday_gift_cards: [
                        { kind: 'grocery', serial: 'G1111', position: 1, brand: 'walmart' },
                        { kind: 'grocery', serial: 'G2222', position: 2, brand: 'safeway' },
                    ],
                }], error: null }),
            };
            mockFrom.mockReturnValueOnce(query);
            const { GET } = await import('../staff/gift-cards/route');
            const res = await GET(new NextRequest('http://localhost/api/holiday/staff/gift-cards'));
            expect(res.status).toBe(200);
            expect((await res.json()).records[0]).toMatchObject({
                ticketNumber: 225,
                eligibleGrocery: 1,
                eligibleTeen: 1,
            });
        });

        describe('POST /api/holiday/staff/check-in', () => {
            it('validates serials and sends both lists to a single save', async () => {
                const { POST } = await import('../staff/check-in/route');
                const save = (teen: string[]) => POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST', body: JSON.stringify({ id: 'reg-1', groceryCards: 1, teenCards: 2,
                        cardNumbers: { grocery: ['000001'], teen } }),
                }));
                expect((await save(['000-001'])).status).toBe(400);
                expect((await save(['one1','two2','three3'])).status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalled();
                mockRpc.mockResolvedValueOnce({ error: { code: '23505', details: '000001' } });
                const response = await save(['000002','000003']);
                expect(response.status).toBe(409);
                expect(await response.text()).not.toContain('000001');
                expect(mockRpc).toHaveBeenCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_grocery_numbers: ['000001'], p_teen_numbers: ['000002','000003'],
                }));
            });

            it('validates the store for each card and saves it beside the serial', async () => {
                const { POST } = await import('../staff/check-in/route');
                const save = (brands: unknown) => POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST', body: JSON.stringify({ id: 'reg-1', groceryCards: 2, teenCards: 1,
                        cardNumbers: { grocery: ['000001', '000002'], teen: ['000003'], brands } }),
                }));
                expect((await save({ grocery: ['safeway'], teen: ['safeway'] })).status).toBe(400);
                expect((await save({ grocery: ['costco'], teen: [] })).status).toBe(400);
                expect((await save({ grocery: [], teen: ['target', 'walmart'] })).status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalled();
                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1' }, error: null });
                expect((await save({ grocery: ['safeway', null], teen: ['target'] })).status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_grocery_numbers: ['000001', '000002'], p_teen_numbers: ['000003'],
                    p_grocery_brands: ['safeway', null], p_teen_brands: ['target'],
                }));
            });

            it('auto-fills missing brands from recognized serials without overwriting explicit choices', async () => {
                const { POST, PATCH } = await import('../staff/check-in/route');
                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1' }, error: null });
                const postRes = await POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        id: 'reg-1',
                        groceryCards: 2,
                        teenCards: 3,
                        cardNumbers: {
                            grocery: ['799366968676394252225297234659', '04200001462801007900126144'],
                            teen: ['SC87458605236051553', 'at305170896', '0418178169067378101041913605'],
                            brands: {
                                grocery: [null, 'walmart'],
                                teen: [null, 'custom', null],
                            },
                            custom: {
                                grocery: [null, null],
                                teen: [null, { name: 'Old Navy', amount: 25 }, null],
                            },
                        },
                    }),
                }));
                expect(postRes.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_grocery_brands: ['safeway', 'walmart'],
                    p_teen_brands: ['walmart', 'custom', 'target'],
                    p_teen_custom: [null, { name: 'Old Navy', amount: 25 }, null],
                }));

                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1' }, error: null });
                const patchRes = await PATCH(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        id: 'reg-1',
                        groceryCards: 1,
                        teenCards: 1,
                        notes: '',
                        expectedUpdatedAt: '2026-12-20T18:00:00Z',
                        cardNumbers: {
                            grocery: ['874586051340006351738606130313'],
                            teen: ['04200001462801007900126144'],
                        },
                    }),
                }));
                expect(patchRes.status).toBe(200);
                expect(mockRpc).toHaveBeenLastCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_editing: true,
                    p_grocery_brands: ['walmart'],
                    p_teen_brands: ['target'],
                }));
            });

            it('supports toggling cardsCompleted directly, passing it on edit, and rejecting non-booleans', async () => {
                const { PATCH } = await import('../staff/check-in/route');
                const badRes = await PATCH(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        id: 'reg-1',
                        cardsCompleted: 'yes',
                        expectedUpdatedAt: '2026-12-20T18:00:00Z',
                    }),
                }));
                expect(badRes.status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalled();

                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1', cards_completed: true }, error: null });
                const toggleRes = await PATCH(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        id: 'reg-1',
                        cardsCompleted: true,
                        expectedUpdatedAt: '2026-12-20T18:00:00Z',
                    }),
                }));
                expect(toggleRes.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('set_holiday_cards_completed', {
                    p_id: 'reg-1',
                    p_year: expect.any(Number),
                    p_expected: '2026-12-20T18:00:00Z',
                    p_completed: true,
                });

                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1', cards_completed: true }, error: null });
                const editRes = await PATCH(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        id: 'reg-1',
                        groceryCards: 1,
                        teenCards: 0,
                        notes: 'Short one card',
                        cardsCompleted: true,
                        expectedUpdatedAt: '2026-12-20T18:00:00Z',
                        cardNumbers: { grocery: ['000123'], teen: [] },
                    }),
                }));
                expect(editRes.status).toBe(200);
                expect(mockRpc).toHaveBeenLastCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_editing: true,
                    p_cards_completed: true,
                }));
            });

            it('requires a name and whole dollar amount for Other stores and saves them', async () => {
                const { POST } = await import('../staff/check-in/route');
                const save = (cardNumbers: unknown) => POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST', body: JSON.stringify({ id: 'reg-1', groceryCards: 2, teenCards: 0, cardNumbers }),
                }));
                const brands = { grocery: ['custom', 'target'], teen: [] };
                const withCustom = (grocery: unknown[]) =>
                    save({ grocery: ['000001', '000002'], teen: [], brands, custom: { grocery, teen: [] } });
                expect((await save({ grocery: ['000001', '000002'], teen: [], brands })).status).toBe(400);
                expect((await withCustom([{ name: '', amount: 75 }, null])).status).toBe(400);
                expect((await withCustom([{ name: 'Costco', amount: 12.5 }, null])).status).toBe(400);
                expect((await withCustom([{ name: 'Costco', amount: 5000 }, null])).status).toBe(400);
                expect((await withCustom([{ name: 'Costco', amount: 75 }, { name: 'Extra', amount: 5 }])).status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalled();
                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1' }, error: null });
                expect((await withCustom([{ name: 'Costco', amount: 75 }, null])).status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_grocery_brands: ['custom', 'target'],
                    p_grocery_custom: [{ name: 'Costco', amount: 75 }, null], p_teen_custom: [],
                }));
            });

            it('rejects negative or fractional card counts', async () => {
                const { POST } = await import('../staff/check-in/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        id: 'reg-1',
                        groceryCards: -1,
                        teenCards: 1.5,
                    }),
                });

                const res = await POST(req);

                expect(res.status).toBe(400);
            });

            it.each([
                ['checked_in', '2026-12-20T18:01:00Z', 200],
                ['registered', '2026-12-20T18:01:00Z', 409],
                ['checked_in', '2026-12-20T17:00:00Z', 409],
            ] as const)('edits only an unchanged check-in (%s, %s)', async (status, expectedUpdatedAt, code) => {
                const getStatus = mockRegistrationMutation(status);
                const { PATCH } = await import('../staff/check-in/route');
                const res = await PATCH(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'PATCH',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt, notes: 'Correction', groceryCards: 2, teenCards: 0 }),
                }));
                expect(res.status).toBe(code);
                expect(getStatus()).toBe(status);
                if (code === 200) {
                    expect((await res.json()).registration).toMatchObject({
                        grocery_cards: 2, teen_cards: 0, notes: 'Correction',
                        checked_in_by: 'Original staff', checked_in_at: '2026-12-20T18:00:00Z',
                    });
                }
            });

            it('rejects a check-in if the family has changed since staff opened it', async () => {
                const getStatus = mockRegistrationMutation('waitlisted');
                const { POST } = await import('../staff/check-in/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt: '2026-12-20T17:00:00Z' }),
                }));
                expect(res.status).toBe(409);
                expect(getStatus()).toBe('waitlisted');
            });

            it('passes null groceryCards and teenCards to Postgres when omitted', async () => {
                mockRpc.mockResolvedValueOnce({ data: { id: 'reg-1', status: 'checked_in' }, error: null });
                const { POST } = await import('../staff/check-in/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1' }),
                }));
                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('save_holiday_check_in', expect.objectContaining({
                    p_grocery: null,
                    p_teen: null,
                }));
            });

            it('blocks check-in of a registration held for staff review', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: null,
                    error: { message: 'REGISTRATION_NEEDS_REVIEW', code: 'P0001' },
                });
                const { POST } = await import('../staff/check-in/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1' }),
                }));

                expect(res.status).toBe(409);
                const json = await res.json();
                expect(json.error).toMatch(/approve or cancel this registration before checking in/i);
            });

            it('updates registration to checked_in', async () => {
                const getStatus = mockRegistrationMutation('waitlisted');

                const { POST } = await import('../staff/check-in/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        id: 'reg-1',
                        groceryCards: 1,
                        teenCards: 2,
                        notes: 'Picked up by aunt',
                    }),
                });

                const res = await POST(req);
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.success).toBe(true);
                expect(getStatus()).toBe('checked_in');
            });

            it.each(['checked_in', 'cancelled'])('rejects check-in when the row is already %s', async (status) => {
                const getStatus = mockRegistrationMutation(status);
                const { POST } = await import('../staff/check-in/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1' }),
                }));

                expect(res.status).toBe(409);
                expect(getStatus()).toBe(status);
            });
        });

        describe('POST /api/holiday/staff/walk-in', () => {
            it('records birthdate and school name for each child', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-walkin',
                        ticketNumber: 7,
                        eventYear: 2026,
                        parentName: 'Walk In Parent',
                        phone: '6505550123',
                        city: 'Mountain View',
                        housingStatus: 'house_apartment',
                        incomeRange: '0_40k',
                        timeSlot: '09:00 AM - 09:20 AM',
                        language: 'en',
                        status: 'registered',
                        groceryCards: 1,
                        teenCards: 0,
                        children: [
                            {
                                id: 'c-walkin',
                                name: 'Walk In Kid',
                                birthdate: '2016-04-01',
                                age: 9,
                                school: 'Castro Elementary',
                                ageGroup: 'child',
                            },
                        ],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                    error: null,
                });

                const { POST } = await import('../staff/walk-in/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/walk-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Walk In Parent',
                        phone: '6505550123',
                        city: 'Mountain View',
                        children: [{
                            name: 'walk in kid',
                            birthdate: '2016-04-01',
                            age: 9,
                            school: 'Castro Elementary',
                        }],
                    }),
                });

                const res = await POST(req);

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.objectContaining({
                    p_children: [expect.objectContaining({
                        name: 'Walk In Kid',
                        birthdate: '2016-04-01',
                        school: 'Castro Elementary',
                        age: calculateAge('2016-04-01'),
                        gender: null,
                    })],
                    p_review_status: 'none',
                    p_fraud_flags: [],
                    p_block_duplicate_phone: false,
                }));
            });

            it('records a duplicate-phone flag on a staff walk-in and marks it approved', async () => {
                mockFrom.mockImplementation(() => ({
                    select: () => ({
                        neq: () => Promise.resolve({
                            data: [
                                {
                                    id: 'existing-walkin-phone',
                                    event_year: new Date().getFullYear(),
                                    ticket_number: 14,
                                    parent_name: 'Existing Family',
                                    phone: '(650) 555-0123',
                                    status: 'registered',
                                    review_status: 'none',
                                    holiday_children: [{ name: 'Other Kid', birthdate: '2018-01-01', age: 8, school: 'Castro' }],
                                },
                            ],
                            error: null,
                        }),
                    }),
                }));
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-walkin',
                        ticketNumber: 15,
                        eventYear: new Date().getFullYear(),
                        parentName: 'Walk In Parent',
                        phone: '6505550123',
                        city: 'Mountain View',
                        status: 'registered',
                        reviewStatus: 'approved',
                        fraudFlags: [{ code: 'duplicate_same_year_phone', severity: 'high', message: 'x' }],
                        children: [],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                    error: null,
                });

                const { POST } = await import('../staff/walk-in/route');
                const res = await POST(new NextRequest('http://localhost:3000/api/holiday/staff/walk-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Walk In Parent',
                        phone: '6505550123',
                        city: 'Mountain View',
                        children: [{
                            name: 'Walk In Kid',
                            birthdate: '2016-04-01',
                            age: 9,
                            school: 'Castro Elementary',
                        }],
                    }),
                }));

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.objectContaining({
                    p_review_status: 'approved',
                    p_staff: 'Staff User',
                    p_block_duplicate_phone: false,
                    p_fraud_flags: expect.arrayContaining([
                        expect.objectContaining({
                            code: 'duplicate_same_year_phone',
                            relatedTicketNumber: 14,
                        }),
                    ]),
                }));
            });

            it('rejects a walk-in child without a birthdate or school', async () => {
                const { POST } = await import('../staff/walk-in/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/walk-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Walk In Parent',
                        phone: '6505550123',
                        city: 'Mountain View',
                        children: [{ name: 'Walk In Kid', age: 9 }],
                    }),
                });

                const res = await POST(req);

                expect(res.status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalledWith('register_holiday_family', expect.anything());
            });
        });

        describe('POST /api/holiday/staff/waitlist', () => {
            it('creates a waitlist registration with sequential ticketing and child gender', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-waitlist',
                        ticketNumber: 241,
                        eventYear: 2026,
                        parentName: 'Waitlist Parent',
                        phone: '6505550141',
                        city: 'Mountain View',
                        housingStatus: 'outside',
                        incomeRange: '0_40k',
                        timeSlot: 'Waitlist',
                        language: 'en',
                        status: 'waitlisted',
                        groceryCards: 1,
                        teenCards: 1,
                        children: [
                            {
                                id: 'c-waitlist',
                                name: 'Wait Kid',
                                birthdate: '2011-04-01',
                                age: 15,
                                school: 'MVHS',
                                gender: 'girl',
                                ageGroup: 'teen_15',
                            },
                        ],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                    error: null,
                });

                const { POST } = await import('../staff/waitlist/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Waitlist Parent',
                        phone: '6505550141',
                        city: 'Mountain View',
                        children: [{
                            name: 'wait kid',
                            birthdate: '2011-04-01',
                            age: 15,
                            school: 'MVHS',
                            gender: 'girl',
                        }],
                    }),
                });

                const res = await POST(req);

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('create_holiday_waitlist_family', expect.objectContaining({
                    p_children: [expect.objectContaining({ name: 'Wait Kid', gender: 'girl' })],
                    p_review_status: 'none',
                    p_fraud_flags: [],
                }));
                const json = await res.json();
                expect(json.registration.ticketNumber).toBe(241);
                expect(json.registration.status).toBe('waitlisted');
                expect(json.registration.shopperToken).toBeDefined();
            });

            it('stores prior-year fraud flags on a staff waitlist entry as approved', async () => {
                mockFrom.mockImplementation(() => ({
                    select: () => ({
                        neq: () => Promise.resolve({
                            data: [
                                {
                                    id: 'prior-waitlist',
                                    event_year: new Date().getFullYear() - 1,
                                    ticket_number: 3,
                                    parent_name: 'Waitlist Parent',
                                    phone: '(650) 555-0141',
                                    status: 'checked_in',
                                    holiday_children: [{ name: 'Wait Kid', birthdate: '2016-04-01', age: 10, school: 'MVHS' }],
                                },
                            ],
                            error: null,
                        }),
                    }),
                }));
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-waitlist',
                        ticketNumber: 241,
                        eventYear: new Date().getFullYear(),
                        parentName: 'Waitlist Parent',
                        phone: '6505550141',
                        city: 'Mountain View',
                        timeSlot: 'Waitlist',
                        status: 'waitlisted',
                        reviewStatus: 'approved',
                        fraudFlags: [{ code: 'prior_year_birthdate_mismatch', severity: 'high', message: 'x' }],
                        children: [],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                    error: null,
                });

                const { POST } = await import('../staff/waitlist/route');
                const res = await POST(new NextRequest('http://localhost:3000/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Waitlist Parent',
                        phone: '6505550141',
                        city: 'Mountain View',
                        children: [{
                            name: 'Wait Kid',
                            birthdate: '2011-04-01',
                            age: 15,
                            school: 'MVHS',
                            gender: 'girl',
                        }],
                    }),
                }));

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('create_holiday_waitlist_family', expect.objectContaining({
                    p_review_status: 'approved',
                    p_staff: 'Staff User',
                    p_fraud_flags: expect.arrayContaining([
                        expect.objectContaining({ code: 'prior_year_birthdate_mismatch' }),
                    ]),
                }));
            });

            it('returns a retryable error when the database does not have the waitlist function', async () => {
                mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });

                const { POST } = await import('../staff/waitlist/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Preview Parent',
                        phone: '6505550141',
                        city: 'Mountain View',
                        children: [{
                            name: 'Preview Child',
                            birthdate: '2020-04-01',
                            age: 6,
                            school: 'Mountain View School',
                        }],
                    }),
                }));

                expect(res.status).toBe(503);
                expect(mockRpc).toHaveBeenCalledWith('create_holiday_waitlist_family', expect.anything());
            });
        });

        describe('POST /api/holiday/staff/undo-checkin', () => {
            it.each([
                ['09:00 AM - 09:20 AM', 'registered', 1, 1],
                ['Waitlist', 'waitlisted', 0, 0],
            ])('cleanly restores a checked-in family from %s to %s', async (timeSlot, status, groceryCards, teenCards) => {
                const getStatus = mockRegistrationMutation('checked_in', timeSlot);
                const { POST } = await import('../staff/undo-checkin/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt: '2026-12-20T18:01:00Z' }),
                }));

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('undo_holiday_check_in', {
                    p_id: 'reg-1',
                    p_year: 2026,
                    p_expected: '2026-12-20T18:01:00Z',
                });
                const json = await res.json();
                expect(json).toMatchObject({
                    success: true,
                    updatedAt: '2026-12-20T18:02:00Z',
                    registration: {
                        status,
                        checked_in_at: null,
                        checked_in_by: null,
                        grocery_cards: groceryCards,
                        teen_cards: teenCards,
                        notes: null,
                    },
                });
                expect(getStatus()).toBe(status);
            });

            it.each([undefined, null, 'not-a-date'])('rejects undo without a valid reviewed timestamp (%s)', async (expectedUpdatedAt) => {
                const { POST } = await import('../staff/undo-checkin/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt }),
                }));

                expect(res.status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalled();
            });

            it('rejects stale undo without modifying the checked-in row', async () => {
                const getStatus = mockRegistrationMutation('checked_in', '09:00 AM - 09:20 AM');
                const { POST } = await import('../staff/undo-checkin/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt: '2026-12-20T17:59:00Z' }),
                }));

                expect(res.status).toBe(409);
                expect(getStatus()).toBe('checked_in');
            });

            it('rejects undo when the family was not checked in', async () => {
                const getStatus = mockRegistrationMutation('cancelled');
                const { POST } = await import('../staff/undo-checkin/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt: '2026-12-20T18:01:00Z' }),
                }));

                expect(res.status).toBe(409);
                expect(getStatus()).toBe('cancelled');
            });

            it('returns 500 when undo RPC fails', async () => {
                mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'boom' } });
                const { POST } = await import('../staff/undo-checkin/route');
                const res = await POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1', expectedUpdatedAt: '2026-12-20T18:01:00Z' }),
                }));

                expect(res.status).toBe(500);
            });
        });

        describe('DELETE /api/holiday/staff/registrations/[id]', () => {
            it('deletes a pending waitlist entry', async () => {
                const getStatus = mockRegistrationMutation('waitlisted');

                const { DELETE } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'DELETE',
                });

                const res = await DELETE(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.success).toBe(true);
                expect(getStatus()).toBeUndefined();
            });

            it.each(['checked_in', 'registered'])('preserves a %s family when removal is stale', async (status) => {
                const getStatus = mockRegistrationMutation(status);
                const { DELETE } = await import('../staff/registrations/[id]/route');
                const res = await DELETE(new NextRequest('http://localhost/api/holiday/staff/registrations/reg-1', {
                    method: 'DELETE',
                }), { params: Promise.resolve({ id: 'reg-1' }) });

                expect(res.status).toBe(409);
                expect(getStatus()).toBe(status);
            });
        });

        describe('PATCH /api/holiday/staff/registrations/[id]', () => {
            const validBody = {
                parentName: 'Jane Doe',
                phone: '6505550123',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'child a', age: 7 }],
            };

            it('updates parent info and children, keeping ticket and slot', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-1',
                        ticketNumber: 5,
                        eventYear: 2026,
                        parentName: 'Jane Doe',
                        phone: '6505550123',
                        city: 'Mountain View',
                        housingStatus: 'house_apartment',
                        incomeRange: '0_40k',
                        timeSlot: '09:00 AM - 09:20 AM',
                        language: 'en',
                        status: 'registered',
                        groceryCards: 1,
                        teenCards: 0,
                        notes: null,
                        children: [{ id: 'c1', age: 7, ageGroup: 'child', gender: null }],
                        createdAt: '2026-09-01T00:00:00Z',
                        updatedAt: '2026-09-02T00:00:00Z',
                    },
                    error: null,
                });

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'PATCH',
                    body: JSON.stringify(validBody),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith('update_holiday_family', expect.objectContaining({
                    p_registration_id: 'reg-1',
                    p_parent_name: 'Jane Doe',
                    p_children: [expect.objectContaining({ name: 'Child A' })],
                }));
                const json = await res.json();
                expect(json.registration.ticketNumber).toBe(5);
                expect(json.registration.timeSlot).toBe('09:00 AM - 09:20 AM');
                expect(json.registration.shopperToken).toBeDefined();
            });

            it('updates a waitlist registration without changing its waitlist status', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-1',
                        ticketNumber: 241,
                        eventYear: 2026,
                        parentName: 'Waitlist Family Updated',
                        phone: '6505550123',
                        city: 'Mountain View',
                        housingStatus: 'house_apartment',
                        incomeRange: '0_40k',
                        timeSlot: 'Waitlist',
                        language: 'en',
                        status: 'waitlisted',
                        groceryCards: 1,
                        teenCards: 0,
                        children: [{ id: 'c1', age: 7, ageGroup: 'child', gender: null }],
                        createdAt: '2026-09-01T00:00:00Z',
                        updatedAt: '2026-09-02T00:00:00Z',
                    },
                    error: null,
                });

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const res = await PATCH(new NextRequest(
                    'http://localhost:3000/api/holiday/staff/registrations/reg-1',
                    {
                        method: 'PATCH',
                        body: JSON.stringify({
                            ...validBody,
                            parentName: 'Waitlist Family Updated',
                            timeSlot: 'Waitlist',
                        }),
                    }
                ), { params: Promise.resolve({ id: 'reg-1' }) });

                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith(
                    'update_holiday_family',
                    expect.objectContaining({ p_parent_name: 'Waitlist Family Updated' })
                );
                const json = await res.json();
                expect(json.registration.status).toBe('waitlisted');
                expect(json.registration.timeSlot).toBe('Waitlist');
            });

            it('recomputes child age from birthdate when staff edit payload contains age 0', async () => {
                const currentYear = new Date().getFullYear();
                const bday15 = `${currentYear - 15}-01-01`;
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-9',
                        ticketNumber: 9,
                        eventYear: currentYear,
                        parentName: 'Sample Parent',
                        phone: '(650) 555-0109',
                        city: 'Mountain View',
                        housingStatus: 'house_apartment',
                        incomeRange: '0_40k',
                        timeSlot: '09:00 AM - 09:20 AM',
                        language: 'es',
                        status: 'registered',
                        groceryCards: 1,
                        teenCards: 1,
                        children: [{ id: 'c1', age: 15, birthdate: bday15, ageGroup: 'teen_15' }],
                    },
                    error: null,
                });

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-9', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        ...validBody,
                        children: [{ name: 'Sample Teen', age: 0, birthdate: bday15 }],
                    }),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-9' }) });
                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith(
                    'update_holiday_family',
                    expect.objectContaining({
                        p_children: [
                            expect.objectContaining({
                                name: 'Sample Teen',
                                birthdate: bday15,
                                age: 15,
                            }),
                        ],
                    })
                );
            });

            it('rejects invalid payloads', async () => {
                const { PATCH } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'PATCH',
                    body: JSON.stringify({ ...validBody, children: [] }),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(400);
                expect(mockRpc).not.toHaveBeenCalledWith('update_holiday_family', expect.anything());
            });

            it('returns 404 when the registration does not exist', async () => {
                mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'REGISTRATION_NOT_FOUND' } });

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'PATCH',
                    body: JSON.stringify(validBody),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(404);
            });

            it('returns 409 when the family already checked in', async () => {
                mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'ALREADY_CHECKED_IN' } });

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'PATCH',
                    body: JSON.stringify(validBody),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(409);
            });

            it.each([
                [{ code: 'PGRST202' }, 503],
                [{ code: 'P0001', message: 'ALREADY_CHECKED_IN' }, 409],
            ])('never writes family details outside the transaction when the RPC rejects the edit', async (error, status) => {
                mockRpc.mockResolvedValueOnce({ data: null, error });
                mockRegistrationMutation('waitlisted');

                const { PATCH } = await import('../staff/registrations/[id]/route');
                const res = await PATCH(new NextRequest('http://localhost/api/holiday/staff/registrations/reg-1', {
                    method: 'PATCH',
                    body: JSON.stringify(validBody),
                }), { params: Promise.resolve({ id: 'reg-1' }) });

                expect(res.status).toBe(status);
                expect(mockFrom).not.toHaveBeenCalled();
            });
        });

        it.each([
            ['gift cards', async () => {
                const { GET } = await import('../staff/gift-cards/route');
                return GET(new NextRequest('http://localhost/api/holiday/staff/gift-cards'));
            }],
            ['registrations', async () => {
                const { GET } = await import('../staff/registrations/route');
                return GET();
            }],
            ['check-in', async () => {
                const { POST } = await import('../staff/check-in/route');
                return POST(new NextRequest('http://localhost/api/holiday/staff/check-in', {
                    method: 'POST', body: JSON.stringify({ id: 'reg-1' }),
                }));
            }],
            ['undo check-in', async () => {
                const { POST } = await import('../staff/undo-checkin/route');
                return POST(new NextRequest('http://localhost/api/holiday/staff/undo-checkin', {
                    method: 'POST', body: JSON.stringify({ id: 'reg-1' }),
                }));
            }],
            ['notes', async () => {
                const { PATCH } = await import('../staff/notes/route');
                return PATCH(new NextRequest('http://localhost/api/holiday/staff/notes', {
                    method: 'PATCH', body: JSON.stringify({ id: 'reg-1', notes: 'test' }),
                }));
            }],
            ['walk-in', async () => {
                const { POST } = await import('../staff/walk-in/route');
                return POST(new NextRequest('http://localhost/api/holiday/staff/walk-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Parent', phone: '6505550123', city: 'Mountain View',
                        children: [{ name: 'Child', age: 7 }],
                    }),
                }));
            }],
            ['waitlist', async () => {
                const { POST } = await import('../staff/waitlist/route');
                return POST(new NextRequest('http://localhost/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Parent', phone: '6505550123', city: 'Mountain View',
                        children: [{ name: 'Child', birthdate: '2019-01-01', age: 7, school: 'School' }],
                    }),
                }));
            }],
            ['delete', async () => {
                const { DELETE } = await import('../staff/registrations/[id]/route');
                return DELETE(
                    new NextRequest('http://localhost/api/holiday/staff/registrations/reg-1', { method: 'DELETE' }),
                    { params: Promise.resolve({ id: 'reg-1' }) }
                );
            }],
            ['update', async () => {
                const { PATCH } = await import('../staff/registrations/[id]/route');
                return PATCH(
                    new NextRequest('http://localhost/api/holiday/staff/registrations/reg-1', {
                        method: 'PATCH',
                        body: JSON.stringify({
                            parentName: 'Parent', phone: '6505550123', city: 'Mountain View',
                            children: [{ name: 'Child', age: 7 }],
                        }),
                    }),
                    { params: Promise.resolve({ id: 'reg-1' }) }
                );
            }],
            ['review', async () => {
                const { POST } = await import('../staff/registrations/[id]/review/route');
                return POST(
                    new NextRequest('http://localhost/api/holiday/staff/registrations/11111111-1111-4111-8111-111111111111/review', {
                        method: 'POST',
                        body: JSON.stringify({ action: 'approve' }),
                    }),
                    { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) }
                );
            }],
        ])('returns 403 from the %s endpoint for a non-staff role', async (_name, invoke) => {
            mockAuth.mockResolvedValueOnce({
                user: { id: 'board-1', email: 'board@example.com', role: 'board' },
            });

            const res = await invoke();

            expect(res.status).toBe(403);
        });
    });

    describe('POST /api/holiday/staff/registrations/[id]/review', () => {
        const validId = '11111111-1111-4111-8111-111111111111';

        it('rejects invalid review actions with 400', async () => {
            const { POST } = await import('../staff/registrations/[id]/review/route');
            const res = await POST(
                new NextRequest(`http://localhost/api/holiday/staff/registrations/${validId}/review`, {
                    method: 'POST',
                    body: JSON.stringify({ action: 'delete' }),
                }),
                { params: Promise.resolve({ id: validId }) }
            );
            expect(res.status).toBe(400);
        });

        it('approves a registration via review_holiday_registration RPC', async () => {
            mockRpc.mockResolvedValueOnce({
                data: {
                    id: validId,
                    status: 'registered',
                    review_status: 'approved',
                    reviewed_at: '2026-12-20T18:00:00Z',
                    reviewed_by: 'Staff User',
                    updated_at: '2026-12-20T18:00:00Z',
                },
                error: null,
            });
            const { POST } = await import('../staff/registrations/[id]/review/route');
            const res = await POST(
                new NextRequest(`http://localhost/api/holiday/staff/registrations/${validId}/review`, {
                    method: 'POST',
                    body: JSON.stringify({ action: 'approve' }),
                }),
                { params: Promise.resolve({ id: validId }) }
            );
            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json.registration.review_status).toBe('approved');
            expect(mockRpc).toHaveBeenCalledWith('review_holiday_registration', expect.objectContaining({
                p_id: validId,
                p_action: 'approve',
                p_staff: 'Staff User',
            }));
        });

        it('cancels a pending registration and returns 409 when already checked in', async () => {
            mockRpc.mockResolvedValueOnce({
                data: {
                    id: validId,
                    status: 'cancelled',
                    review_status: 'rejected',
                    reviewed_at: '2026-12-20T18:05:00Z',
                    reviewed_by: 'Staff User',
                    updated_at: '2026-12-20T18:05:00Z',
                },
                error: null,
            });
            const { POST } = await import('../staff/registrations/[id]/review/route');
            const cancelRes = await POST(
                new NextRequest(`http://localhost/api/holiday/staff/registrations/${validId}/review`, {
                    method: 'POST',
                    body: JSON.stringify({ action: 'cancel' }),
                }),
                { params: Promise.resolve({ id: validId }) }
            );
            expect(cancelRes.status).toBe(200);
            expect((await cancelRes.json()).registration.status).toBe('cancelled');

            mockRpc.mockResolvedValueOnce({ data: null, error: null });
            const conflictRes = await POST(
                new NextRequest(`http://localhost/api/holiday/staff/registrations/${validId}/review`, {
                    method: 'POST',
                    body: JSON.stringify({ action: 'cancel' }),
                }),
                { params: Promise.resolve({ id: validId }) }
            );
            expect(conflictRes.status).toBe(409);
        });
    });

    describe('GET /api/holiday/report', () => {
        const rawRow = {
            id: 'rep-1',
            ticket_number: 42,
            event_year: new Date().getFullYear(),
            parent_name: 'Secret Parent',
            phone: '650-555-0199',
            city: 'Mountain View',
            housing_status: 'house_apartment',
            income_range: '0_40k',
            time_slot: '09:00 AM - 09:20 AM',
            language: 'es',
            status: 'checked_in',
            grocery_cards: 1,
            teen_cards: 1,
            notes: 'Private note',
            checked_in_at: '2026-12-20T18:00:00Z',
            checked_in_by: 'Staff Name',
            review_status: 'needs_review',
            fraud_flags: [{ code: 'impossible_sibling_gap', severity: 'high', message: 'Sensitive flag' }],
            reviewed_by: 'Reviewer',
            reviewed_at: '2026-12-20T18:01:00Z',
            created_at: '2026-11-01T10:00:00Z',
            updated_at: '2026-12-20T18:00:00Z',
            holiday_children: [
                {
                    id: 'c-1',
                    name: 'Secret Child',
                    birthdate: '2012-04-10',
                    age: 14,
                    school: 'Castro',
                    gender: 'girl',
                    created_at: '2026-11-01T10:00:00Z',
                },
            ],
            holiday_gift_cards: [],
        };

        it('returns de-identified registrations for board role and rejects unauthorized roles', async () => {
            mockFrom.mockImplementation(() => ({
                select: () => ({
                    eq: () => ({
                        order: () => Promise.resolve({ data: [rawRow], error: null }),
                    }),
                }),
            }));

            const { GET } = await import('../report/route');

            mockAuth.mockResolvedValueOnce(null);
            expect((await GET()).status).toBe(401);

            mockAuth.mockResolvedValueOnce({
                user: { id: 'chk-1', email: 'checkin@example.com', role: 'checkin' },
            });
            expect((await GET()).status).toBe(403);

            mockAuth.mockResolvedValueOnce({
                user: { id: 'board-1', email: 'board@example.com', role: 'board' },
            });
            const res = await GET();
            expect(res.status).toBe(200);
            const json = await res.json();
            const reg = json.registrations[0];
            expect(reg.parentName).toBe('');
            expect(reg.phone).toBe('');
            expect(reg.ticketNumber).toBe(0);
            expect(reg.notes).toBeUndefined();
            expect(reg.checkedInBy).toBeUndefined();
            expect(reg.fraudFlags).toBeUndefined();
            expect(reg.reviewStatus).toBeUndefined();
            expect(reg.shopperToken).toBeUndefined();
            expect(reg.children[0]).toEqual({
                id: 'c-1',
                name: '',
                age: 14,
                ageGroup: 'teen_14',
                gender: 'girl',
            });
            expect(JSON.stringify(json)).not.toMatch(/Secret Parent|650-555-0199|Private note|Staff Name|Sensitive flag|Secret Child|Castro/);
        });
    });
});
