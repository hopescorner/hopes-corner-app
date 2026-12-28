import { cache } from 'react';
import { createClient } from './client';
import { fetchAllPaginated } from '../utils/supabasePagination';
import {
    mapGuestRow,
    mapGuestWarningRow,
    mapGuestProxyRow,
    mapGuestFamilyRow,
    mapGuestFamilyMemberRow,
    mapMealRow,
    mapFamilyMealRow,
    mapHolidayRow,
    mapHaircutRow,
    mapShowerRow,
    mapLaundryRow,
    mapBicycleRow,
} from '../utils/mappers';

interface QueryWindowOptions {
    since?: string;
    pageSize?: number;
    /** Limit the query to one service day (YYYY-MM-DD). Bicycle queries may include neighboring days. */
    servedOn?: string;
}

// Repairs have a timestamp and no service date. This UTC range always contains
// the whole Pacific day, in or out of daylight saving; callers drop the rest.
const pacificDayBounds = (column: string, serviceDate: string) => {
    const start = Date.parse(`${serviceDate}T00:00:00Z`);
    return [
        { column, op: 'gte', value: new Date(start).toISOString() },
        { column, op: 'lt', value: new Date(start + 2 * 86_400_000).toISOString() },
    ];
};

/**
 * Cached Supabase query functions to prevent duplicate fetches during parallel loads.
 * Uses React's cache() to memoize queries within a single render cycle.
 * 
 * Benefits:
 * - Deduplicates identical queries when multiple components load data simultaneously
 * - Reduces server load and CPU usage
 * - Faster initial page loads
 */

// ============================================================================
// GUESTS QUERIES
// ============================================================================

export const getCachedGuests = cache(async (_options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'guests',
        select: '*',
        orderBy: 'updated_at',
        ascending: false,
        pageSize: 1000,
        mapper: mapGuestRow,
    });
});

export const getCachedGuestWarnings = cache(async (_options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'guest_warnings',
        select: '*',
        orderBy: 'created_at',
        ascending: false,
        pageSize: 1000,
        mapper: mapGuestWarningRow,
    });
});

export const getCachedGuestProxies = cache(async (_options?: QueryWindowOptions) => {
    const supabase = createClient();
    const { data, error } = await supabase
        .from('guest_proxies')
        .select('*');
    
    if (error) throw error;
    return (data || []).map(mapGuestProxyRow);
});

export const getCachedGuestFamilies = cache(async (_options?: QueryWindowOptions) => {
    const supabase = createClient();
    const { data, error } = await supabase
        .from('guest_families')
        .select('*');

    if (error) throw error;
    return (data || []).map(mapGuestFamilyRow);
});

export const getCachedGuestFamilyMembers = cache(async (_options?: QueryWindowOptions) => {
    const supabase = createClient();
    const { data, error } = await supabase
        .from('guest_family_members')
        .select('*');

    if (error) throw error;
    return (data || []).map(mapGuestFamilyMemberRow);
});

// ============================================================================
// MEALS QUERIES
// ============================================================================

export const getCachedMealRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'meal_attendance',
        select: 'id,guest_id,quantity,served_on,meal_type,recorded_at,created_at,picked_up_by_guest_id',
        orderBy: 'recorded_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'recorded_at',
        sinceValue: options?.since,
        filters: options?.servedOn ? [{ column: 'served_on', op: 'eq', value: options.servedOn }] : [],
        mapper: mapMealRow,
    });
});

export const getCachedFamilyMealRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'family_meal_distributions',
        select: 'id,family_id,meals_per_member,member_count_snapshot,total_meals,served_on,recorded_at,notes,created_at,updated_at,guest_families(primary_guest_id)',
        orderBy: 'recorded_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'recorded_at',
        sinceValue: options?.since,
        filters: options?.servedOn ? [{ column: 'served_on', op: 'eq', value: options.servedOn }] : [],
        mapper: mapFamilyMealRow,
    });
});

export const getCachedHolidayRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'holiday_visits',
        select: 'id,guest_id,served_at,created_at',
        orderBy: 'created_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'created_at',
        sinceValue: options?.since,
        mapper: mapHolidayRow,
    });
});

export const getCachedHaircutRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'haircut_visits',
        select: 'id,guest_id,served_at,created_at',
        orderBy: 'created_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'created_at',
        sinceValue: options?.since,
        mapper: mapHaircutRow,
    });
});

// ============================================================================
// SERVICES QUERIES
// ============================================================================

export const getCachedShowerRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'shower_reservations',
        select: '*',
        orderBy: 'created_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'created_at',
        sinceValue: options?.since,
        filters: options?.servedOn ? [{ column: 'scheduled_for', op: 'eq', value: options.servedOn }] : [],
        mapper: mapShowerRow,
    });
});

export const getCachedLaundryRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'laundry_bookings',
        select: '*',
        orderBy: 'created_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'created_at',
        sinceValue: options?.since,
        filters: options?.servedOn ? [{ column: 'scheduled_for', op: 'eq', value: options.servedOn }] : [],
        mapper: mapLaundryRow,
    });
});

export const getCachedBicycleRecords = cache(async (options?: QueryWindowOptions) => {
    const supabase = createClient();
    return await fetchAllPaginated(supabase, {
        table: 'bicycle_repairs',
        select: '*',
        orderBy: 'requested_at',
        ascending: false,
        pageSize: options?.pageSize || 1000,
        sinceColumn: 'requested_at',
        sinceValue: options?.since,
        filters: options?.servedOn ? pacificDayBounds('requested_at', options.servedOn) : [],
        mapper: mapBicycleRow,
    });
});

// ============================================================================
// COMBINED QUERIES FOR PARALLEL LOADING
// ============================================================================

/**
 * Load all guest-related data in parallel with automatic deduplication.
 * If multiple components call this simultaneously, React cache() ensures
 * each query only runs once.
 */
export const loadAllGuestData = cache(async (options?: QueryWindowOptions) => {
    const [guests, warnings, proxies, families, familyMembers] = await Promise.all([
        getCachedGuests(options),
        getCachedGuestWarnings(options),
        getCachedGuestProxies(options),
        getCachedGuestFamilies(options),
        getCachedGuestFamilyMembers(options),
    ]);
    
    return { guests, warnings, proxies, families, familyMembers };
});

/**
 * Load all meal-related data in parallel with automatic deduplication.
 */
export const loadAllMealData = cache(async (options?: QueryWindowOptions) => {
    const [meals, familyMeals, holidays, haircuts] = await Promise.all([
        getCachedMealRecords(options),
        getCachedFamilyMealRecords(options),
        getCachedHolidayRecords(options),
        getCachedHaircutRecords(options),
    ]);
    
    return { meals, familyMeals, holidays, haircuts };
});

/**
 * Load all service-related data in parallel with automatic deduplication.
 */
export const loadAllServiceData = cache(async (options?: QueryWindowOptions) => {
    const [showers, laundry, bicycles] = await Promise.all([
        getCachedShowerRecords(options),
        getCachedLaundryRecords(options),
        getCachedBicycleRecords(options),
    ]);
    
    return { showers, laundry, bicycles };
});

/**
 * Load ALL app data in one shot with maximum deduplication.
 * Perfect for initial page loads where multiple stores need data.
 */
export const loadAllAppData = cache(async (options?: QueryWindowOptions) => {
    const [guestData, mealData, serviceData] = await Promise.all([
        loadAllGuestData(options),
        loadAllMealData(options),
        loadAllServiceData(options),
    ]);
    
    return {
        ...guestData,
        ...mealData,
        ...serviceData,
    };
});
