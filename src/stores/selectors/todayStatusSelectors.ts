/**
 * Precomputed status selectors for efficient per-guest lookups.
 * 
 * These selectors build guestId→status maps in a single pass,
 * eliminating repeated array scans in GuestCard components.
 * 
 * Usage: Call once at the list level, pass maps to individual cards.
 */

import { useMemo } from 'react';
import { useMealsStore, MealRecord } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { MAX_EXTRA_MEALS_PER_DAY, MAX_TOTAL_MEALS_PER_DAY } from '@/lib/constants/constants';
import {
    findNextAvailableShowerSlot,
    findNextAvailableLaundrySlot,
    type NextAvailableShowerSlot,
    type NextAvailableLaundrySlot
} from '@/lib/utils/nextAvailableSlot';
import {
    findNextAvailableHaircutSlot,
    isHaircutActiveStatus,
    type NextAvailableHaircutSlot,
} from '@/lib/utils/haircutSlots';
import { getEffectiveCapacity as effectiveCapacityFor } from '@/lib/utils/blockedSlots';
import { useSlotClock } from '@/hooks/useServiceClock';

export type { NextAvailableShowerSlot, NextAvailableLaundrySlot, NextAvailableHaircutSlot };

export interface TodayMealStatus {
    hasMeal: boolean;
    mealRecord?: MealRecord;
    mealCount: number;
    extraMealCount: number;
    totalMeals: number;
    /** Whether the guest has reached the daily meal limit (base + extra). */
    hasReachedMealLimit: boolean;
    /** Whether the guest has reached the daily extra meal limit. */
    hasReachedExtraMealLimit: boolean;
}

export interface TodayServiceStatus {
    hasShower: boolean;
    hasLaundry: boolean;
    hasBicycle: boolean;
    hasHaircut: boolean;
    hasHoliday: boolean;
    showerRecord?: { id: string; time?: string | null; status: string };
    laundryRecord?: { id: string; time?: string | null; status: string };
    bicycleRecord?: { id: string; status: string };
    haircutRecord?: { id: string; time?: string | null; status?: string; stylistName?: string | null };
    holidayRecord?: { id: string };
}

export interface TodayGuestActions {
    mealActionId?: string;
    extraMealActionId?: string;
    showerActionId?: string;
    laundryActionId?: string;
    bicycleActionId?: string;
    haircutActionId?: string;
    holidayActionId?: string;
}

export type MealStatusMap = Map<string, TodayMealStatus>;
export type ServiceStatusMap = Map<string, TodayServiceStatus>;
export type ActionStatusMap = Map<string, TodayGuestActions>;
export type RecentGuestsMap = Set<string>;
/** Maps guestId → most recent service date string (YYYY-MM-DD Pacific) across all service types. */
export type LastVisitDateMap = Map<string, string>;

/**
 * Hook that returns a Set of guest IDs who have had a meal in the last 7 days.
 * Efficient O(n) single pass over meal records.
 */
export function useRecentGuestsMap(): RecentGuestsMap {
    const mealRecords = useMealsStore((s) => s.mealRecords);
    
    return useMemo(() => {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        sevenDaysAgo.setHours(0, 0, 0, 0);
        
        const recentGuests = new Set<string>();
        
        for (const record of mealRecords) {
            const recordDate = new Date(record.date);
            if (recordDate >= sevenDaysAgo) {
                recentGuests.add(record.guestId);
            }
        }
        
        return recentGuests;
    }, [mealRecords]);
}

/**
 * Hook that returns precomputed meal status maps for all guests.
 * Call once at the list level, not per-card.
 */
