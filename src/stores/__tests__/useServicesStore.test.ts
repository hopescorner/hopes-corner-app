import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useServicesStore } from '../useServicesStore';
import { useGuestsStore } from '../useGuestsStore';

// Mock dependencies
const mockRpcResult = {
    single: vi.fn().mockResolvedValue({ data: { id: 'new-id' }, error: null }),
};
const mockSupabase = {
    from: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    not: vi.fn().mockResolvedValue({ count: 0, error: null }),
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: 'new-id' }, error: null }),
    rpc: vi.fn().mockReturnValue(mockRpcResult),
};

vi.mock('@/lib/supabase/client', () => ({
    createClient: () => mockSupabase,
}));

vi.mock('@/lib/utils/supabasePagination', () => ({
    fetchAllPaginated: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/utils/mappers', () => ({
    mapShowerRow: vi.fn((row: any) => row ? { ...row, id: row.id || 'mapped-shower-id', date: row.scheduled_for || '2025-01-06' } : null),
    mapLaundryRow: vi.fn((row: any) => row ? { ...row, id: row.id || 'mapped-laundry-id', date: row.scheduled_for || '2025-01-06' } : null),
    mapBicycleRow: vi.fn((row: any) => row ? { ...row, id: row.id || 'mapped-bicycle-id', date: row.requested_at || '2025-01-06' } : null),
    mapHaircutRow: vi.fn((row: any) => row ? { ...row, id: row.id || 'mapped-haircut-id', date: row.service_date || '2025-01-06' } : null),
    mapHolidayRow: vi.fn((row: any) => row ? { ...row, id: row.id || 'mapped-holiday-id', date: row.visit_date || '2025-01-06' } : null),
    mapShowerStatusToDb: vi.fn((status: string) => status === 'awaiting' ? 'booked' : status),
    mapShowerStatusToApp: vi.fn((status: string) => status === 'booked' ? 'awaiting' : status),
}));

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => '2025-01-06',
    pacificDateStringFrom: (d: string | Date = new Date()) => (typeof d === 'string' ? d.split('T')[0] : '2025-01-06'),
    weekStartPacificDateString: () => '2025-01-06',
    nextWeekStartPacificDateString: () => '2025-01-13',
    formatDateForDisplay: () => 'Jan 13',
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
}));

const createMockShowerRecord = (overrides = {}) => ({
    id: 'shower-1',
    guestId: 'guest-1',
    date: '2025-01-06',
    slotTime: '08:00',
    status: 'waiting',
    createdAt: '2025-01-06T08:00:00Z',
    ...overrides,
});

const createMockLaundryRecord = (overrides = {}) => ({
    id: 'laundry-1',
    guestId: 'guest-1',
    date: '2025-01-06',
    slotTime: '08:00 - 09:00',
    status: 'waiting',
    loadsQuantity: 1,
    isOffsite: false,
    createdAt: '2025-01-06T08:00:00Z',
    ...overrides,
});

const createMockBicycleRecord = (overrides = {}) => ({
    id: 'bicycle-1',
    guestId: 'guest-1',
    date: '2025-01-06',
    serviceType: 'repair',
    description: 'Flat tire fix',
    isNewBicycle: false,
    status: 'pending',
    createdAt: '2025-01-06T08:00:00Z',
    ...overrides,
});

