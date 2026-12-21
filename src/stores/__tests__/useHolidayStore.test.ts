import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    useHolidayStore,
    selectHolidayMetrics,
    selectSlotCounts,
    selectFilteredHolidayRegistrations,
} from '../useHolidayStore';
import { HolidayRegistration } from '@/types/holiday';

const mockRegistrations: HolidayRegistration[] = [
    {
        id: 'reg-1',
        ticketNumber: 1,
        eventYear: 2026,
        parentName: 'Example Alpha',
        phone: '650-555-0101',
        city: 'Mountain View',
        housingStatus: 'house_apartment',
        incomeRange: '0_40k',
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'es',
        status: 'checked_in',
        groceryCards: 1,
        teenCards: 1,
        notes: 'Grandmother pickup',
        children: [
            { id: 'c1', name: 'Infant Alpha', age: 1, ageGroup: 'infant' },
            { id: 'c2', name: 'Teen Alpha', age: 14, ageGroup: 'teen_14' },
        ],
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
    },
    {
        id: 'reg-2',
        ticketNumber: 2,
        eventYear: 2026,
        parentName: 'Example Beta',
        phone: '408-555-0102',
        city: 'Sunnyvale',
        housingStatus: 'vehicle_rv_camper',
        incomeRange: '41_65k',
        timeSlot: '09:00 AM - 09:20 AM',
        language: 'zh',
        status: 'registered',
        groceryCards: 1,
        teenCards: 0,
        children: [
            { id: 'c3', name: 'Child Beta', age: 6, ageGroup: 'child' },
        ],
        createdAt: '2026-11-01T10:05:00Z',
        updatedAt: '2026-11-01T10:05:00Z',
    },
    {
        id: 'reg-3',
        ticketNumber: 3,
        eventYear: 2026,
        parentName: 'Example Gamma',
        phone: '650-555-0103',
        city: 'Palo Alto',
        housingStatus: 'temp_shelter_motel',
        incomeRange: '0_40k',
        timeSlot: '10:00 AM - 10:20 AM',
        language: 'en',
        status: 'registered',
        groceryCards: 1,
        teenCards: 2,
        children: [
            { id: 'c4', name: 'Teen Gamma', age: 15, ageGroup: 'teen_15' },
            { id: 'c5', name: 'Teen Delta', age: 18, ageGroup: 'teen_16_18' },
        ],
        createdAt: '2026-11-01T10:10:00Z',
        updatedAt: '2026-11-01T10:10:00Z',
    },
    {
        id: 'reg-4',
        ticketNumber: 4,
        eventYear: 2026,
        parentName: 'Cancelled Family',
        phone: '650-555-0104',
        city: 'Mountain View',
        housingStatus: 'outside',
        incomeRange: '0_40k',
        timeSlot: '10:00 AM - 10:20 AM',
        language: 'en',
        status: 'cancelled',
        groceryCards: 1,
        teenCards: 0,
        children: [{ id: 'c6', name: 'Kid', age: 4, ageGroup: 'toddler' }],
        createdAt: '2026-11-01T10:15:00Z',
        updatedAt: '2026-11-01T10:15:00Z',
    },
];