export function useTodayMealStatusMap(): MealStatusMap {
    const mealRecords = useMealsStore((s) => s.mealRecords);
    const extraMealRecords = useMealsStore((s) => s.extraMealRecords);
    
    return useMemo(() => {
        const today = todayPacificDateString();
        const map = new Map<string, TodayMealStatus>();

        const recordDateKey = (record: any) => record?.dateKey || pacificDateStringFrom(record.date);
        
        // Build base meal map in single pass
        for (const record of mealRecords) {
            if (recordDateKey(record) === today) {
                const existing = map.get(record.guestId);
                if (existing) {
                    existing.mealCount += record.count || 1;
                    existing.totalMeals += record.count || 1;
                    existing.hasReachedMealLimit = existing.totalMeals >= MAX_TOTAL_MEALS_PER_DAY;
                } else {
                    const count = record.count || 1;
                    map.set(record.guestId, {
                        hasMeal: true,
                        mealRecord: record,
                        mealCount: count,
                        extraMealCount: 0,
                        totalMeals: count,
                        hasReachedMealLimit: count >= MAX_TOTAL_MEALS_PER_DAY,
                        hasReachedExtraMealLimit: false,
                    });
                }
            }
        }
        
        // Add extra meals in single pass
        for (const record of extraMealRecords || []) {
            if (recordDateKey(record) === today) {
                const count = record.count || 1;
                const existing = map.get(record.guestId);
                if (existing) {
                    existing.extraMealCount += count;
                    existing.totalMeals += count;
                    existing.hasReachedMealLimit = existing.totalMeals >= MAX_TOTAL_MEALS_PER_DAY;
                    existing.hasReachedExtraMealLimit = existing.extraMealCount >= MAX_EXTRA_MEALS_PER_DAY;
                } else {
                    map.set(record.guestId, {
                        hasMeal: false,
                        mealCount: 0,
                        extraMealCount: count,
                        totalMeals: count,
                        hasReachedMealLimit: count >= MAX_TOTAL_MEALS_PER_DAY,
                        hasReachedExtraMealLimit: count >= MAX_EXTRA_MEALS_PER_DAY,
                    });
                }
            }
        }
        
        return map;
    }, [mealRecords, extraMealRecords]);
}

/**
 * Hook that returns precomputed service status maps for all guests.
 * Call once at the list level, not per-card.
 */
export function useTodayServiceStatusMap(): ServiceStatusMap {
    const showerRecords = useServicesStore((s) => s.showerRecords);
    const laundryRecords = useServicesStore((s) => s.laundryRecords);
    const bicycleRecords = useServicesStore((s) => s.bicycleRecords);
    const haircutRecords = useServicesStore((s) => s.haircutRecords);
    const holidayRecords = useServicesStore((s) => s.holidayRecords);
    
    return useMemo(() => {
        const today = todayPacificDateString();
        const map = new Map<string, TodayServiceStatus>();

        const recordDateKey = (record: any) => record?.dateKey || pacificDateStringFrom(record.date);
        
        const getOrCreate = (guestId: string): TodayServiceStatus => {
            let status = map.get(guestId);
            if (!status) {
                status = {
                    hasShower: false,
                    hasLaundry: false,
                    hasBicycle: false,
                    hasHaircut: false,
                    hasHoliday: false,
                };
                map.set(guestId, status);
            }
            return status;
        };
        
        // Showers
        for (const record of showerRecords) {
            if (
                recordDateKey(record) === today &&
                record.status !== 'cancelled' &&
                record.status !== 'no_show'
            ) {
                const status = getOrCreate(record.guestId);
                status.hasShower = true;
                status.showerRecord = { id: record.id, time: record.time, status: record.status };
            }
        }
        
        // Laundry
        for (const record of laundryRecords) {
            if (
                recordDateKey(record) === today &&
                record.status !== 'cancelled' &&
                record.status !== 'no_show'
            ) {
                const status = getOrCreate(record.guestId);
                status.hasLaundry = true;
                status.laundryRecord = { id: record.id, time: record.time, status: record.status };
            }
        }
        
        // Bicycles
        for (const record of bicycleRecords || []) {
            if (recordDateKey(record) === today) {
                const status = getOrCreate(record.guestId);
                status.hasBicycle = true;
                status.bicycleRecord = { id: record.id, status: record.status };
            }
        }
        
        // Haircuts
        for (const record of haircutRecords || []) {
            if (
                recordDateKey(record) === today &&
                isHaircutActiveStatus(record.status)
            ) {
                const status = getOrCreate(record.guestId);
                status.hasHaircut = true;
                status.haircutRecord = {
                    id: record.id,
                    time: record.slotTime ?? null,
                    status: record.status || 'done',
                    stylistName: record.stylistName ?? null,
                };
            }
        }
        
        // Holidays
        for (const record of holidayRecords || []) {
            if (recordDateKey(record) === today) {
                const status = getOrCreate(record.guestId);
                status.hasHoliday = true;
                status.holidayRecord = { id: record.id };
            }
        }
        
        return map;
    }, [showerRecords, laundryRecords, bicycleRecords, haircutRecords, holidayRecords]);
}