describe('useServicesStore', () => {
    beforeEach(() => {
        useServicesStore.setState({
            showerRecords: [],
            laundryRecords: [],
            bicycleRecords: [],
            haircutRecords: [],
            holidayRecords: [],
        });
        useGuestsStore.setState({ guests: [] } as any);
        vi.clearAllMocks();

        // Reset mocks to ensure no leakages
        mockSupabase.from.mockReturnThis();
        mockSupabase.select.mockReturnThis();
        mockSupabase.insert.mockReturnThis();
        mockSupabase.update.mockReturnThis();
        mockSupabase.delete.mockReturnThis();
        mockSupabase.eq.mockReturnThis();
        mockSupabase.in.mockReturnThis();
        mockSupabase.or.mockReturnThis();
        mockSupabase.order.mockReturnThis();
        mockSupabase.limit.mockReturnThis();

        mockSupabase.single.mockReset();
        mockSupabase.single.mockResolvedValue({ data: { id: 'new-id' }, error: null });

        // Reset RPC mock
        mockRpcResult.single.mockReset();
        mockRpcResult.single.mockResolvedValue({ data: { id: 'new-id' }, error: null });
        mockSupabase.rpc.mockReset();
        mockSupabase.rpc.mockReturnValue(mockRpcResult);
    });

    describe('initial state', () => {
        it('starts with empty shower records', () => {
            const { showerRecords } = useServicesStore.getState();
            expect(showerRecords).toEqual([]);
        });

        it('starts with empty laundry records', () => {
            const { laundryRecords } = useServicesStore.getState();
            expect(laundryRecords).toEqual([]);
        });

        it('starts with empty bicycle records', () => {
            const { bicycleRecords } = useServicesStore.getState();
            expect(bicycleRecords).toEqual([]);
        });
    });

    describe('shower records', () => {
        describe('state management', () => {
            it('can add a shower record', () => {
                const record = createMockShowerRecord();
                useServicesStore.setState({ showerRecords: [record] });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords.length).toBe(1);
            });

            it('can add multiple shower records', () => {
                const records = [
                    createMockShowerRecord({ id: 's1' }),
                    createMockShowerRecord({ id: 's2' }),
                    createMockShowerRecord({ id: 's3' }),
                ];

                useServicesStore.setState({ showerRecords: records });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords.length).toBe(3);
            });

            it('can remove a shower record', () => {
                useServicesStore.setState({
                    showerRecords: [
                        createMockShowerRecord({ id: 's1' }),
                        createMockShowerRecord({ id: 's2' }),
                    ],
                });

                useServicesStore.setState((state) => ({
                    showerRecords: state.showerRecords.filter((r) => r.id !== 's1'),
                }));

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords.length).toBe(1);
            });

            it('can update a shower record status', () => {
                useServicesStore.setState({
                    showerRecords: [createMockShowerRecord({ id: 's1', status: 'waiting' })],
                });

                useServicesStore.setState((state) => ({
                    showerRecords: state.showerRecords.map((r) =>
                        r.id === 's1' ? { ...r, status: 'showering' } : r
                    ),
                }));

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords[0].status).toBe('showering');
            });
        });

        describe('filtering', () => {
            it('filters showers by date', () => {
                const records = [
                    createMockShowerRecord({ id: 's1', date: '2025-01-06' }),
                    createMockShowerRecord({ id: 's2', date: '2025-01-05' }),
                ];

                useServicesStore.setState({ showerRecords: records });

                const { showerRecords } = useServicesStore.getState();
                const todayShowers = showerRecords.filter((r) => r.date === '2025-01-06');
                expect(todayShowers.length).toBe(1);
            });

            it('filters showers by status', () => {
                const records = [
                    createMockShowerRecord({ id: 's1', status: 'waiting' }),
                    createMockShowerRecord({ id: 's2', status: 'showering' }),
                    createMockShowerRecord({ id: 's3', status: 'completed' }),
                ];

                useServicesStore.setState({ showerRecords: records });

                const { showerRecords } = useServicesStore.getState();
                const waitingShowers = showerRecords.filter((r) => r.status === 'waiting');
                expect(waitingShowers.length).toBe(1);
            });

            it('filters showers by slot time', () => {
                const records = [
                    createMockShowerRecord({ id: 's1', slotTime: '08:00' }),
                    createMockShowerRecord({ id: 's2', slotTime: '08:30' }),
                    createMockShowerRecord({ id: 's3', slotTime: '08:00' }),
                ];

                useServicesStore.setState({ showerRecords: records });

                const { showerRecords } = useServicesStore.getState();
                const slot8Showers = showerRecords.filter((r) => r.slotTime === '08:00');
                expect(slot8Showers.length).toBe(2);
            });

            it('filters showers by guest ID', () => {
                const records = [
                    createMockShowerRecord({ id: 's1', guestId: 'guest-1' }),
                    createMockShowerRecord({ id: 's2', guestId: 'guest-2' }),
                    createMockShowerRecord({ id: 's3', guestId: 'guest-1' }),
                ];

                useServicesStore.setState({ showerRecords: records });

                const { showerRecords } = useServicesStore.getState();
                const guest1Showers = showerRecords.filter((r) => r.guestId === 'guest-1');
                expect(guest1Showers.length).toBe(2);
            });
        });

        describe('status workflow', () => {
            it('tracks waiting status', () => {
                const record = createMockShowerRecord({ status: 'waiting' });
                useServicesStore.setState({ showerRecords: [record] });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords[0].status).toBe('waiting');
            });

            it('tracks showering status', () => {
                const record = createMockShowerRecord({ status: 'showering' });
                useServicesStore.setState({ showerRecords: [record] });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords[0].status).toBe('showering');
            });

            it('tracks completed status', () => {
                const record = createMockShowerRecord({ status: 'completed' });
                useServicesStore.setState({ showerRecords: [record] });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords[0].status).toBe('completed');
            });

            it('tracks no-show status', () => {
                const record = createMockShowerRecord({ status: 'no-show' });
                useServicesStore.setState({ showerRecords: [record] });

                const { showerRecords } = useServicesStore.getState();
                expect(showerRecords[0].status).toBe('no-show');
            });
        });

        describe('shelter guest restrictions', () => {
            it('blocks shower bookings for shelter guests', async () => {
                useGuestsStore.setState({
                    guests: [{ id: 'guest-1', shelterGuest: true }],
                } as any);

                await expect(useServicesStore.getState().addShowerRecord('guest-1', '08:00')).rejects.toThrow(
                    'Shower and laundry services provided at shelter.'
                );
            });

            it('blocks laundry bookings for shelter guests', async () => {
                useGuestsStore.setState({
                    guests: [{ id: 'guest-1', shelterGuest: true }],
                } as any);

                await expect(useServicesStore.getState().addLaundryRecord('guest-1', 'onsite', '08:00 - 09:00')).rejects.toThrow(
                    'Shower and laundry services provided at shelter.'
                );
            });

            it('blocks shelter guests from joining shower waitlist', async () => {
                useGuestsStore.setState({
                    guests: [{ id: 'guest-1', shelterGuest: true }],
                } as any);

                await expect(useServicesStore.getState().addShowerWaitlist('guest-1')).rejects.toThrow(
                    'Shower and laundry services provided at shelter.'
                );
            });

            it('blocks shelter guests from joining laundry waitlist', async () => {
                useGuestsStore.setState({
                    guests: [{ id: 'guest-1', shelterGuest: true }],
                } as any);

                await expect(useServicesStore.getState().addLaundryWaitlist('guest-1', 'onsite')).rejects.toThrow(
                    'Shower and laundry services provided at shelter.'
                );
            });

            it('restores booking availability when an existing guest is unenrolled', async () => {
                useGuestsStore.setState({
                    guests: [{ id: 'guest-1', shelterGuest: false }],
                } as any);

                mockRpcResult.single.mockResolvedValueOnce({
                    data: { id: 'shower-unrolled', guest_id: 'guest-1', scheduled_time: '08:00', status: 'booked' },
                    error: null,
                });

                const result = await useServicesStore.getState().addShowerRecord('guest-1', '08:00');
                expect(result).toBeDefined();
            });
        });
    });

    describe('laundry records', () => {
        describe('state management', () => {
            it('can add a laundry record', () => {
                const record = createMockLaundryRecord();
                useServicesStore.setState({ laundryRecords: [record] });

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.length).toBe(1);
            });

            it('can add multiple laundry records', () => {
                const records = [
                    createMockLaundryRecord({ id: 'l1' }),
                    createMockLaundryRecord({ id: 'l2' }),
                ];

                useServicesStore.setState({ laundryRecords: records });

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.length).toBe(2);
            });

            it('can remove a laundry record', () => {
                useServicesStore.setState({
                    laundryRecords: [
                        createMockLaundryRecord({ id: 'l1' }),
                        createMockLaundryRecord({ id: 'l2' }),
                    ],
                });

                useServicesStore.setState((state) => ({
                    laundryRecords: state.laundryRecords.filter((r) => r.id !== 'l1'),
                }));

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.length).toBe(1);
            });

            it('can update laundry record status', () => {
                useServicesStore.setState({
                    laundryRecords: [createMockLaundryRecord({ id: 'l1', status: 'waiting' })],
                });

                useServicesStore.setState((state) => ({
                    laundryRecords: state.laundryRecords.map((r) =>
                        r.id === 'l1' ? { ...r, status: 'in-progress' } : r
                    ),
                }));

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords[0].status).toBe('in-progress');
            });
        });

        describe('filtering', () => {
            it('filters laundry by date', () => {
                const records = [
                    createMockLaundryRecord({ id: 'l1', date: '2025-01-06' }),
                    createMockLaundryRecord({ id: 'l2', date: '2025-01-05' }),
                ];

                useServicesStore.setState({ laundryRecords: records });

                const { laundryRecords } = useServicesStore.getState();
                const todayLaundry = laundryRecords.filter((r) => r.date === '2025-01-06');
                expect(todayLaundry.length).toBe(1);
            });

            it('filters laundry by status', () => {
                const records = [
                    createMockLaundryRecord({ id: 'l1', status: 'waiting' }),
                    createMockLaundryRecord({ id: 'l2', status: 'washing' }),
                    createMockLaundryRecord({ id: 'l3', status: 'completed' }),
                ];

                useServicesStore.setState({ laundryRecords: records });

                const { laundryRecords } = useServicesStore.getState();
                const waitingLaundry = laundryRecords.filter((r) => r.status === 'waiting');
                expect(waitingLaundry.length).toBe(1);
            });

            it('filters laundry by offsite status', () => {
                const records = [
                    createMockLaundryRecord({ id: 'l1', isOffsite: false }),
                    createMockLaundryRecord({ id: 'l2', isOffsite: true }),
                    createMockLaundryRecord({ id: 'l3', isOffsite: false }),
                ];

                useServicesStore.setState({ laundryRecords: records });

                const { laundryRecords } = useServicesStore.getState();
                const onsiteLaundry = laundryRecords.filter((r) => !r.isOffsite);
                expect(onsiteLaundry.length).toBe(2);
            });
        });

        describe('load quantities', () => {
            it('tracks single load', () => {
                const record = createMockLaundryRecord({ loadsQuantity: 1 });
                useServicesStore.setState({ laundryRecords: [record] });

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords[0].loadsQuantity).toBe(1);
            });

            it('tracks multiple loads', () => {
                const record = createMockLaundryRecord({ loadsQuantity: 3 });
                useServicesStore.setState({ laundryRecords: [record] });

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords[0].loadsQuantity).toBe(3);
            });

            it('calculates total loads', () => {
                const records = [
                    createMockLaundryRecord({ id: 'l1', loadsQuantity: 1 }),
                    createMockLaundryRecord({ id: 'l2', loadsQuantity: 2 }),
                    createMockLaundryRecord({ id: 'l3', loadsQuantity: 3 }),
                ];

                useServicesStore.setState({ laundryRecords: records });

                const { laundryRecords } = useServicesStore.getState();
                const totalLoads = laundryRecords.reduce((sum, r) => sum + r.loadsQuantity, 0);
                expect(totalLoads).toBe(6);
            });
        });

        describe('status workflow', () => {
            it('tracks waiting status', () => {
                const record = createMockLaundryRecord({ status: 'waiting' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('waiting');
            });

            it('tracks washing status', () => {
                const record = createMockLaundryRecord({ status: 'washing' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('washing');
            });

            it('tracks drying status', () => {
                const record = createMockLaundryRecord({ status: 'drying' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('drying');
            });

            it('tracks folding status', () => {
                const record = createMockLaundryRecord({ status: 'folding' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('folding');
            });

            it('tracks ready status', () => {
                const record = createMockLaundryRecord({ status: 'ready' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('ready');
            });

            it('tracks completed status', () => {
                const record = createMockLaundryRecord({ status: 'completed' });
                useServicesStore.setState({ laundryRecords: [record] });
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('completed');
            });
        });
    });

    describe('bicycle records', () => {
        describe('state management', () => {
            it('can add a bicycle record', () => {
                const record = createMockBicycleRecord();
                useServicesStore.setState({ bicycleRecords: [record] });

                const { bicycleRecords } = useServicesStore.getState();
                expect(bicycleRecords.length).toBe(1);
            });

            it('can add multiple bicycle records', () => {
                const records = [
                    createMockBicycleRecord({ id: 'b1' }),
                    createMockBicycleRecord({ id: 'b2' }),
                ];

                useServicesStore.setState({ bicycleRecords: records });

                const { bicycleRecords } = useServicesStore.getState();
                expect(bicycleRecords.length).toBe(2);
            });

            it('can remove a bicycle record', () => {
                useServicesStore.setState({
                    bicycleRecords: [
                        createMockBicycleRecord({ id: 'b1' }),
                        createMockBicycleRecord({ id: 'b2' }),
                    ],
                });

                useServicesStore.setState((state) => ({
                    bicycleRecords: state.bicycleRecords.filter((r) => r.id !== 'b1'),
                }));

                const { bicycleRecords } = useServicesStore.getState();
                expect(bicycleRecords.length).toBe(1);
            });
        });

        describe('filtering', () => {
            it('filters bicycles by date', () => {
                const records = [
                    createMockBicycleRecord({ id: 'b1', date: '2025-01-06' }),
                    createMockBicycleRecord({ id: 'b2', date: '2025-01-05' }),
                ];

                useServicesStore.setState({ bicycleRecords: records });

                const { bicycleRecords } = useServicesStore.getState();
                const todayBicycles = bicycleRecords.filter((r) => r.date === '2025-01-06');
                expect(todayBicycles.length).toBe(1);
            });

            it('filters bicycles by service type', () => {
                const records = [
                    createMockBicycleRecord({ id: 'b1', serviceType: 'repair' }),
                    createMockBicycleRecord({ id: 'b2', serviceType: 'tune-up' }),
                    createMockBicycleRecord({ id: 'b3', serviceType: 'repair' }),
                ];

                useServicesStore.setState({ bicycleRecords: records });

                const { bicycleRecords } = useServicesStore.getState();
                const repairs = bicycleRecords.filter((r) => r.serviceType === 'repair');
                expect(repairs.length).toBe(2);
            });

            it('filters new bicycles', () => {
                const records = [
                    createMockBicycleRecord({ id: 'b1', isNewBicycle: true }),
                    createMockBicycleRecord({ id: 'b2', isNewBicycle: false }),
                    createMockBicycleRecord({ id: 'b3', isNewBicycle: true }),
                ];

                useServicesStore.setState({ bicycleRecords: records });

                const { bicycleRecords } = useServicesStore.getState();
                const newBicycles = bicycleRecords.filter((r) => r.isNewBicycle);
                expect(newBicycles.length).toBe(2);
            });

            it('filters by status', () => {
                const records = [
                    createMockBicycleRecord({ id: 'b1', status: 'pending' }),
                    createMockBicycleRecord({ id: 'b2', status: 'completed' }),
                    createMockBicycleRecord({ id: 'b3', status: 'pending' }),
                ];

                useServicesStore.setState({ bicycleRecords: records });

                const { bicycleRecords } = useServicesStore.getState();
                const pending = bicycleRecords.filter((r) => r.status === 'pending');
                expect(pending.length).toBe(2);
            });
        });

        describe('service types', () => {
            it('tracks repair service', () => {
                const record = createMockBicycleRecord({ serviceType: 'repair' });
                useServicesStore.setState({ bicycleRecords: [record] });
                expect(useServicesStore.getState().bicycleRecords[0].serviceType).toBe('repair');
            });

            it('tracks tune-up service', () => {
                const record = createMockBicycleRecord({ serviceType: 'tune-up' });
                useServicesStore.setState({ bicycleRecords: [record] });
                expect(useServicesStore.getState().bicycleRecords[0].serviceType).toBe('tune-up');
            });

            it('tracks new bicycle distribution', () => {
                const record = createMockBicycleRecord({ isNewBicycle: true });
                useServicesStore.setState({ bicycleRecords: [record] });
                expect(useServicesStore.getState().bicycleRecords[0].isNewBicycle).toBe(true);
            });
        });
    });

    describe('aggregate calculations', () => {
        it('counts total showers for today', () => {
            const records = [
                createMockShowerRecord({ id: 's1', date: '2025-01-06' }),
                createMockShowerRecord({ id: 's2', date: '2025-01-06' }),
                createMockShowerRecord({ id: 's3', date: '2025-01-05' }),
            ];

            useServicesStore.setState({ showerRecords: records });

            const { showerRecords } = useServicesStore.getState();
            const todayShowers = showerRecords.filter((r) => r.date === '2025-01-06');
            expect(todayShowers.length).toBe(2);
        });

        it('counts total laundry loads for today', () => {
            const records = [
                createMockLaundryRecord({ id: 'l1', date: '2025-01-06', loadsQuantity: 2 }),
                createMockLaundryRecord({ id: 'l2', date: '2025-01-06', loadsQuantity: 1 }),
                createMockLaundryRecord({ id: 'l3', date: '2025-01-05', loadsQuantity: 3 }),
            ];

            useServicesStore.setState({ laundryRecords: records });

            const { laundryRecords } = useServicesStore.getState();
            const todayLoads = laundryRecords
                .filter((r) => r.date === '2025-01-06')
                .reduce((sum, r) => sum + r.loadsQuantity, 0);
            expect(todayLoads).toBe(3);
        });

        it('counts unique guests across services', () => {
            useServicesStore.setState({
                showerRecords: [
                    createMockShowerRecord({ guestId: 'guest-1' }),
                    createMockShowerRecord({ guestId: 'guest-2' }),
                ],
                laundryRecords: [
                    createMockLaundryRecord({ guestId: 'guest-1' }),
                    createMockLaundryRecord({ guestId: 'guest-3' }),
                ],
                bicycleRecords: [
                    createMockBicycleRecord({ guestId: 'guest-2' }),
                ],
            });

            const state = useServicesStore.getState();
            const allGuests = new Set([
                ...state.showerRecords.map((r) => r.guestId),
                ...state.laundryRecords.map((r) => r.guestId),
                ...state.bicycleRecords.map((r) => r.guestId),
            ]);
            expect(allGuests.size).toBe(3);
        });
    });

    describe('edge cases', () => {
        it('handles empty arrays gracefully', () => {
            const state = useServicesStore.getState();
            expect(state.showerRecords.length).toBe(0);
            expect(state.laundryRecords.length).toBe(0);
            expect(state.bicycleRecords.length).toBe(0);
        });

        it('handles null guest IDs', () => {
            const record = createMockShowerRecord({ guestId: null as any });
            useServicesStore.setState({ showerRecords: [record] });

            const { showerRecords } = useServicesStore.getState();
            expect(showerRecords[0].guestId).toBeNull();
        });

        it('handles empty slot times', () => {
            const record = createMockShowerRecord({ slotTime: '' });
            useServicesStore.setState({ showerRecords: [record] });

            const { showerRecords } = useServicesStore.getState();
            expect(showerRecords[0].slotTime).toBe('');
        });

        it('handles future dates', () => {
            const record = createMockShowerRecord({ date: '2030-12-31' });
            useServicesStore.setState({ showerRecords: [record] });

            const { showerRecords } = useServicesStore.getState();
            expect(showerRecords[0].date).toBe('2030-12-31');
        });

        it('handles past dates', () => {
            const record = createMockLaundryRecord({ date: '2020-01-01' });
            useServicesStore.setState({ laundryRecords: [record] });

            const { laundryRecords } = useServicesStore.getState();
            expect(laundryRecords[0].date).toBe('2020-01-01');
        });
        describe('store actions (async)', () => {
            // Note: beforeEach at top level resets mocks

            describe('shower actions', () => {
                it('adds a shower record via atomic RPC when time is provided', async () => {
                    const mockData = { id: 's123', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockRpcResult.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addShowerRecord('g1', '08:00');

                    expect(result.id).toBe('s123');
                    expect(useServicesStore.getState().showerRecords).toHaveLength(1);
                    expect(mockSupabase.rpc).toHaveBeenCalledWith('book_shower_slot', {
                        p_guest_id: 'g1',
                        p_scheduled_for: '2025-01-06',
                        p_scheduled_time: '08:00',
                        p_status: 'booked',
                    });
                });

                it('replaces a cancelled shower when the booking RPC reactivates it', async () => {
                    useServicesStore.setState({
                        showerRecords: [createMockShowerRecord({
                            id: 's1',
                            guestId: 'g1',
                            date: '2025-01-06',
                            status: 'cancelled',
                        })],
                    });
                    mockRpcResult.single.mockResolvedValueOnce({
                        data: {
                            id: 's1',
                            guest_id: 'g1',
                            scheduled_for: '2025-01-06',
                            scheduled_time: '09:00',
                            status: 'booked',
                        },
                        error: null,
                    });

                    await useServicesStore.getState().addShowerRecord('g1', '09:00');

                    expect(useServicesStore.getState().showerRecords).toHaveLength(1);
                    expect(useServicesStore.getState().showerRecords[0]).toEqual(expect.objectContaining({
                        id: 's1',
                        status: 'booked',
                    }));
                });

                it('adds a shower record for a selected past date via RPC', async () => {
                    const mockData = { id: 's124', guest_id: 'g1', scheduled_for: '2025-01-04' };
                    mockRpcResult.single.mockResolvedValueOnce({ data: mockData, error: null });

                    await useServicesStore.getState().addShowerRecord('g1', '09:00', '2025-01-04');

                    expect(mockSupabase.rpc).toHaveBeenCalledWith('book_shower_slot', {
                        p_guest_id: 'g1',
                        p_scheduled_for: '2025-01-04',
                        p_scheduled_time: '09:00',
                        p_status: 'booked',
                    });
                });

                it('adds a completed shower record for a selected past date via RPC', async () => {
                    const mockData = { id: 's125', guest_id: 'g1', scheduled_for: '2025-01-04', status: 'done' };
                    mockRpcResult.single.mockResolvedValueOnce({ data: mockData, error: null });

                    await useServicesStore.getState().addShowerRecord('g1', '09:30', '2025-01-04', 'done');

                    expect(mockSupabase.rpc).toHaveBeenCalledWith('book_shower_slot', {
                        p_guest_id: 'g1',
                        p_scheduled_for: '2025-01-04',
                        p_scheduled_time: '09:30',
                        p_status: 'done',
                    });
                });

                it('adds a shower waitlist record successfully', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'w1', status: 'waitlisted' }, error: null });
                    await useServicesStore.getState().addShowerWaitlist('g1');
                    expect(useServicesStore.getState().showerRecords[0].status).toBe('waitlisted');
                });

                it('reactivates a cancelled shower when adding the guest to the waitlist', async () => {
                    useServicesStore.setState({
                        showerRecords: [createMockShowerRecord({
                            id: 's1',
                            guestId: 'g1',
                            date: '2025-01-06',
                            status: 'cancelled',
                        })],
                    });
                    mockSupabase.single.mockResolvedValueOnce({
                        data: {
                            id: 's1',
                            guest_id: 'g1',
                            scheduled_for: '2025-01-06',
                            scheduled_time: null,
                            status: 'waitlisted',
                        },
                        error: null,
                    });

                    await useServicesStore.getState().addShowerWaitlist('g1');

                    expect(mockSupabase.update).toHaveBeenCalledWith({
                        scheduled_time: null,
                        status: 'waitlisted',
                    });
                    expect(useServicesStore.getState().showerRecords).toHaveLength(1);
                    expect(useServicesStore.getState().showerRecords[0].status).toBe('waitlisted');
                });

                it('throws error when guestId is missing in addShowerRecord', async () => {
                    await expect(useServicesStore.getState().addShowerRecord('')).rejects.toThrow('Guest ID is required');
                });

                it('throws error when Supabase insert fails for no-time fallback path', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                    await expect(useServicesStore.getState().addShowerRecord('g1')).rejects.toThrow('Unable to save shower record');
                });

                it('rejects booking when shower slot is at capacity (RPC returns full error)', async () => {
                    mockRpcResult.single.mockResolvedValueOnce({
                        data: null,
                        error: { message: 'This shower slot is full (2/2). Please choose another time.' },
                    });

                    await expect(
                        useServicesStore.getState().addShowerRecord('g1', '08:00')
                    ).rejects.toThrow('This shower slot is full (2/2). Please choose another time.');

                    // Regular insert should never be called when time is provided
                    expect(mockSupabase.insert).not.toHaveBeenCalled();
                });

                it('allows booking when slot has room via RPC', async () => {
                    const mockData = { id: 's200', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockRpcResult.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addShowerRecord('g1', '08:00');
                    expect(result.id).toBe('s200');
                });

                it('falls back to regular insert when no time is provided', async () => {
                    const mockData = { id: 's201', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockSupabase.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addShowerRecord('g1');
                    expect(result.id).toBe('s201');
                    // RPC should NOT be called when no time is provided
                    expect(mockSupabase.rpc).not.toHaveBeenCalled();
                });

                it('throws user-friendly error when RPC fails with non-capacity error', async () => {
                    mockRpcResult.single.mockResolvedValueOnce({
                        data: null,
                        error: { message: 'connection timeout' },
                    });

                    await expect(
                        useServicesStore.getState().addShowerRecord('g1', '09:00')
                    ).rejects.toThrow('Unable to book shower slot. Please try again.');
                });

                it('updates shower status successfully', async () => {
                    useServicesStore.setState({ showerRecords: [createMockShowerRecord({ id: 's1', status: 'waiting' })] });
                    mockSupabase.update.mockReturnThis();
                    mockSupabase.eq.mockReturnThis();
                    mockSupabase.single.mockResolvedValueOnce({ data: null, error: null });

                    const success = await useServicesStore.getState().updateShowerStatus('s1', 'showering');
                    expect(success).toBe(true);
                    expect(useServicesStore.getState().showerRecords[0].status).toBe('showering');
                });

                it('retries a cancelled shower as an unscheduled waitlist completion when its old slot is full', async () => {
                    useServicesStore.setState({
                        showerRecords: [createMockShowerRecord({
                            id: 's1',
                            time: '09:00',
                            status: 'cancelled',
                        })],
                    });
                    mockSupabase.eq
                        .mockResolvedValueOnce({
                            error: { message: 'Shower slot 09:00 on 2026-07-18 is full (2/2 taken)' },
                        })
                        .mockResolvedValueOnce({ error: null });

                    const success = await useServicesStore.getState().updateShowerStatus('s1', 'done');

                    expect(success).toBe(true);
                    expect(mockSupabase.update).toHaveBeenNthCalledWith(1, { status: 'done' });
                    expect(mockSupabase.update).toHaveBeenNthCalledWith(2, {
                        scheduled_time: null,
                        status: 'done',
                    });
                    expect(useServicesStore.getState().showerRecords[0]).toEqual(expect.objectContaining({
                        status: 'done',
                        time: null,
                    }));
                });

                it('keeps the original time when a cancelled shower can be completed in its slot', async () => {
                    useServicesStore.setState({
                        showerRecords: [createMockShowerRecord({
                            id: 's1',
                            time: '09:00',
                            status: 'cancelled',
                        })],
                    });

                    const success = await useServicesStore.getState().updateShowerStatus('s1', 'done');

                    expect(success).toBe(true);
                    expect(mockSupabase.update).toHaveBeenCalledWith({ status: 'done' });
                    expect(useServicesStore.getState().showerRecords[0].time).toBe('09:00');
                });

                it('reverts shower status update on failure', async () => {
                    useServicesStore.setState({ showerRecords: [createMockShowerRecord({ id: 's1', status: 'waiting' })] });
                    // update().eq() chain without .single()
                    mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Update failed' } });

                    const success = await useServicesStore.getState().updateShowerStatus('s1', 'showering');
                    expect(success).toBe(false);
                    expect(useServicesStore.getState().showerRecords[0].status).toBe('waiting');
                });

                it('normalizes raw booked to awaiting for display while writing booked to the database', async () => {
                    useServicesStore.setState({ showerRecords: [createMockShowerRecord({ id: 's1', status: 'cancelled' })] });
                    mockSupabase.update.mockReturnThis();
                    mockSupabase.eq.mockReturnThis();
                    mockSupabase.single.mockResolvedValueOnce({ data: null, error: null });

                    const success = await useServicesStore.getState().updateShowerStatus('s1', 'booked');
                    expect(success).toBe(true);
                    // Database keeps the canonical enum value ...
                    expect(mockSupabase.update).toHaveBeenCalledWith({ status: 'booked' });
                    // ... but the UI never flashes the raw value before realtime maps it back.
                    expect(useServicesStore.getState().showerRecords[0].status).toBe('awaiting');
                });
            });

            describe('laundry actions', () => {
                it('adds a laundry record successfully', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'l1' }, error: null });
                    await useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:00', 'B1');
                    expect(useServicesStore.getState().laundryRecords).toHaveLength(1);
                });

                it('adds a laundry record for a selected past date', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'l2' }, error: null });
                    await useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:30 - 10:00', 'B2', '2025-01-04');

                    expect(mockSupabase.insert).toHaveBeenCalledWith(expect.objectContaining({
                        guest_id: 'g1',
                        laundry_type: 'onsite',
                        scheduled_for: '2025-01-04',
                        slot_label: '08:30 - 10:00',
                        bag_number: 'B2',
                    }));
                });

                it('adds a completed laundry record for a selected past date', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'l3' }, error: null });
                    await useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:30 - 10:00', 'B3', '2025-01-04', 'done');

                    expect(mockSupabase.insert).toHaveBeenCalledWith(expect.objectContaining({
                        guest_id: 'g1',
                        laundry_type: 'onsite',
                        scheduled_for: '2025-01-04',
                        slot_label: '08:30 - 10:00',
                        bag_number: 'B3',
                        status: 'done',
                    }));
                });

                it('adds a laundry waitlist successfully', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'waitlist-1', status: 'waitlisted' }, error: null });
                    await useServicesStore.getState().addLaundryWaitlist('g1');
                    const records = useServicesStore.getState().laundryRecords;
                    expect(records.length).toBeGreaterThanOrEqual(1);
                });
                it('updates laundry status successfully', async () => {
                    useServicesStore.setState({ laundryRecords: [createMockLaundryRecord({ id: 'l1', status: 'waiting' })] });
                    mockSupabase.eq.mockResolvedValueOnce({ error: null });
                    await useServicesStore.getState().updateLaundryStatus('l1', 'washing');
                    expect(useServicesStore.getState().laundryRecords[0].status).toBe('washing');
                });

                it('updates laundry bag number successfully', async () => {
                    useServicesStore.setState({ laundryRecords: [createMockLaundryRecord({ id: 'l1', bagNumber: '1' })] });
                    mockSupabase.eq.mockResolvedValueOnce({ error: null });
                    await useServicesStore.getState().updateLaundryBagNumber('l1', '2');
                    expect(useServicesStore.getState().laundryRecords[0].bagNumber).toBe('2');
                });

                it('rejects onsite booking when laundry slot is already taken', async () => {
                    // Mock capacity check to return count of 1 (full for laundry, max is 1)
                    mockSupabase.in.mockResolvedValueOnce({ count: 1, error: null });

                    await expect(
                        useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:00', 'B1')
                    ).rejects.toThrow('This laundry slot is already booked');

                    // Insert should never be called
                    expect(mockSupabase.insert).not.toHaveBeenCalled();
                });

                it('allows onsite booking when slot is free', async () => {
                    // Mock capacity check passes (count 0 < 1)
                    mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });
                    const mockData = { id: 'l300', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockSupabase.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:00', 'B1');
                    expect(result.id).toBe('l300');
                });

                it('skips capacity check for offsite laundry', async () => {
                    const mockData = { id: 'l301', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockSupabase.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addLaundryRecord('g1', 'offsite');
                    expect(result.id).toBe('l301');
                });

                it('skips capacity check when no slot label provided', async () => {
                    const mockData = { id: 'l302', guest_id: 'g1', scheduled_for: '2025-01-06' };
                    mockSupabase.single.mockResolvedValueOnce({ data: mockData, error: null });

                    const result = await useServicesStore.getState().addLaundryRecord('g1', 'onsite');
                    expect(result.id).toBe('l302');
                });

                it('throws when laundry capacity check query fails', async () => {
                    mockSupabase.in.mockResolvedValueOnce({ count: null, error: { message: 'DB error' } });

                    await expect(
                        useServicesStore.getState().addLaundryRecord('g1', 'onsite', '09:00', 'B2')
                    ).rejects.toThrow('Unable to verify slot availability');
                });

                // ── Weekly per-guest laundry limit (onsite + offsite combined) ──
                it('rejects booking when guest has reached the weekly laundry limit', async () => {
                    // Weekly count query returns 2 (= MAX_LAUNDRY_LOADS_PER_WEEK)
                    mockSupabase.in.mockResolvedValueOnce({ count: 2, error: null });

                    await expect(
                        useServicesStore.getState().addLaundryRecord('g1', 'offsite')
                    ).rejects.toThrow('Weekly laundry limit reached');

                    // Insert must never run when the cap is hit
                    expect(mockSupabase.insert).not.toHaveBeenCalled();
                });

                it('allows booking when guest is one load under the weekly limit', async () => {
                    // Guest already has 1 load this week — 1 remaining
                    mockSupabase.in.mockResolvedValueOnce({ count: 1, error: null });
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'l500' }, error: null });

                    const result = await useServicesStore.getState().addLaundryRecord('g1', 'offsite');
                    expect(result.id).toBe('l500');
                    expect(mockSupabase.insert).toHaveBeenCalled();
                });

                it('checks weekly usage with only valid laundry enum statuses', async () => {
                    mockSupabase.in.mockResolvedValueOnce({ count: 1, error: null });
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'l502' }, error: null });

                    const result = await useServicesStore.getState().addLaundryRecord('g1', 'offsite');

                    expect(result.id).toBe('l502');
                    expect(mockSupabase.in).toHaveBeenCalledWith('status', [
                        'waiting',
                        'washer',
                        'dryer',
                        'done',
                        'picked_up',
                        'pending',
                        'transported',
                        'returned',
                        'offsite_picked_up',
                    ]);
                    expect(mockSupabase.not).not.toHaveBeenCalled();
                });

                it('rejects onsite booking when weekly limit is reached even if slot is free', async () => {
                    // Slot capacity check passes...
                    mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });
                    // ...but weekly count says the guest is at the cap
                    mockSupabase.in.mockResolvedValueOnce({ count: 2, error: null });

                    await expect(
                        useServicesStore.getState().addLaundryRecord('g1', 'onsite', '08:00', 'B1')
                    ).rejects.toThrow('Weekly laundry limit reached');

                    expect(mockSupabase.insert).not.toHaveBeenCalled();
                });

                it('throws when the weekly laundry count query fails', async () => {
                    mockSupabase.in.mockResolvedValueOnce({ count: null, error: { message: 'DB error' } });

                    await expect(
                        useServicesStore.getState().addLaundryRecord('g1', 'offsite')
                    ).rejects.toThrow('Unable to verify weekly laundry limit');
                });

                it('skips the weekly limit check when adding to the waitlist', async () => {
                    // addLaundryWaitlist inserts directly with status 'waitlisted' and
                    // should never invoke the weekly count query.
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'wl-1', status: 'waitlisted' }, error: null });
                    await useServicesStore.getState().addLaundryWaitlist('g1');
                    expect(mockSupabase.in).not.toHaveBeenCalled();
                });

                it('skips the weekly limit check inside addLaundryRecord when initialStatus is waitlisted', async () => {
                    mockSupabase.single.mockResolvedValueOnce({ data: { id: 'wl-2' }, error: null });
                    await useServicesStore.getState().addLaundryRecord('g1', 'onsite', null, '', undefined, 'waitlisted');
                    // The cancelled-row reuse lookup may still run, but the
                    // weekly count statuses must never be queried.
                    const weeklyStatusQueries = mockSupabase.in.mock.calls.filter(([, statuses]: any[]) =>
                        Array.isArray(statuses) && statuses.includes('pending'));
                    expect(weeklyStatusQueries).toHaveLength(0);
                });
            });

            describe('getLaundryWeeklyUsage', () => {
                it('returns zero usage for a guest with no records', () => {
                    useServicesStore.setState({ laundryRecords: [] });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage).toEqual({
                        count: 0,
                        max: 2,
                        remaining: 2,
                        limitReached: false,
                        weekStart: '2025-01-06',
                        nextWeekStart: '2025-01-13',
                    });
                });

                it('counts both onsite and offsite records within the current week', () => {
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'waiting', dateKey: '2025-01-06', laundryType: 'onsite' },
                            { id: 'l2', guestId: 'g1', status: 'pending', dateKey: '2025-01-08', laundryType: 'offsite' },
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage.count).toBe(2);
                    expect(usage.remaining).toBe(0);
                    expect(usage.limitReached).toBe(true);
                });

                it('ignores void statuses (cancelled, no_show, waitlisted)', () => {
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'waiting', dateKey: '2025-01-06' },
                            { id: 'l2', guestId: 'g1', status: 'cancelled', dateKey: '2025-01-07' },
                            { id: 'l3', guestId: 'g1', status: 'no_show', dateKey: '2025-01-08' },
                            { id: 'l4', guestId: 'g1', status: 'waitlisted', dateKey: '2025-01-09' },
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage.count).toBe(1);
                    expect(usage.remaining).toBe(1);
                    expect(usage.limitReached).toBe(false);
                });

                it('ignores records belonging to other guests', () => {
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'waiting', dateKey: '2025-01-06' },
                            { id: 'l2', guestId: 'g2', status: 'waiting', dateKey: '2025-01-06' },
                            { id: 'l3', guestId: 'g3', status: 'done', dateKey: '2025-01-08' },
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage.count).toBe(1);
                });

                it('ignores records outside the current week (before Monday and on/after next Monday)', () => {
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'waiting', dateKey: '2025-01-05' }, // before weekStart
                            { id: 'l2', guestId: 'g1', status: 'waiting', dateKey: '2025-01-13' }, // == nextWeekStart (excluded)
                            { id: 'l3', guestId: 'g1', status: 'waiting', dateKey: '2025-01-06' }, // in-week
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage.count).toBe(1);
                });

                it('falls back to scheduledFor (plain date) when dateKey is missing', () => {
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'done', scheduledFor: '2025-01-10' },
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1');
                    expect(usage.count).toBe(1);
                });

                it('respects an explicit dateLike argument to query a different week', () => {
                    // The date mock pins weekStart to 2025-01-06 regardless of input,
                    // but passing a dateLike exercises the code path so we can assert
                    // the returned weekStart matches the mocked helper output.
                    useServicesStore.setState({
                        laundryRecords: [
                            { id: 'l1', guestId: 'g1', status: 'waiting', dateKey: '2025-01-06' },
                        ],
                    });
                    const usage = useServicesStore.getState().getLaundryWeeklyUsage('g1', '2025-01-08');
                    expect(usage.count).toBe(1);
                    expect(usage.weekStart).toBe('2025-01-06');
                    expect(usage.nextWeekStart).toBe('2025-01-13');
                });
            });
        });

        describe('bicycle actions', () => {
            it('adds a bicycle record successfully', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: { id: 'b1' }, error: null });
                await useServicesStore.getState().addBicycleRecord('g1', { repairType: 'Flat tire' });
                expect(useServicesStore.getState().bicycleRecords).toHaveLength(1);
            });

            it('updates a bicycle record successfully', async () => {
                useServicesStore.setState({ bicycleRecords: [createMockBicycleRecord({ id: 'b1', status: 'pending' })] });
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: null });
                await useServicesStore.getState().updateBicycleRecord('b1', { status: 'done' });
                expect(useServicesStore.getState().bicycleRecords[0].status).toBe('done');
                expect(useServicesStore.getState().bicycleRecords[0].doneAt).toBeDefined();
            });

            it('deletes a bicycle record successfully', async () => {
                useServicesStore.setState({ bicycleRecords: [createMockBicycleRecord({ id: 'b1' })] });
                await useServicesStore.getState().deleteBicycleRecord('b1');
                expect(useServicesStore.getState().bicycleRecords).toHaveLength(0);
            });
        });

        describe('haircut & holiday actions', () => {
            it('adds a haircut record successfully', async () => {
                mockRpcResult.single.mockResolvedValueOnce({ data: { id: 'h1' }, error: null });
                await useServicesStore.getState().addHaircutRecord('g1');
                expect(useServicesStore.getState().haircutRecords).toHaveLength(1);
            });

            it('adds a scheduled haircut with slot and stylist', async () => {
                mockRpcResult.single.mockResolvedValueOnce({
                    data: { id: 'h2', service_date: '2025-01-06', slot_time: '09:30', stylist_name: 'Stylist 2', status: 'assigned' },
                    error: null,
                });

                await useServicesStore.getState().addHaircutRecord('g1', {
                    serviceDate: '2025-01-06',
                    slotTime: '09:30',
                    stylistName: 'Stylist 2',
                });

                expect(mockSupabase.rpc).toHaveBeenCalledWith('book_haircut_slot', {
                    p_guest_id: 'g1',
                    p_service_date: '2025-01-06',
                    p_slot_time: '09:30',
                    p_stylist_name: 'Stylist 2',
                    p_status: 'assigned',
                    p_notes: null,
                });
            });

            it('allows re-booking a guest whose previous haircut was cancelled', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        {
                            id: 'cancelled-haircut',
                            guestId: 'g1',
                            date: '2025-01-06T09:00:00Z',
                            dateKey: '2025-01-06',
                            serviceDate: '2025-01-06',
                            slotTime: '08:00',
                            stylistName: 'Stylist 1',
                            status: 'cancelled',
                            type: 'haircut',
                        } as any,
                    ],
                });

                mockRpcResult.single.mockResolvedValueOnce({
                    data: { id: 'h-rebooked', service_date: '2025-01-06', slot_time: '08:00', stylist_name: 'Stylist 1', status: 'assigned' },
                    error: null,
                });

                await useServicesStore.getState().addHaircutRecord('g1', {
                    serviceDate: '2025-01-06',
                    slotTime: '08:00',
                    stylistName: 'Stylist 1',
                });
                expect(useServicesStore.getState().haircutRecords).toHaveLength(2);
            });

            it('updates haircut status optimistically and rolls back on error', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        { id: 'h1', guestId: 'g1', date: '2025-01-06', status: 'assigned', type: 'haircut' } as any,
                    ],
                });
                mockSupabase.eq.mockResolvedValueOnce({ error: null });
                expect(await useServicesStore.getState().updateHaircutStatus('h1', 'waiting')).toBe(true);
                expect(useServicesStore.getState().haircutRecords[0].status).toBe('waiting');

                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'DB error' } });
                expect(await useServicesStore.getState().updateHaircutStatus('h1', 'done')).toBe(false);
                expect(useServicesStore.getState().haircutRecords[0].status).toBe('waiting');
            });

            it('moves and swaps haircut slots via move_haircut_slot RPC', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        { id: 'h1', guestId: 'g1', date: '2025-01-06', serviceDate: '2025-01-06', slotTime: '08:00', stylistName: 'Stylist 1', status: 'assigned', type: 'haircut' } as any,
                        { id: 'h2', guestId: 'g2', date: '2025-01-06', serviceDate: '2025-01-06', slotTime: '08:15', stylistName: 'Stylist 2', status: 'waiting', type: 'haircut' } as any,
                    ],
                });

                mockSupabase.rpc.mockResolvedValueOnce({
                    data: [
                        { id: 'h1', guest_id: 'g1', service_date: '2025-01-06', slot_time: '08:15', stylist_name: 'Stylist 2', status: 'assigned' },
                        { id: 'h2', guest_id: 'g2', service_date: '2025-01-06', slot_time: '08:00', stylist_name: 'Stylist 1', status: 'waiting' },
                    ],
                    error: null,
                });

                const result = await useServicesStore.getState().moveHaircutSlot('h1', {
                    slotTime: '08:15',
                    stylistName: 'Stylist 2',
                    allowSwap: true,
                });

                expect(mockSupabase.rpc).toHaveBeenCalledWith('move_haircut_slot', {
                    p_record_id: 'h1',
                    p_slot_time: '08:15',
                    p_stylist_name: 'Stylist 2',
                    p_allow_swap: true,
                    p_next_status: null,
                });
                expect(result).toHaveLength(2);
                const h1 = useServicesStore.getState().haircutRecords.find((r) => r.id === 'h1');
                const h2 = useServicesStore.getState().haircutRecords.find((r) => r.id === 'h2');
                expect(h1?.slot_time || h1?.slotTime).toBeDefined();
                expect(h2).toBeDefined();
            });

            it('cancels multiple haircuts for end of service day', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        { id: 'h1', guestId: 'g1', date: '2025-01-06', status: 'assigned', type: 'haircut' } as any,
                        { id: 'h2', guestId: 'g2', date: '2025-01-06', status: 'waiting', type: 'haircut' } as any,
                    ],
                });
                mockSupabase.in.mockResolvedValueOnce({ error: null });

                expect(await useServicesStore.getState().cancelMultipleHaircuts(['h1', 'h2'])).toBe(true);
                expect(useServicesStore.getState().haircutRecords.every((r) => r.status === 'cancelled')).toBe(true);
            });

            it('rejects duplicate stylist slot assignment on same date', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        {
                            id: 'existing-haircut',
                            guestId: 'g-existing',
                            date: '2025-01-06T09:30:00Z',
                            dateKey: '2025-01-06',
                            serviceDate: '2025-01-06',
                            slotTime: '09:30',
                            stylistName: 'Stylist 2',
                            type: 'haircut',
                        } as any,
                    ],
                });

                await expect(
                    useServicesStore.getState().addHaircutRecord('g1', {
                        serviceDate: '2025-01-06',
                        slotTime: '09:30',
                        stylistName: 'Stylist 2',
                    })
                ).rejects.toThrow('That stylist slot is already assigned. Please choose another slot.');
            });

            it('rejects duplicate haircut for same guest on same day', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        {
                            id: 'existing-haircut',
                            guestId: 'g1',
                            date: '2025-01-06T10:00:00Z',
                            dateKey: '2025-01-06',
                            serviceDate: '2025-01-06',
                            slotTime: '09:00',
                            stylistName: 'Stylist 1',
                            type: 'haircut',
                        } as any,
                    ],
                });

                await expect(
                    useServicesStore.getState().addHaircutRecord('g1', {
                        serviceDate: '2025-01-06',
                        slotTime: '10:00',
                        stylistName: 'Stylist 3',
                    })
                ).rejects.toThrow('This guest already has a haircut for this date.');
            });

            it('allows same guest to get a haircut on a different day', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        {
                            id: 'existing-haircut',
                            guestId: 'g1',
                            date: '2025-01-05T10:00:00Z',
                            dateKey: '2025-01-05',
                            serviceDate: '2025-01-05',
                            slotTime: '09:00',
                            stylistName: 'Stylist 1',
                            type: 'haircut',
                        } as any,
                    ],
                });

                mockSupabase.single.mockResolvedValueOnce({ data: { id: 'h3', service_date: '2025-01-06' }, error: null });
                await useServicesStore.getState().addHaircutRecord('g1', {
                    serviceDate: '2025-01-06',
                    slotTime: '09:00',
                    stylistName: 'Stylist 1',
                });
                expect(useServicesStore.getState().haircutRecords).toHaveLength(2);
            });

            it('adds a holiday record successfully', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: { id: 'hol1' }, error: null });
                await useServicesStore.getState().addHolidayRecord('g1');
                expect(useServicesStore.getState().holidayRecords).toHaveLength(1);
            });
        });

        describe('general actions', () => {
            it('loads data from Supabase successfully', async () => {
                const { fetchAllPaginated } = await import('@/lib/utils/supabasePagination');
                vi.mocked(fetchAllPaginated).mockResolvedValue([{ id: '1' }]);

                await useServicesStore.getState().loadFromSupabase();

                expect(useServicesStore.getState().showerRecords).toHaveLength(1);
                expect(useServicesStore.getState().laundryRecords).toHaveLength(1);
                expect(useServicesStore.getState().bicycleRecords).toHaveLength(1);

                const haircutCall = vi.mocked(fetchAllPaginated).mock.calls.find(
                    ([, options]) => options?.table === 'haircut_visits',
                );
                expect(haircutCall).toBeDefined();
                expect(haircutCall?.[1].sinceColumn).toBeUndefined();
                expect(haircutCall?.[1].sinceValue).toBeUndefined();
            });

            it('clears all service records', () => {
                useServicesStore.setState({
                    showerRecords: [createMockShowerRecord()],
                    laundryRecords: [createMockLaundryRecord()],
                });
                useServicesStore.getState().clearServiceRecords();
                expect(useServicesStore.getState().showerRecords).toHaveLength(0);
                expect(useServicesStore.getState().laundryRecords).toHaveLength(0);
            });

            it('provides today specific records via selectors', () => {
                useServicesStore.setState({
                    showerRecords: [
                        createMockShowerRecord({ id: 's1', date: '2025-01-06' }),
                        createMockShowerRecord({ id: 's2', date: '2025-01-05' }),
                    ],
                    laundryRecords: [
                        createMockLaundryRecord({ id: 'l1', date: '2025-01-06', laundryType: 'onsite' }),
                        createMockLaundryRecord({ id: 'l2', date: '2025-01-06', laundryType: 'offsite' }),
                    ],
                    bicycleRecords: [
                        createMockBicycleRecord({ id: 'b1', status: 'pending' }),
                        createMockBicycleRecord({ id: 'b2', status: 'done' }),
                    ]
                });

                const store = useServicesStore.getState();
                expect(store.getTodayShowers()).toHaveLength(1);
                expect(store.getTodayLaundry()).toHaveLength(2);
                expect(store.getTodayOnsiteLaundry()).toHaveLength(1);
                expect(store.getTodayOffsiteLaundry()).toHaveLength(1);
                expect(store.getActiveBicycles()).toHaveLength(1);
                expect(store.getTodayBicycles()).toHaveLength(2);
            });
        });
    });

    describe('error handling and edge cases', () => {
        beforeEach(() => {
            vi.spyOn(console, 'error').mockImplementation(() => { });
        });

        describe('shower errors', () => {
            it('throws error when Supabase insert fails for addShowerWaitlist', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addShowerWaitlist('g1')).rejects.toThrow('Unable to add to waitlist');
            });

            it('restores the shower record when deletion fails', async () => {
                useServicesStore.setState({ showerRecords: [createMockShowerRecord({ id: 's1' })] });
                mockSupabase.delete.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

                await expect(useServicesStore.getState().deleteShowerRecord('s1'))
                    .rejects.toThrow('Unable to delete shower record');

                expect(useServicesStore.getState().showerRecords).toEqual([
                    expect.objectContaining({ id: 's1' }),
                ]);
            });
        });

        describe('laundry errors', () => {
            it('throws error when guest ID is missing for addLaundryRecord', async () => {
                await expect(useServicesStore.getState().addLaundryRecord('', 'onsite')).rejects.toThrow('Guest ID is required');
            });

            it('throws error when wash type is missing for addLaundryRecord', async () => {
                await expect(useServicesStore.getState().addLaundryRecord('g1', '')).rejects.toThrow('Wash type is required');
            });

            it('throws error when Supabase insert fails for addLaundryRecord', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addLaundryRecord('g1', 'onsite')).rejects.toThrow('Unable to save laundry record');
            });

            it('throws error when Supabase insert fails for addLaundryWaitlist', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addLaundryWaitlist('g1')).rejects.toThrow('Unable to add to waitlist');
            });

            it('restores the laundry record when deletion fails', async () => {
                useServicesStore.setState({ laundryRecords: [createMockLaundryRecord({ id: 'l1' })] });
                mockSupabase.delete.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

                await expect(useServicesStore.getState().deleteLaundryRecord('l1'))
                    .rejects.toThrow('Unable to delete laundry record');
                expect(useServicesStore.getState().laundryRecords).toEqual([
                    expect.objectContaining({ id: 'l1' }),
                ]);
            });

            it('reverts updateLaundryStatus on failure', async () => {
                useServicesStore.setState({ laundryRecords: [createMockLaundryRecord({ id: 'l1', status: 'waiting' })] });
                mockSupabase.update.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Update failed' } });

                const success = await useServicesStore.getState().updateLaundryStatus('l1', 'washing');

                expect(success).toBe(false);
                expect(useServicesStore.getState().laundryRecords[0].status).toBe('waiting');
            });

            it('returns false when updating status of non-existent laundry record', async () => {
                const success = await useServicesStore.getState().updateLaundryStatus('non-existent', 'washing');
                expect(success).toBe(false);
            });

            it('reverts updateLaundryBagNumber on failure', async () => {
                useServicesStore.setState({ laundryRecords: [createMockLaundryRecord({ id: 'l1', bagNumber: '1' })] });
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Update failed' } });

                const success = await useServicesStore.getState().updateLaundryBagNumber('l1', '2');

                expect(success).toBe(false);
                expect(useServicesStore.getState().laundryRecords[0].bagNumber).toBe('1');
            });

            it('returns false when updating bag number of non-existent laundry record', async () => {
                const success = await useServicesStore.getState().updateLaundryBagNumber('non-existent', '2');
                expect(success).toBe(false);
            });

            it('cancels multiple laundry records and uses correct table name', async () => {
                useServicesStore.setState({
                    laundryRecords: [
                        createMockLaundryRecord({ id: 'l1', status: 'waiting' }),
                        createMockLaundryRecord({ id: 'l2', status: 'washing' }),
                        createMockLaundryRecord({ id: 'l3', status: 'waiting' }),
                    ],
                });

                mockSupabase.in.mockResolvedValueOnce({ error: null });

                const success = await useServicesStore.getState().cancelMultipleLaundry(['l1', 'l2']);

                expect(success).toBe(true);
                expect(mockSupabase.from).toHaveBeenCalledWith('laundry_bookings');
                expect(mockSupabase.update).toHaveBeenCalledWith({ status: 'cancelled' });
                expect(mockSupabase.in).toHaveBeenCalledWith('id', ['l1', 'l2']);

                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.find((r) => r.id === 'l1')?.status).toBe('cancelled');
                expect(laundryRecords.find((r) => r.id === 'l2')?.status).toBe('cancelled');
                expect(laundryRecords.find((r) => r.id === 'l3')?.status).toBe('waiting');
            });

            it('returns true and does nothing when given empty array', async () => {
                const success = await useServicesStore.getState().cancelMultipleLaundry([]);

                expect(success).toBe(true);
                expect(mockSupabase.from).not.toHaveBeenCalled();
            });

            it('reverts cancelMultipleLaundry on failure', async () => {
                useServicesStore.setState({
                    laundryRecords: [
                        createMockLaundryRecord({ id: 'l1', status: 'waiting' }),
                        createMockLaundryRecord({ id: 'l2', status: 'washing' }),
                    ],
                });

                mockSupabase.in.mockResolvedValueOnce({ error: { message: 'Update failed' } });

                const success = await useServicesStore.getState().cancelMultipleLaundry(['l1', 'l2']);

                expect(success).toBe(false);
                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.find((r) => r.id === 'l1')?.status).toBe('waiting');
                expect(laundryRecords.find((r) => r.id === 'l2')?.status).toBe('washing');
            });

            it('handles partial record matches in cancelMultipleLaundry', async () => {
                useServicesStore.setState({
                    laundryRecords: [
                        createMockLaundryRecord({ id: 'l1', status: 'waiting' }),
                    ],
                });

                mockSupabase.in.mockResolvedValueOnce({ error: null });

                // Passing non-existent id l2, but l1 exists
                const success = await useServicesStore.getState().cancelMultipleLaundry(['l1', 'l2']);

                expect(success).toBe(true);
                const { laundryRecords } = useServicesStore.getState();
                expect(laundryRecords.find((r) => r.id === 'l1')?.status).toBe('cancelled');
            });
        });

        describe('bicycle errors', () => {
            it('throws error when guest ID is missing for addBicycleRecord', async () => {
                await expect(useServicesStore.getState().addBicycleRecord('')).rejects.toThrow('Guest ID is required');
            });

            it('throws error when Supabase insert fails for addBicycleRecord', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addBicycleRecord('g1')).rejects.toThrow('Unable to save bicycle record');
            });

            it('throws error when updating non-existent bicycle record', async () => {
                await expect(useServicesStore.getState().updateBicycleRecord('non-existent', {})).rejects.toThrow('Bicycle record not found');
            });

            it('reverts updateBicycleRecord on failure', async () => {
                useServicesStore.setState({ bicycleRecords: [createMockBicycleRecord({ id: 'b1', status: 'pending' })] });
                mockSupabase.update.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Update failed' } });

                await expect(useServicesStore.getState().updateBicycleRecord('b1', { status: 'done' }))
                    .rejects.toThrow('Unable to update bicycle repair');

                const record = useServicesStore.getState().bicycleRecords[0];
                expect(record.status).toBe('pending');
                expect(record.doneAt).toBeUndefined();
            });

            it('handles deleteBicycleRecord failure gracefully', async () => {
                useServicesStore.setState({ bicycleRecords: [createMockBicycleRecord({ id: 'b1' })] });
                mockSupabase.delete.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

                // Should not throw
                await useServicesStore.getState().deleteBicycleRecord('b1');
                expect(useServicesStore.getState().bicycleRecords).toHaveLength(0);
            });
        });

        describe('haircut errors', () => {
            it('throws error when guest ID is missing for addHaircutRecord', async () => {
                await expect(useServicesStore.getState().addHaircutRecord('')).rejects.toThrow('Guest ID is required');
            });

            it('throws error when Supabase insert fails for addHaircutRecord', async () => {
                mockRpcResult.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addHaircutRecord('g1')).rejects.toThrow('Unable to save haircut record');
            });

            it('rolls back deleteHaircutRecord on failure', async () => {
                useServicesStore.setState({
                    haircutRecords: [
                        { id: 'h1', guestId: 'g1', date: '2025-01-06', status: 'assigned', type: 'haircut' } as any
                    ]
                });
                mockSupabase.delete.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

                await expect(useServicesStore.getState().deleteHaircutRecord('h1')).rejects.toThrow('Unable to delete haircut record');
                expect(useServicesStore.getState().haircutRecords).toHaveLength(1);
            });
        });

        describe('holiday errors', () => {
            it('throws error when guest ID is missing for addHolidayRecord', async () => {
                await expect(useServicesStore.getState().addHolidayRecord('')).rejects.toThrow('Guest ID is required');
            });

            it('throws error when Supabase insert fails for addHolidayRecord', async () => {
                mockSupabase.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert failed' } });
                await expect(useServicesStore.getState().addHolidayRecord('g1')).rejects.toThrow('Unable to save holiday record');
            });

            it('handles deleteHolidayRecord failure gracefully', async () => {
                useServicesStore.setState({
                    holidayRecords: [
                        { id: 'hol1', guestId: 'g1', date: '2025-01-06', type: 'holiday' }
                    ]
                });
                mockSupabase.delete.mockReturnThis();
                mockSupabase.eq.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

                await useServicesStore.getState().deleteHolidayRecord('hol1');
                expect(useServicesStore.getState().holidayRecords).toHaveLength(0);
            });
        });

        describe('load errors', () => {
            it('handles loadFromSupabase failure gracefully', async () => {
                const { fetchAllPaginated } = await import('@/lib/utils/supabasePagination');
                vi.mocked(fetchAllPaginated).mockRejectedValue(new Error('Load failed'));

                // Should not throw, just log
                await useServicesStore.getState().loadFromSupabase();
                expect(useServicesStore.getState().showerRecords).toEqual([]);
            });
        });
    });
});