describe('useHolidayStore & Selectors', () => {
    describe('selectHolidayMetrics', () => {
        it('calculates metrics across non-cancelled registrations correctly', () => {
            const metrics = selectHolidayMetrics(mockRegistrations);

            expect(metrics.totalRegistrations).toBe(3);
            expect(metrics.checkedInCount).toBe(1);
            expect(metrics.pendingCount).toBe(2);

            expect(metrics.infantsCount).toBe(1);
            expect(metrics.toddlersCount).toBe(0);
            expect(metrics.childrenCount).toBe(1);
            expect(metrics.teen13Count).toBe(0);
            expect(metrics.teen14Count).toBe(1);
            expect(metrics.teen15Count).toBe(1);
            expect(metrics.teen16To18Count).toBe(1);
            expect(metrics.totalChildrenCount).toBe(5);
            expect(metrics.teen14PlusCount).toBe(3);

            expect(metrics.groceryCardsCount).toBe(3);
            expect(metrics.teenCardsCount).toBe(5);

            expect(metrics.totalGiftsCount).toBe(17);
            expect(metrics.giftsHandedOutCount).toBe(6);
            expect(metrics.toysHandedOutCount).toBe(5);
            expect(metrics.teen14PlusCheckedInCount).toBe(1);
            expect(metrics.checkedInGroceryCardsCount).toBe(1);
            expect(metrics.checkedInTeenCardsCount).toBe(1);
            expect(metrics.checkedInInfantsCount).toBe(1);
            expect(metrics.checkedInTeen14Count).toBe(1);
            expect(metrics.checkedInChildrenCount).toBe(0);
            expect(metrics.checkedInTeen15Count).toBe(0);
            expect(metrics.checkedInTeen16To18Count).toBe(0);
        });

        it('keeps toy allocations at the Pacific check-in date and uses actual card overrides', () => {
            const family: HolidayRegistration = {
                ...mockRegistrations[0], checkedInAt: '2026-12-20T01:30:00Z', teenCards: 0,
                children: [{ id: 'a', name: 'A', age: 2, ageGroup: 'toddler', birthdate: '2024-12-20' }],
            };
            expect(selectHolidayMetrics([family], '2026-12-25')).toMatchObject({
                giftsHandedOutCount: 3, toysHandedOutCount: 3, checkedInGroceryCardsCount: 1,
                checkedInInfantsCount: 1, checkedInToddlersCount: 0,
            });
            expect(selectHolidayMetrics([{ ...family, teenCards: 2 }]).giftsHandedOutCount).toBe(5);
            expect(selectHolidayMetrics([{ ...family, status: 'registered' }]).giftsHandedOutCount).toBe(0);
        });

        it('recomputes child age breakdown and pending teen cards from birthdate when stored age is 0', () => {
            const currentYear = new Date().getFullYear();
            const metrics = selectHolidayMetrics([
                {
                    id: 'reg-zero-age',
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
                    teenCards: 0,
                    children: [
                        { id: 'c1', name: 'Kid One', age: 0, birthdate: `${currentYear - 15}-01-01`, ageGroup: 'infant' },
                        { id: 'c2', name: 'Kid Two', age: 0, birthdate: `${currentYear - 13}-01-01`, ageGroup: 'infant' },
                        { id: 'c3', name: 'Kid Three', age: 0, birthdate: `${currentYear - 8}-01-01`, ageGroup: 'infant' },
                    ],
                    createdAt: '2026-11-01T10:00:00Z',
                    updatedAt: '2026-11-01T10:00:00Z',
                },
            ]);

            expect(metrics.infantsCount).toBe(0);
            expect(metrics.childrenCount).toBe(1);
            expect(metrics.teen13Count).toBe(1);
            expect(metrics.teen15Count).toBe(1);
            expect(metrics.teen14PlusCount).toBe(1);
            expect(metrics.teenCardsCount).toBe(3);
        });

        it('plans 1 teen card for ages 13-14 and 2 teen cards for ages 15-18 while keeping teen14PlusCount for 14-18', () => {
            const metrics = selectHolidayMetrics([
                {
                    id: 'reg-13-18',
                    ticketNumber: 12,
                    eventYear: 2026,
                    parentName: 'Older Teen Family',
                    phone: '(650) 555-0112',
                    city: 'Mountain View',
                    housingStatus: 'house_apartment',
                    incomeRange: '0_40k',
                    timeSlot: '09:00 AM - 09:20 AM',
                    language: 'en',
                    status: 'registered',
                    groceryCards: 1,
                    teenCards: 1,
                    children: [
                        { id: 'ot-0', name: 'Teen Thirteen', age: 13, ageGroup: 'teen_13' },
                        { id: 'ot-1', name: 'Teen Fourteen', age: 14, ageGroup: 'teen_14' },
                        { id: 'ot-2', name: 'Teen Fifteen', age: 15, ageGroup: 'teen_15' },
                        { id: 'ot-3', name: 'Teen Sixteen', age: 16, ageGroup: 'teen_16_18' },
                    ],
                    createdAt: '2026-11-01T10:00:00Z',
                    updatedAt: '2026-11-01T10:00:00Z',
                },
            ]);
            expect(metrics.teen13Count).toBe(1);
            expect(metrics.teen14PlusCount).toBe(3);
            expect(metrics.teenCardsCount).toBe(6);
            expect(metrics.totalGiftsCount).toBe(14);
        });

        it('excludes waitlisted families from registration and gift totals until check-in', () => {
            const metrics = selectHolidayMetrics([
                ...mockRegistrations,
                {
                    id: 'reg-waitlist',
                    ticketNumber: 241,
                    eventYear: 2026,
                    parentName: 'Waitlist Parent',
                    phone: '650-555-0141',
                    city: 'Mountain View',
                    housingStatus: 'outside',
                    incomeRange: '0_40k',
                    timeSlot: 'Waitlist',
                    language: 'en',
                    status: 'waitlisted',
                    groceryCards: 1,
                    teenCards: 1,
                    children: [{ id: 'cw', name: 'Wait Kid', age: 15, ageGroup: 'teen_15' }],
                    createdAt: '2026-11-01T10:20:00Z',
                    updatedAt: '2026-11-01T10:20:00Z',
                },
            ]);

            expect(metrics.totalRegistrations).toBe(3);
            expect(metrics.totalChildrenCount).toBe(5);
            expect(metrics.groceryCardsCount).toBe(3);
            expect(metrics.teenCardsCount).toBe(5);
        });

        it('counts checked-in waitlist family toys without guaranteed cards until cards are entered', () => {
            const waitlistCheckedIn: HolidayRegistration = {
                id: 'reg-waitlist-checked-in',
                ticketNumber: 241,
                eventYear: 2026,
                parentName: 'Waitlist Parent',
                phone: '650-555-0141',
                city: 'Mountain View',
                housingStatus: 'outside',
                incomeRange: '0_40k',
                timeSlot: 'Waitlist',
                language: 'en',
                status: 'checked_in',
                checkedInAt: '2026-12-20T18:00:00Z',
                groceryCards: 0,
                teenCards: 0,
                children: [{ id: 'cw', name: 'Wait Teen', age: 15, ageGroup: 'teen_15' }],
                createdAt: '2026-11-01T10:20:00Z',
                updatedAt: '2026-11-01T10:20:00Z',
            };
            const withoutCards = selectHolidayMetrics([waitlistCheckedIn]);
            expect(withoutCards.toysHandedOutCount).toBe(2);
            expect(withoutCards.groceryCardsCount).toBe(0);
            expect(withoutCards.checkedInGroceryCardsCount).toBe(0);
            expect(withoutCards.teenCardsCount).toBe(0);
            expect(withoutCards.checkedInTeenCardsCount).toBe(0);

            const withEnteredCard = selectHolidayMetrics([{ ...waitlistCheckedIn, groceryCards: 1 }]);
            expect(withEnteredCard.groceryCardsCount).toBe(1);
            expect(withEnteredCard.checkedInGroceryCardsCount).toBe(1);
            expect(withEnteredCard.teenCardsCount).toBe(0);
        });

        it('counts checked-in cards strictly from recorded giftCards while preserving planned counts', () => {
            const regularCheckedIn: HolidayRegistration = {
                ...mockRegistrations[0],
                groceryCards: 1,
                teenCards: 1,
                giftCards: [],
            };
            const noSerials = selectHolidayMetrics([regularCheckedIn]);
            expect(noSerials.groceryCardsCount).toBe(1);
            expect(noSerials.teenCardsCount).toBe(1);
            expect(noSerials.checkedInGroceryCardsCount).toBe(0);
            expect(noSerials.checkedInTeenCardsCount).toBe(0);
            expect(noSerials.giftsHandedOutCount).toBe(5);

            const oneGrocery = selectHolidayMetrics([{
                ...regularCheckedIn,
                giftCards: [{ kind: 'grocery', brand: 'safeway', amount: 50 }],
            }]);
            expect(oneGrocery.checkedInGroceryCardsCount).toBe(1);
            expect(oneGrocery.checkedInTeenCardsCount).toBe(0);
            expect(oneGrocery.giftsHandedOutCount).toBe(5);

            const bothRecorded = selectHolidayMetrics([{
                ...regularCheckedIn,
                giftCards: [
                    { kind: 'grocery', brand: 'safeway', amount: 50 },
                    { kind: 'teen', brand: 'target', amount: 25 },
                ],
            }]);
            expect(bothRecorded.checkedInGroceryCardsCount).toBe(1);
            expect(bothRecorded.checkedInTeenCardsCount).toBe(1);
            expect(bothRecorded.giftsHandedOutCount).toBe(6);
        });
    });

    describe('selectSlotCounts', () => {
        it('aggregates non-cancelled registrations by time slot', () => {
            const slotCounts = selectSlotCounts(mockRegistrations);
            expect(slotCounts['09:00 AM - 09:20 AM']).toBe(2);
            expect(slotCounts['10:00 AM - 10:20 AM']).toBe(1);
        });

        it('excludes a checked-in waitlist family from arrival-slot counts', () => {
            const slotCounts = selectSlotCounts([
                ...mockRegistrations,
                { ...mockRegistrations[0], id: 'waitlist-id', ticketNumber: 241, timeSlot: 'Waitlist' },
            ]);
            expect(slotCounts).toEqual({
                '09:00 AM - 09:20 AM': 2,
                '10:00 AM - 10:20 AM': 1,
            });
        });
    });

    describe('selectFilteredHolidayRegistrations', () => {
        it('keeps missing serials and missing card types in Checked In, even with extra cards', () => {
            const family = mockRegistrations[0];
            const rows = [
                { ...family, ticketNumber: 1, recordedCardCount: 2 },
                { ...family, ticketNumber: 2, recordedCardCount: 1 },
                { ...family, ticketNumber: 3, groceryCards: 2, teenCards: 0, recordedCardCount: 2 },
                { ...family, ticketNumber: 4, groceryCards: 0, teenCards: 0, recordedCardCount: 0, timeSlot: 'Waitlist' },
                { ...family, ticketNumber: 5, groceryCards: 0, teenCards: 1, recordedCardCount: 1, timeSlot: 'Waitlist' },
            ];
            expect(selectFilteredHolidayRegistrations(rows, '', null, 'checked_in').map(r => r.ticketNumber)).toEqual([2, 3, 4]);
            expect(selectFilteredHolidayRegistrations(rows, '', null, 'completed').map(r => r.ticketNumber)).toEqual([1, 5]);
        });

        it('filters by status correctly', () => {
            const checkedInOnly = selectFilteredHolidayRegistrations(
                mockRegistrations,
                '',
                null,
                'checked_in'
            );
            expect(checkedInOnly).toHaveLength(1);
            expect(checkedInOnly[0].ticketNumber).toBe(1);

            const pendingOnly = selectFilteredHolidayRegistrations(
                mockRegistrations,
                '',
                null,
                'registered'
            );
            expect(pendingOnly).toHaveLength(2);
        });

        it('filters by slot correctly', () => {
            const slotFiltered = selectFilteredHolidayRegistrations(
                mockRegistrations,
                '',
                '09:00 AM - 09:20 AM',
                'all'
            );
            expect(slotFiltered).toHaveLength(2);
        });

        it('searches by ticket number, parent name, phone, or child name', () => {
            expect(selectFilteredHolidayRegistrations(mockRegistrations, '#2', null, 'all')).toHaveLength(1);
            expect(selectFilteredHolidayRegistrations(mockRegistrations, '2', null, 'all')).toHaveLength(1);
            expect(selectFilteredHolidayRegistrations(mockRegistrations, 'beta', null, 'all')).toHaveLength(1);
            expect(selectFilteredHolidayRegistrations(mockRegistrations, '0103', null, 'all')).toHaveLength(1);
            expect(selectFilteredHolidayRegistrations(mockRegistrations, 'teen alpha', null, 'all')).toHaveLength(1);
        });
    });

    describe('Store actions', () => {
        const originalFetch = global.fetch;

        beforeEach(() => {
            useHolidayStore.setState({
                registrations: [...mockRegistrations],
                isLoading: false,
                isLoaded: true,
                selectedSlotFilter: null,
                searchQuery: '',
                statusFilter: 'all',
            });
        });

        afterEach(() => {
            global.fetch = originalFetch;
        });

        it('updates status filter and slot filter', () => {
            const { setStatusFilter, setSelectedSlotFilter, setSearchQuery } = useHolidayStore.getState();

            setStatusFilter('checked_in');
            expect(useHolidayStore.getState().statusFilter).toBe('checked_in');

            setSelectedSlotFilter('09:00 AM - 09:20 AM');
            expect(useHolidayStore.getState().selectedSlotFilter).toBe('09:00 AM - 09:20 AM');

            setSearchQuery('test search');
            expect(useHolidayStore.getState().searchQuery).toBe('test search');
        });

        it('loads registrations from staff registrations endpoint', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({ registrations: mockRegistrations }),
            } as any);

            await useHolidayStore.getState().loadFromSupabase();
            expect(global.fetch).toHaveBeenCalledWith('/api/holiday/staff/registrations');
            expect(useHolidayStore.getState().registrations).toHaveLength(4);
            expect(useHolidayStore.getState().isLoaded).toBe(true);
        });

        it('keeps the previous roster visible and clears the warning after an unchanged retry', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
                .mockResolvedValueOnce({ ok: true, json: async () => ({ registrations: mockRegistrations }) });
            await useHolidayStore.getState().loadFromSupabase();
            expect(useHolidayStore.getState().loadFailed).toBe(true);
            expect(useHolidayStore.getState().registrations).toEqual(mockRegistrations);
            await useHolidayStore.getState().loadFromSupabase();
            expect(useHolidayStore.getState().loadFailed).toBe(false);
        });

        it('checks in a registration via staff check-in endpoint', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({ success: true, registration: {
                    checked_in_by: 'Staff', checked_in_at: '2026-12-20T18:00:00Z',
                    updated_at: '2026-12-20T18:00:01Z', grocery_cards: 1, teen_cards: 0,
                    notes: 'Checked in by staff',
                } }),
            } as any);

            const result = await useHolidayStore.getState().checkInRegistration('reg-2', {
                expectedUpdatedAt: mockRegistrations[1].updatedAt,
                groceryCards: 1,
                teenCards: 0,
                notes: 'Checked in by staff',
            });

            expect(result).toMatchObject({ status: 'checked_in', updatedAt: '2026-12-20T18:00:01Z' });
            expect(global.fetch).toHaveBeenCalledWith('/api/holiday/staff/check-in', expect.objectContaining({
                method: 'POST',
            }));
            const updated = useHolidayStore.getState().registrations.find((r) => r.id === 'reg-2');
            expect(updated).toMatchObject({
                status: 'checked_in', checkedInBy: 'Staff', updatedAt: '2026-12-20T18:00:01Z',
            });
        });

        it('uses the reviewed version for undo even after a roster refresh', async () => {
            const reviewed = mockRegistrations[0];
            const newer = { ...reviewed, updatedAt: '2026-12-20T19:00:00Z', recordedCardCount: 2 };
            useHolidayStore.setState({ registrations: [newer] });
            global.fetch = vi.fn()
                .mockResolvedValueOnce({ ok: false, status: 409 })
                .mockResolvedValueOnce(Response.json({ registrations: [newer] }));

            const undo = useHolidayStore.getState().undoCheckIn(reviewed.id, reviewed.updatedAt);
            expect(useHolidayStore.getState().registrations[0]).toEqual(newer);
            expect(await undo).toBe(false);
            expect(global.fetch).toHaveBeenCalledWith('/api/holiday/staff/undo-checkin', expect.objectContaining({
                body: JSON.stringify({ id: reviewed.id, expectedUpdatedAt: reviewed.updatedAt }),
            }));
        });

        it('cleanly returns a checked-in waitlist family to the waitlist and resets cards and notes on undo', async () => {
            useHolidayStore.setState({
                registrations: [{
                    ...mockRegistrations[0],
                    timeSlot: 'Waitlist',
                    groceryCards: 3,
                    teenCards: 4,
                    recordedCardCount: 2,
                    notes: 'Test check-in note',
                    checkedInAt: '2026-12-20T18:00:00Z',
                    checkedInBy: 'Staff',
                }],
            });
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    success: true,
                    updatedAt: '2026-12-20T18:01:00Z',
                    registration: {
                        status: 'waitlisted',
                        grocery_cards: 0,
                        teen_cards: 0,
                        notes: null,
                        checked_in_at: null,
                        checked_in_by: null,
                        updated_at: '2026-12-20T18:01:00Z',
                    },
                }),
            });

            const undo = useHolidayStore.getState().undoCheckIn('reg-1', mockRegistrations[0].updatedAt);

            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'waitlisted',
                groceryCards: 0,
                teenCards: 0,
                recordedCardCount: 0,
                giftCards: [],
                notes: undefined,
                checkedInAt: undefined,
                checkedInBy: undefined,
            });
            expect(await undo).toBe(true);
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'waitlisted',
                groceryCards: 0,
                teenCards: 0,
                recordedCardCount: 0,
                giftCards: [],
                notes: undefined,
                checkedInAt: undefined,
                checkedInBy: undefined,
                updatedAt: '2026-12-20T18:01:00Z',
            });
        });

        it('rolls back clean undo fields and reconciles when undo fails during a slow refresh', async () => {
            let resolveSlowRefresh: ((res: any) => void) | null = null;
            const slowRefreshPromise = new Promise((resolve) => {
                resolveSlowRefresh = resolve;
            });
            const checkedInReg: HolidayRegistration = {
                ...mockRegistrations[0],
                groceryCards: 2,
                teenCards: 3,
                recordedCardCount: 1,
                notes: 'Keep me on failure',
                checkedInAt: '2026-12-20T18:00:00Z',
                checkedInBy: 'Staff',
            };
            useHolidayStore.setState({ registrations: [checkedInReg] });

            let registrationsFetchCount = 0;
            global.fetch = vi.fn().mockImplementation((url: string) => {
                if (url === '/api/holiday/staff/registrations') {
                    registrationsFetchCount++;
                    if (registrationsFetchCount === 1) return slowRefreshPromise;
                    return Promise.resolve({
                        ok: true,
                        json: async () => ({ registrations: [checkedInReg] }),
                    });
                }
                if (url === '/api/holiday/staff/undo-checkin') {
                    return Promise.resolve({ ok: false, status: 409, statusText: 'Conflict' });
                }
                return Promise.resolve({ ok: false });
            });

            const inFlightLoad = useHolidayStore.getState().loadFromSupabase();
            const result = await useHolidayStore.getState().undoCheckIn('reg-1', mockRegistrations[0].updatedAt);

            expect(result).toBe(false);
            expect(registrationsFetchCount).toBe(2);
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'checked_in',
                groceryCards: 2,
                teenCards: 3,
                recordedCardCount: 1,
                notes: 'Keep me on failure',
                checkedInAt: '2026-12-20T18:00:00Z',
                checkedInBy: 'Staff',
            });

            resolveSlowRefresh!({
                ok: true,
                json: async () => ({ registrations: [] }),
            });
            await inFlightLoad;
            expect(useHolidayStore.getState().registrations[0].status).toBe('checked_in');
        });

        it('adds a walk-in registration via staff walk-in endpoint', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    registration: {
                        id: 'walk-in-id-1',
                        ticketNumber: 50,
                        eventYear: 2026,
                        parentName: 'Walk-In Parent',
                        phone: '650-555-0143',
                        city: 'Mountain View',
                        housingStatus: 'house_apartment',
                        incomeRange: '0_40k',
                        timeSlot: '09:40 AM - 10:00 AM',
                        language: 'en',
                        status: 'registered',
                        groceryCards: 1,
                        teenCards: 1,
                        children: [{ id: 'cw-1', name: 'Kid 1', age: 14, ageGroup: 'teen_14' }],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                }),
            } as any);

            const result = await useHolidayStore.getState().addWalkInRegistration({
                parentName: 'Walk-In Parent',
                phone: '650-555-0143',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'Kid 1', age: 14 }],
            });

            expect(result).toBeDefined();
            expect(result?.ticketNumber).toBe(50);
            expect(useHolidayStore.getState().registrations.some((r) => r.id === 'walk-in-id-1')).toBe(true);
        });

        it('adds a waitlist registration via staff waitlist endpoint', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    registration: {
                        id: 'waitlist-id-1',
                        ticketNumber: 241,
                        eventYear: 2026,
                        parentName: 'Waitlist Parent',
                        phone: '650-555-0141',
                        city: 'Mountain View',
                        housingStatus: 'outside',
                        incomeRange: '0_40k',
                        timeSlot: 'Waitlist',
                        language: 'en',
                        status: 'waitlisted',
                        groceryCards: 1,
                        teenCards: 0,
                        children: [{ id: 'cw-1', name: 'Kid 1', age: 8, ageGroup: 'child' }],
                        createdAt: '2026-11-01T12:00:00Z',
                        updatedAt: '2026-11-01T12:00:00Z',
                    },
                }),
            } as any);

            const result = await useHolidayStore.getState().addWaitlistRegistration({
                parentName: 'Waitlist Parent',
                phone: '650-555-0141',
                city: 'Mountain View',
                housingStatus: 'outside',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'Kid 1', age: 8 }],
            });

            expect(global.fetch).toHaveBeenCalledWith(
                '/api/holiday/staff/waitlist',
                expect.objectContaining({ method: 'POST' })
            );
            expect(result?.ticketNumber).toBe(241);
            expect(useHolidayStore.getState().registrations.some((r) => r.id === 'waitlist-id-1')).toBe(true);
        });

        it('updates a family registration via PATCH and replaces it in state', async () => {
            const updatedReg = {
                ...mockRegistrations[0],
                parentName: 'Updated Parent',
                children: [
                    { id: 'c1', name: 'Kid 1', age: 8, ageGroup: 'child' },
                    { id: 'c2', name: 'Kid 2', age: 15, ageGroup: 'teen_15' },
                ],
                teenCards: 1,
                updatedAt: '2026-09-02T00:00:00Z',
            };
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({ registration: updatedReg }),
            } as any);

            const result = await useHolidayStore.getState().updateFamilyRegistration('reg-1', {
                parentName: 'Updated Parent',
                phone: '650-555-0111',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [
                    { name: 'Kid 1', age: 8 },
                    { name: 'Kid 2', age: 15 },
                ],
            });

            expect(global.fetch).toHaveBeenCalledWith(
                '/api/holiday/staff/registrations/reg-1',
                expect.objectContaining({ method: 'PATCH' })
            );
            expect(result?.parentName).toBe('Updated Parent');
            const inState = useHolidayStore.getState().registrations.find((r) => r.id === 'reg-1');
            expect(inState?.parentName).toBe('Updated Parent');
            expect(inState?.children).toHaveLength(2);
            expect(inState?.teenCards).toBe(1);
        });

        it('returns null when the family update fails', async () => {
            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: false,
                statusText: 'Conflict',
                json: async () => ({ error: 'This family already checked in and can no longer be edited.' }),
            } as any);

            const result = await useHolidayStore.getState().updateFamilyRegistration('reg-1', {
                parentName: 'Updated Parent',
                phone: '650-555-0111',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'Kid 1', age: 8 }],
            });

            expect(result).toBeNull();
        });

        it('preserves registration object references across polls when only shopperToken rotates', async () => {
            const initialReg: HolidayRegistration = {
                ...mockRegistrations[0],
                shopperToken: 'HCS1.payload-t1.sig1',
            };
            useHolidayStore.setState({
                registrations: [initialReg],
                isLoading: false,
                isLoaded: true,
            });

            global.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    registrations: [
                        {
                            ...initialReg,
                            children: initialReg.children.map((c) => ({ ...c })),
                            shopperToken: 'HCS1.payload-t2.sig2',
                        },
                    ],
                }),
            } as any);

            await useHolidayStore.getState().loadFromSupabase();

            expect(useHolidayStore.getState().registrations[0]).toBe(initialReg);
            expect(useHolidayStore.getState().isLoading).toBe(false);
        });

        it('does not overwrite a newer walk-in or check-in with a stale in-flight refresh', async () => {
            let resolveRefresh: ((res: any) => void) | null = null;
            const slowRefreshPromise = new Promise((resolve) => {
                resolveRefresh = resolve;
            });

            const walkInReg: HolidayRegistration = {
                id: 'walk-in-race-1',
                ticketNumber: 99,
                eventYear: 2026,
                parentName: 'New Walk-In Family',
                phone: '(650) 555-0199',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                timeSlot: '09:00 AM - 09:20 AM',
                language: 'en',
                status: 'registered',
                groceryCards: 1,
                teenCards: 0,
                children: [{ id: 'cw-99', name: 'Child', age: 6, ageGroup: 'child' }],
                createdAt: '2026-11-30T10:00:00Z',
                updatedAt: '2026-11-30T10:00:00Z',
            };

            global.fetch = vi.fn().mockImplementation((url: string) => {
                if (url === '/api/holiday/staff/registrations') {
                    return slowRefreshPromise;
                }
                if (url === '/api/holiday/staff/walk-in') {
                    return Promise.resolve({
                        ok: true,
                        json: async () => ({ registration: walkInReg }),
                    });
                }
                return Promise.resolve({ ok: false });
            });

            const inFlightLoad = useHolidayStore.getState().loadFromSupabase();

            await useHolidayStore.getState().addWalkInRegistration({
                parentName: 'New Walk-In Family',
                phone: '(650) 555-0199',
                city: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                language: 'en',
                children: [{ name: 'Child', age: 6 }],
            });

            resolveRefresh!({
                ok: true,
                json: async () => ({ registrations: [...mockRegistrations] }),
            });
            await inFlightLoad;

            expect(
                useHolidayStore.getState().registrations.some((r) => r.id === 'walk-in-race-1')
            ).toBe(true);
        });

        it('reconciles a failed optimistic check-in even when a slow refresh is already in flight', async () => {
            let resolveSlowRefresh: ((res: any) => void) | null = null;
            const slowRefreshPromise = new Promise((resolve) => {
                resolveSlowRefresh = resolve;
            });

            let registrationsFetchCount = 0;
            global.fetch = vi.fn().mockImplementation((url: string) => {
                if (url === '/api/holiday/staff/registrations') {
                    registrationsFetchCount++;
                    if (registrationsFetchCount === 1) {
                        return slowRefreshPromise;
                    }
                    // Fresh reconciliation fetch returns server truth (reg-2 still registered)
                    return Promise.resolve({
                        ok: true,
                        json: async () => ({
                            registrations: mockRegistrations.map((r) => ({ ...r })),
                        }),
                    });
                }
                if (url === '/api/holiday/staff/check-in') {
                    return Promise.resolve({
                        ok: false,
                        status: 500,
                        statusText: 'Internal Server Error',
                    });
                }
                return Promise.resolve({ ok: false });
            });

            // 1. Slow background refresh starts first
            const inFlightLoad = useHolidayStore.getState().loadFromSupabase();

            // 2. Optimistic check-in runs and fails on the server
            const checkInResult = await useHolidayStore.getState().checkInRegistration('reg-2', {
                expectedUpdatedAt: mockRegistrations[1].updatedAt,
                groceryCards: 1,
                teenCards: 0,
                notes: 'Should not stick',
            });

            expect(checkInResult).toBe(false);
            // Must have issued a second fresh reconciliation GET instead of reusing the stale promise
            expect(registrationsFetchCount).toBe(2);
            const afterFail = useHolidayStore.getState().registrations.find((r) => r.id === 'reg-2');
            expect(afterFail?.status).toBe('registered');
            expect(afterFail?.notes).toBeUndefined();

            // 3. Even if the old slow refresh later settles with different stale data, it must be ignored
            resolveSlowRefresh!({
                ok: true,
                json: async () => ({
                    registrations: mockRegistrations.map((r) =>
                        r.id === 'reg-2' ? { ...r, status: 'checked_in' as const } : { ...r }
                    ),
                }),
            });
            await inFlightLoad;

            const afterSlowSettles = useHolidayStore.getState().registrations.find((r) => r.id === 'reg-2');
            expect(afterSlowSettles?.status).toBe('registered');
        });

        it('restores and reconciles a failed optimistic deletion during a slow refresh', async () => {
            let resolveSlowRefresh: ((res: any) => void) | null = null;
            const slowRefreshPromise = new Promise((resolve) => {
                resolveSlowRefresh = resolve;
            });

            let registrationsFetchCount = 0;
            global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
                if (url === '/api/holiday/staff/registrations') {
                    registrationsFetchCount++;
                    if (registrationsFetchCount === 1) {
                        return slowRefreshPromise;
                    }
                    return Promise.resolve({
                        ok: true,
                        json: async () => ({
                            registrations: mockRegistrations.map((r) => ({ ...r })),
                        }),
                    });
                }
                if (url === '/api/holiday/staff/registrations/reg-2' && init?.method === 'DELETE') {
                    return Promise.resolve({
                        ok: false,
                        status: 500,
                        statusText: 'Internal Server Error',
                    });
                }
                return Promise.resolve({ ok: false });
            });

            const inFlightLoad = useHolidayStore.getState().loadFromSupabase();
            const deleteResult = await useHolidayStore.getState().deleteRegistration('reg-2');

            expect(deleteResult).toBe(false);
            expect(registrationsFetchCount).toBe(2);
            expect(useHolidayStore.getState().registrations.some((r) => r.id === 'reg-2')).toBe(true);

            resolveSlowRefresh!({
                ok: true,
                json: async () => ({ registrations: [] }),
            });
            await inFlightLoad;

            // Stale slow refresh must not wipe the reconciled list
            expect(useHolidayStore.getState().registrations.some((r) => r.id === 'reg-2')).toBe(true);
        });
    });

    describe('setCardsCompleted', () => {
        it('persists cardsCompleted and updatedAt, and undoCheckIn clears it', async () => {
            useHolidayStore.setState({
                registrations: [
                    {
                        ...mockRegistrations[0],
                        status: 'checked_in',
                        cardsCompleted: false,
                        recordedCardCount: 2,
                        updatedAt: '2026-12-20T18:00:00Z',
                    },
                ],
                isLoaded: true,
            });
            global.fetch = vi.fn()
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        success: true,
                        registration: {
                            cards_completed: true,
                            updated_at: '2026-12-20T18:05:00Z',
                        },
                    }),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        updatedAt: '2026-12-20T18:10:00Z',
                        registration: {
                            status: 'registered',
                            grocery_cards: 1,
                            teen_cards: 0,
                            notes: null,
                            checked_in_at: null,
                            checked_in_by: null,
                            updated_at: '2026-12-20T18:10:00Z',
                        },
                    }),
                });

            const ok = await useHolidayStore.getState().setCardsCompleted('reg-1', true, '2026-12-20T18:00:00Z');
            expect(ok).toBe(true);
            expect(global.fetch).toHaveBeenCalledWith('/api/holiday/staff/check-in', expect.objectContaining({
                method: 'PATCH',
                body: JSON.stringify({
                    id: 'reg-1',
                    cardsCompleted: true,
                    expectedUpdatedAt: '2026-12-20T18:00:00Z',
                }),
            }));
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                cardsCompleted: true,
                updatedAt: '2026-12-20T18:05:00Z',
            });

            const undone = await useHolidayStore.getState().undoCheckIn('reg-1', '2026-12-20T18:05:00Z');
            expect(undone).toBe(true);
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'registered',
                cardsCompleted: false,
            });
        });

        it('reviews flagged registrations for approve and cancel actions', async () => {
            useHolidayStore.setState({
                registrations: [
                    {
                        ...mockRegistrations[1],
                        reviewStatus: 'needs_review',
                        fraudFlags: [
                            { code: 'prior_year_birthdate_mismatch', severity: 'high', message: 'Mismatch' },
                        ],
                    },
                ],
                isLoaded: true,
            });
            global.fetch = vi.fn()
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        registration: {
                            id: 'reg-2',
                            status: 'registered',
                            review_status: 'approved',
                            reviewed_at: '2026-12-20T18:15:00Z',
                            reviewed_by: 'Staff User',
                            updated_at: '2026-12-20T18:15:00Z',
                        },
                    }),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        registration: {
                            id: 'reg-2',
                            status: 'cancelled',
                            review_status: 'rejected',
                            reviewed_at: '2026-12-20T18:20:00Z',
                            reviewed_by: 'Staff User',
                            updated_at: '2026-12-20T18:20:00Z',
                        },
                    }),
                });

            const approved = await useHolidayStore.getState().reviewRegistration('reg-2', 'approve');
            expect(approved).toBe(true);
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'registered',
                reviewStatus: 'approved',
                reviewedBy: 'Staff User',
            });

            const cancelled = await useHolidayStore.getState().reviewRegistration('reg-2', 'cancel');
            expect(cancelled).toBe(true);
            expect(useHolidayStore.getState().registrations[0]).toMatchObject({
                status: 'cancelled',
                reviewStatus: 'rejected',
            });
        });

        it('falls back to de-identified /api/holiday/report when staff endpoint returns 403', async () => {
            useHolidayStore.setState({ registrations: [], isLoaded: false, loadFailed: false });
            global.fetch = vi.fn()
                .mockResolvedValueOnce({ ok: false, status: 403 })
                .mockResolvedValueOnce({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        registrations: [
                            { ...mockRegistrations[0], parentName: '', phone: '', ticketNumber: 0 },
                        ],
                    }),
                });

            await useHolidayStore.getState().loadFromSupabase({ force: true });

            expect(global.fetch).toHaveBeenNthCalledWith(1, '/api/holiday/staff/registrations');
            expect(global.fetch).toHaveBeenNthCalledWith(2, '/api/holiday/report');
            expect(useHolidayStore.getState().registrations).toHaveLength(1);
            expect(useHolidayStore.getState().loadFailed).toBe(false);
        });
    });
});