/**
 * Hook that returns precomputed action IDs for undo functionality.
 * Call once at the list level, not per-card.
 */
export function useTodayActionStatusMap(): ActionStatusMap {
    const actionHistory = useActionHistoryStore((s) => s.actionHistory);
    
    return useMemo(() => {
        const today = todayPacificDateString();
        const map = new Map<string, TodayGuestActions>();
        
        for (const action of actionHistory) {
            if (pacificDateStringFrom(action.timestamp) !== today) continue;
            
            const guestId = action.data?.guestId;
            if (!guestId) continue;
            
            let entry = map.get(guestId);
            if (!entry) {
                entry = {};
                map.set(guestId, entry);
            }
            
            switch (action.type) {
                case 'MEAL_ADDED':
                    if (!entry.mealActionId) entry.mealActionId = action.id;
                    break;
                case 'EXTRA_MEALS_ADDED':
                    if (!entry.extraMealActionId) entry.extraMealActionId = action.id;
                    break;
                case 'SHOWER_BOOKED':
                    if (!entry.showerActionId) entry.showerActionId = action.id;
                    break;
                case 'LAUNDRY_BOOKED':
                    if (!entry.laundryActionId) entry.laundryActionId = action.id;
                    break;
                case 'BICYCLE_LOGGED':
                    if (!entry.bicycleActionId) entry.bicycleActionId = action.id;
                    break;
                case 'HAIRCUT_LOGGED':
                    if (!entry.haircutActionId) entry.haircutActionId = action.id;
                    break;
                case 'HOLIDAY_LOGGED':
                    if (!entry.holidayActionId) entry.holidayActionId = action.id;
                    break;
            }
        }
        
        return map;
    }, [actionHistory]);
}

/**
 * Hook that returns a map of guestId → most recent service date (YYYY-MM-DD Pacific)
 * across all service types: meals, extra meals, showers, laundry, bicycle, haircuts, holidays.
 * Call once at the list level, not per-card.
 */
export function useLastVisitDateMap(): LastVisitDateMap {
    const mealRecords = useMealsStore((s) => s.mealRecords);
    const extraMealRecords = useMealsStore((s) => s.extraMealRecords);
    const showerRecords = useServicesStore((s) => s.showerRecords);
    const laundryRecords = useServicesStore((s) => s.laundryRecords);
    const bicycleRecords = useServicesStore((s) => s.bicycleRecords);
    const haircutRecords = useServicesStore((s) => s.haircutRecords);
    const holidayRecords = useServicesStore((s) => s.holidayRecords);

    return useMemo(() => {
        const map = new Map<string, string>();

        const updateIfNewer = (guestId: string, dateStr: string) => {
            if (!guestId || !dateStr) return;
            const existing = map.get(guestId);
            if (!existing || dateStr > existing) {
                map.set(guestId, dateStr);
            }
        };

        const dateOf = (record: any): string =>
            record?.serviceDate || record?.dateKey || (record?.date ? pacificDateStringFrom(record.date) : '');

        for (const r of mealRecords || []) updateIfNewer(r.guestId, dateOf(r));
        for (const r of extraMealRecords || []) updateIfNewer(r.guestId, dateOf(r));
        for (const r of showerRecords || []) updateIfNewer(r.guestId, dateOf(r));
        for (const r of laundryRecords || []) updateIfNewer(r.guestId, dateOf(r));
        for (const r of bicycleRecords || []) updateIfNewer(r.guestId, dateOf(r));
        for (const r of haircutRecords || []) {
            if (isHaircutActiveStatus(r.status)) updateIfNewer(r.guestId, dateOf(r));
        }
        for (const r of holidayRecords || []) updateIfNewer(r.guestId, dateOf(r));

        return map;
    }, [mealRecords, extraMealRecords, showerRecords, laundryRecords, bicycleRecords, haircutRecords, holidayRecords]);
}

