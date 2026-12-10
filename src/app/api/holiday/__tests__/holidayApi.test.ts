import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { calculateAge } from '@/lib/holiday/ageGroups';
import { verifyHolidayShopperToken } from '@/lib/holiday/shopperToken';

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockAuth = vi.fn();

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
                    phone: '6505551234',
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
                    phone: '6505551234',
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
                    phone: '6505551234',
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
                    phone: '6505551234',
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
                            phone: '6505551234',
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
                    phone: '6505551234',
                    city: 'Mountain View',
                    children: [1, 2, 3].map((n) => ({
                        name: `Child ${n}`,
                        birthdate: '2019-03-15',
                        age: 7,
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
                    phone: '6505551234',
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
                    phone: '6505551234',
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
                    phone: '6505551234',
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
                    phone: '6505551234',
                    city: 'Mountain View',
                    language: 'en',
                    children: [{ name: 'Child A', birthdate: '2019-03-15', age: 7, school: 'Mountain View High' }],
                }),
            });

            const res = await POST(req);
            expect(res.status).toBe(200);
            const json = await res.json();
            expect(mockRpc).toHaveBeenCalledWith('register_holiday_family', expect.objectContaining({
                p_parent_name: 'Jane Doe',
                p_phone: '6505551234',
                p_city: 'Mountain View',
            }));
            expect(json.registration.timeSlot).toBe('09:00 AM - 09:20 AM');
            expect(json.registration.ticketNumber).toBe(1);
            expect(json.registration.ticketToken).toMatch(/^HCT1\./);
            expect(json.registration.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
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
                    phone: '6505550000',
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
                    phone: '6505550000',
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
                    parentName: 'María López',
                    phone: '6505551234',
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
            parent_name: 'Maria Lopez',
            phone: '(650) 555-2222',
            city: 'Mountain View',
            time_slot: '10:00 AM - 10:20 AM',
            language: 'es',
        };

        function mockLookupSources(rows: any[] = [lookupRow]) {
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
                                data: [{ id: 'c1' }, { id: 'c2' }],
                                error: null,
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
                    phone: '+1 (650) 555-2222',
                    parentName: 'maria lopez',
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
            expect(json.registration.phone).toBe('(650) 555-2222');
        });

        it('returns a localized 404 when the phone and name do not match', async () => {
            mockLookupSources([]);

            const { POST } = await import('../lookup/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-2222',
                    parentName: 'Maria Lopez',
                    language: 'es',
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(404);
            const json = await res.json();
            expect(json.error).toMatch(/No encontramos un boleto/i);
        });

        it('returns 429 when the lookup limiter rejects the client', async () => {
            mockRpc.mockImplementation(() => Promise.resolve({ data: false, error: null }));

            const { POST } = await import('../lookup/route');
            const req = new NextRequest('http://localhost:3000/api/holiday/lookup', {
                method: 'POST',
                body: JSON.stringify({
                    phone: '(650) 555-2222',
                    parentName: 'Maria Lopez',
                    language: 'es',
                }),
            });

            const res = await POST(req);

            expect(res.status).toBe(429);
            expect(mockFrom).not.toHaveBeenCalled();
        });
    });

    describe('POST /api/holiday/duplicate-check', () => {
        it('returns only an existence flag for a matching phone', async () => {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: [{ phone: '(650) 555-1234' }],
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
                body: JSON.stringify({ phone: '+1 650 555 1234', language: 'es' }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json).toEqual({ exists: true });
        });

        it('returns false when the phone is not registered', async () => {
            mockFrom.mockImplementation((table: string) => {
                if (table === 'holiday_registrations') {
                    return {
                        select: () => ({
                            eq: () => Promise.resolve({
                                data: [{ phone: '(408) 555-9999' }],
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
                body: JSON.stringify({ phone: '6505551234', language: 'en' }),
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            const json = await res.json();
            expect(json).toEqual({ exists: false });
        });
    });

    describe('GET /api/holiday/slots', () => {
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
                                                phone: '650-555-1111',
                                                city: 'Mountain View',
                                                housing_status: 'house_apartment',
                                                income_range: '0_40k',
                                                time_slot: '09:00 AM - 09:20 AM',
                                                language: 'en',
                                                status: 'registered',
                                                grocery_cards: 1,
                                                teen_cards: 0,
                                            },
                                        ],
                                        error: null,
                                    }),
                                }),
                            }),
                        };
                    }
                    if (table === 'holiday_children') {
                        return {
                            select: () => ({
                                in: () => Promise.resolve({
                                    data: [
                                        {
                                            id: 'child-1',
                                            registration_id: 'reg-1',
                                            name: 'Kid A',
                                            age: 6,
                                            age_group: 'child',
                                        },
                                    ],
                                    error: null,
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
                                                    parent_name: 'Rosa Delgado',
                                                    phone: '(650) 555-0109',
                                                    city: 'Mountain View',
                                                    housing_status: 'house_apartment',
                                                    income_range: '0_40k',
                                                    time_slot: '09:00 AM - 09:20 AM',
                                                    language: 'es',
                                                    status: 'registered',
                                                    grocery_cards: 1,
                                                    teen_cards: 0,
                                                },
                                            ],
                                            error: null,
                                        }),
                                }),
                            }),
                        };
                    }
                    if (table === 'holiday_children') {
                        return {
                            select: () => ({
                                in: () =>
                                    Promise.resolve({
                                        data: [
                                            {
                                                id: 'child-maya',
                                                registration_id: 'reg-9',
                                                name: 'Maya Delgado',
                                                birthdate: bday15,
                                                age: 0,
                                                age_group: 'infant',
                                            },
                                        ],
                                        error: null,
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
                expect(json.registrations[0].teenCards).toBe(1);
                expect(json.registrations[0].children[0].age).toBe(15);
                expect(json.registrations[0].children[0].ageGroup).toBe('teen_15');

                const verifiedShopper = verifyHolidayShopperToken(json.registrations[0].shopperToken);
                expect(verifiedShopper.valid).toBe(true);
                if (verifiedShopper.valid) {
                    expect(verifiedShopper.payload.children[0].age).toBe(15);
                    expect(verifiedShopper.payload.children[0].ageGroup).toBe('teen_15');
                }
            });
        });

        describe('POST /api/holiday/staff/check-in', () => {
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

            it('updates registration to checked_in', async () => {
                mockFrom.mockImplementationOnce(() => ({
                    update: (updates: any) => ({
                        eq: () => ({
                            select: () => ({
                                single: () => Promise.resolve({
                                    data: { id: 'reg-1', status: 'checked_in', ...updates },
                                    error: null,
                                }),
                            }),
                        }),
                    }),
                }));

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
                        phone: '6505551234',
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
                        phone: '6505551234',
                        city: 'Mountain View',
                        children: [{
                            name: 'Walk In Kid',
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
                        birthdate: '2016-04-01',
                        school: 'Castro Elementary',
                        age: calculateAge('2016-04-01'),
                        gender: null,
                    })],
                }));
            });

            it('rejects a walk-in child without a birthdate or school', async () => {
                const { POST } = await import('../staff/walk-in/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/walk-in', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Walk In Parent',
                        phone: '6505551234',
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
                        phone: '6505552410',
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
                        phone: '6505552410',
                        city: 'Mountain View',
                        children: [{
                            name: 'Wait Kid',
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
                    p_children: [expect.objectContaining({ gender: 'girl' })],
                }));
                const json = await res.json();
                expect(json.registration.ticketNumber).toBe(241);
                expect(json.registration.status).toBe('waitlisted');
                expect(json.registration.shopperToken).toBeDefined();
            });

            it('saves a waitlist family when the new RPC has not reached the shared preview database', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: null,
                    error: {
                        code: 'PGRST202',
                        message: 'Could not find the function public.create_holiday_waitlist_family in the schema cache',
                    },
                });

                const insertRegistration = vi.fn(() => ({
                    select: () => ({
                        single: () => Promise.resolve({
                            data: {
                                id: 'reg-compatible',
                                ticket_number: 241,
                                event_year: 2026,
                                parent_name: 'Preview Parent',
                                phone: '6505552410',
                                city: 'Mountain View',
                                housing_status: 'outside',
                                income_range: '0_40k',
                                time_slot: 'Waitlist',
                                language: 'en',
                                status: 'waitlisted',
                                grocery_cards: 1,
                                teen_cards: 0,
                                created_at: '2026-12-10T12:00:00Z',
                                updated_at: '2026-12-10T12:00:00Z',
                            },
                            error: null,
                        }),
                    }),
                }));
                mockFrom.mockImplementation((table: string) => {
                    if (table === 'holiday_registrations') {
                        return {
                            select: () => ({
                                order: () => ({
                                    limit: () => ({
                                        maybeSingle: () => Promise.resolve({
                                            data: { ticket_number: 240 },
                                            error: null,
                                        }),
                                    }),
                                }),
                            }),
                            insert: insertRegistration,
                        };
                    }
                    if (table === 'holiday_children') {
                        return {
                            insert: (rows: any[]) => ({
                                select: () => Promise.resolve({
                                    data: rows.map((row, index) => ({
                                        ...row,
                                        id: `child-${index}`,
                                        created_at: '2026-12-10T12:00:00Z',
                                    })),
                                    error: null,
                                }),
                            }),
                        };
                    }
                    return {};
                });

                const { POST } = await import('../staff/waitlist/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Preview Parent',
                        phone: '6505552410',
                        city: 'Mountain View',
                        housingStatus: 'outside',
                        incomeRange: '0_40k',
                        language: 'en',
                        children: [{
                            name: 'Preview Child',
                            birthdate: '2020-04-01',
                            age: 6,
                            school: 'Mountain View School',
                        }],
                    }),
                });

                const res = await POST(req);

                expect(res.status).toBe(200);
                expect(insertRegistration).toHaveBeenCalledWith(
                    expect.objectContaining({
                        ticket_number: 241,
                        status: 'waitlisted',
                        time_slot: 'Waitlist',
                    })
                );
                const json = await res.json();
                expect(json.registration.children[0].gender).toBeUndefined();
                expect(json.registration.status).toBe('waitlisted');
            });
        });

        describe('POST /api/holiday/staff/undo-checkin', () => {
            it('reverts registration to registered', async () => {
                mockFrom.mockImplementation((table: string) => {
                    if (table === 'holiday_registrations') {
                        return {
                            select: () => ({
                                eq: () => ({
                                    single: () => Promise.resolve({ data: { time_slot: '09:00 AM - 09:20 AM' }, error: null }),
                                }),
                            }),
                            update: () => ({
                                eq: () => Promise.resolve({ error: null }),
                            }),
                        };
                    }
                    return {};
                });

                const { POST } = await import('../staff/undo-checkin/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-1' }),
                });

                const res = await POST(req);
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.success).toBe(true);
            });

            it('reverts waitlist check-in back to waitlisted status', async () => {
                const updateSpy = vi.fn(() => ({
                    eq: () => Promise.resolve({ error: null }),
                }));
                mockFrom.mockImplementation((table: string) => {
                    if (table === 'holiday_registrations') {
                        return {
                            select: () => ({
                                eq: () => ({
                                    single: () => Promise.resolve({ data: { time_slot: 'Waitlist' }, error: null }),
                                }),
                            }),
                            update: updateSpy,
                        };
                    }
                    return {};
                });

                const { POST } = await import('../staff/undo-checkin/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/undo-checkin', {
                    method: 'POST',
                    body: JSON.stringify({ id: 'reg-waitlist' }),
                });

                const res = await POST(req);
                expect(res.status).toBe(200);
                expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 'waitlisted' }));
            });
        });

        describe('DELETE /api/holiday/staff/registrations/[id]', () => {
            it('deletes a registration', async () => {
                mockFrom.mockImplementationOnce(() => ({
                    delete: () => ({
                        eq: () => Promise.resolve({ error: null }),
                    }),
                }));

                const { DELETE } = await import('../staff/registrations/[id]/route');
                const req = new NextRequest('http://localhost:3000/api/holiday/staff/registrations/reg-1', {
                    method: 'DELETE',
                });

                const res = await DELETE(req, { params: Promise.resolve({ id: 'reg-1' }) });
                expect(res.status).toBe(200);
                const json = await res.json();
                expect(json.success).toBe(true);
            });
        });

        describe('PATCH /api/holiday/staff/registrations/[id]', () => {
            const validBody = {
                parentName: 'Jane Doe',
                phone: '6505551234',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'Child A', age: 7 }],
            };

            it('updates parent info and children, keeping ticket and slot', async () => {
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-1',
                        ticketNumber: 5,
                        eventYear: 2026,
                        parentName: 'Jane Doe',
                        phone: '6505551234',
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
                }));
                const json = await res.json();
                expect(json.registration.ticketNumber).toBe(5);
                expect(json.registration.timeSlot).toBe('09:00 AM - 09:20 AM');
                expect(json.registration.shopperToken).toBeDefined();
            });

            it('recomputes child age from birthdate when staff edit payload contains age 0', async () => {
                const currentYear = new Date().getFullYear();
                const bday15 = `${currentYear - 15}-01-01`;
                mockRpc.mockResolvedValueOnce({
                    data: {
                        id: 'reg-9',
                        ticketNumber: 9,
                        eventYear: currentYear,
                        parentName: 'Rosa Delgado',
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
                        children: [{ name: 'Maya Delgado', age: 0, birthdate: bday15 }],
                    }),
                });

                const res = await PATCH(req, { params: Promise.resolve({ id: 'reg-9' }) });
                expect(res.status).toBe(200);
                expect(mockRpc).toHaveBeenCalledWith(
                    'update_holiday_family',
                    expect.objectContaining({
                        p_children: [
                            expect.objectContaining({
                                name: 'Maya Delgado',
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
        });

        it.each([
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
                        parentName: 'Parent', phone: '6505551234', city: 'Mountain View',
                        children: [{ name: 'Child', age: 7 }],
                    }),
                }));
            }],
            ['waitlist', async () => {
                const { POST } = await import('../staff/waitlist/route');
                return POST(new NextRequest('http://localhost/api/holiday/staff/waitlist', {
                    method: 'POST',
                    body: JSON.stringify({
                        parentName: 'Parent', phone: '6505551234', city: 'Mountain View',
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
                            parentName: 'Parent', phone: '6505551234', city: 'Mountain View',
                            children: [{ name: 'Child', age: 7 }],
                        }),
                    }),
                    { params: Promise.resolve({ id: 'reg-1' }) }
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
});