/**
 * Hook that returns the next available shower and laundry slots.
 * Single O(N) evaluation at the list level.
 */
export function useNextAvailableSlots(): {
    nextAvailableShowerSlot: NextAvailableShowerSlot | null;
    nextAvailableLaundrySlot: NextAvailableLaundrySlot | null;
    nextAvailableHaircutSlot: NextAvailableHaircutSlot | null;
} {
    const showerRecords = useServicesStore((s) => s.showerRecords);
    const laundryRecords = useServicesStore((s) => s.laundryRecords);
    const haircutRecords = useServicesStore((s) => s.haircutRecords);
    const isSlotBlocked = useBlockedSlotsStore((s) => s.isSlotBlocked);
    const blockedSlots = useBlockedSlotsStore((s) => s.blockedSlots);
    const now = useSlotClock();

    return useMemo(() => {
        const today = todayPacificDateString();
        // Only use the capacity-aware lookup when we have the blocked rows to
        // derive it from; test doubles that stub only isSlotBlocked fall back
        // to the boolean check inside findNextAvailable*.
        const getEffectiveCapacity = Array.isArray(blockedSlots)
            ? (service: 'shower' | 'laundry', slot: string, date: string) =>
                  effectiveCapacityFor(blockedSlots, service, slot, date)
            : undefined;
        const nextShower = findNextAvailableShowerSlot(showerRecords, isSlotBlocked, today, getEffectiveCapacity, now);
        const nextLaundry = findNextAvailableLaundrySlot(laundryRecords, isSlotBlocked, today, getEffectiveCapacity, now);
        const nextHaircut = findNextAvailableHaircutSlot(haircutRecords, today);
        return {
            nextAvailableShowerSlot: nextShower,
            nextAvailableLaundrySlot: nextLaundry,
            nextAvailableHaircutSlot: nextHaircut,
        };
    }, [showerRecords, laundryRecords, haircutRecords, isSlotBlocked, blockedSlots, now]);
}

/**
 * Combined hook that returns all precomputed status maps and next available slots.
 * Most efficient when you need all status lookups at list level.
 */
export function useTodayStatusMaps() {
    const mealStatus = useTodayMealStatusMap();
    const serviceStatus = useTodayServiceStatusMap();
    const actionStatus = useTodayActionStatusMap();
    const recentGuests = useRecentGuestsMap();
    const lastVisitDates = useLastVisitDateMap();
    const { nextAvailableShowerSlot, nextAvailableLaundrySlot, nextAvailableHaircutSlot } = useNextAvailableSlots();

    return useMemo(() => ({
        mealStatus,
        serviceStatus,
        actionStatus,
        recentGuests,
        lastVisitDates,
        nextAvailableShowerSlot,
        nextAvailableLaundrySlot,
        nextAvailableHaircutSlot,
    }), [
        mealStatus,
        serviceStatus,
        actionStatus,
        recentGuests,
        lastVisitDates,
        nextAvailableShowerSlot,
        nextAvailableLaundrySlot,
        nextAvailableHaircutSlot,
    ]);
}

/**
 * Get default empty status objects for guests not in the maps.
 */
export const defaultMealStatus: TodayMealStatus = {
    hasMeal: false,
    mealCount: 0,
    extraMealCount: 0,
    totalMeals: 0,
    hasReachedMealLimit: false,
    hasReachedExtraMealLimit: false,
};

export const defaultServiceStatus: TodayServiceStatus = {
    hasShower: false,
    hasLaundry: false,
    hasBicycle: false,
    hasHaircut: false,
    hasHoliday: false,
};

export const defaultActionStatus: TodayGuestActions = {};
