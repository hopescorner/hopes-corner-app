import { create } from 'zustand';
import { persist, devtools, subscribeWithSelector } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { createClient } from '@/lib/supabase/client';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';
import {
    getCachedMealRecords,
    getCachedFamilyMealRecords,
    getCachedHolidayRecords,
    getCachedHaircutRecords,
} from '@/lib/supabase/cachedQueries';
import {
    mapMealRow,
    mapFamilyMealRow,
    mapHolidayRow,
    mapHaircutRow,
} from '@/lib/utils/mappers';
import { todayPacificDateString, pacificDateStringFrom, parsePacificDateParts } from '@/lib/utils/date';
import { MAX_BASE_MEALS_PER_DAY, MAX_EXTRA_MEALS_PER_DAY, MAX_TOTAL_MEALS_PER_DAY } from '@/lib/constants/constants';
import { mergeDayRecords } from '@/lib/utils/mergeRefreshedRecords';
import { useSettingsStore } from '@/stores/useSettingsStore';

const OPERATIONAL_WINDOW_DAYS = 45;

const getOperationalSince = () => {
    const d = new Date();
    d.setDate(d.getDate() - OPERATIONAL_WINDOW_DAYS);
    return d.toISOString();
};

const bucketMealRecords = (rows: MealRecord[]) => ({
    mealRecords: rows.filter(r => r.type === 'guest' || !r.type),
    rvMealRecords: rows.filter(r => r.type === 'rv'),
    extraMealRecords: rows.filter(r => r.type === 'extra'),
    dayWorkerMealRecords: rows.filter(r => r.type === 'day_worker'),
    shelterMealRecords: rows.filter(r => r.type === 'shelter'),
    unitedEffortMealRecords: rows.filter(r => r.type === 'united_effort'),
    lunchBagRecords: rows.filter(r => r.type === 'lunch_bag'),
});

const resolveAutoMealAdditionsEnabled = async () => {
    const settingsStore = useSettingsStore.getState();
    const loaded = await settingsStore.ensureSettingsLoaded();

    if (!loaded) {
        return false;
    }

    return useSettingsStore.getState().autoMealAdditionsEnabled;
};

// The DB enforces daily meal limits via trigger (MEAL_LIMIT_REACHED); map
// that to a friendly message instead of a generic save failure.
const friendlyMealError = (error: { message?: string | null } | null, fallback: string) =>
    new Error(error?.message?.includes('MEAL_LIMIT_REACHED')
        ? 'This guest has reached the daily meal limit.'
        : fallback);

const shouldAutoAddLunchBagsForDate = async (serviceDate: string) => {
    const dateParts = parsePacificDateParts(serviceDate);
    const isFriday = dateParts?.dayOfWeek === 5;

    return !isFriday && await resolveAutoMealAdditionsEnabled();
};

// One lunch bag per guest per service day, whatever route earned it: a base
// meal, an extra meal, or picking up on someone else's behalf. All routes share
// the same deduplication key so a guest who does several of those in one day
// still gets exactly one bag (the DB's unique index on deduplication_key makes
// repeat attempts no-ops).
const lunchBagKey = (guestId: string, serviceDate: string) =>
    `lunch_bag_auto_${guestId}_${serviceDate}`;

const autoAddLunchBag = async (
    get: () => MealsState,
    guestId: string,
    serviceDate: string,
    label = 'Auto-added with meal',
) => {
    try {
        await get().addBulkMealRecord('lunch_bag', 1, label, lunchBagKey(guestId, serviceDate), serviceDate, guestId);
    } catch (err) {
        console.error('Failed to auto-add lunch bag', err);
    }
};

// The mirror of autoAddLunchBag: a guest's bag exists because they got a meal
// that day, so when their last meal is removed (an undone check-in, a corrected
// entry) the bag has to go too. Without this, every undo leaves an orphan bag
// and the day's bag count stays permanently overstated.
//
// Entitlement is checked against the DB rather than local state on purpose: the
// Check-In page hydrates only meals and extras, never lunchBagRecords, so a
// local-only lookup would silently do nothing on the page where undo is used
// most. Matching on the deduplication key also guarantees we only ever remove a
// bag this code added — a bulk or manually-entered bag has a different key (or
// none) and is left alone.
const retractLunchBagIfNoMealsLeft = async (
    set: (fn: (state: MealsState) => void) => void,
    guestId: string,
    serviceDate: string,
) => {
    if (!guestId || !serviceDate) return;

    try {
        const supabase = createClient();

        // Still entitled if any base/extra meal remains for them that day, or if
        // they are recorded as the picker on someone else's remaining meal.
        const { data: remaining, error } = await supabase
            .from('meal_attendance')
            .select('id')
            .eq('served_on', serviceDate)
            .in('meal_type', ['guest', 'extra'])
            .or(`guest_id.eq.${guestId},picked_up_by_guest_id.eq.${guestId}`)
            .limit(1);

        if (error) {
            console.error('Failed to check remaining meals before retracting lunch bag:', error);
            return;
        }
        if (remaining && remaining.length > 0) return;

        const key = lunchBagKey(guestId, serviceDate);
        const { data: deletedBags, error: deleteError } = await supabase
            .from('meal_attendance')
            .delete()
            .eq('meal_type', 'lunch_bag')
            .eq('deduplication_key', key)
            .select('id');

        if (deleteError) {
            console.error('Failed to retract auto-added lunch bag:', deleteError);
            return;
        }

        // Older persisted rows may not yet carry the deduplication key.
        const deletedIds = new Set((deletedBags || []).map((row: { id: string }) => row.id));
        set((state) => {
            state.lunchBagRecords = state.lunchBagRecords.filter(
                (r) => r.deduplicationKey !== key && !deletedIds.has(r.id),
            );
        });
    } catch (err) {
        console.error('Failed to retract auto-added lunch bag', err);
    }
};

// Read the deleted row from the database: snapshot check-ins can be undone
// before realtime has populated the local meal arrays.
const deleteMealAndLunchBags = async (
    set: (fn: (state: MealsState) => void) => void,
    get: () => MealsState,
    recordId: string,
    recordsKey: 'mealRecords' | 'extraMealRecords',
) => {
    const cached = get()[recordsKey].find((record) => record.id === recordId);
    const { data, error } = await createClient()
        .from('meal_attendance')
        .delete()
        .eq('id', recordId)
        .select()
        .maybeSingle();

    if (error) {
        console.error('Failed to delete meal record:', error);
        throw new Error('Unable to delete meal record');
    }

    const target = data ? mapMealRow(data) : cached;
    set((state) => {
        state[recordsKey] = state[recordsKey].filter((record) => record.id !== recordId);
    });
    if (!target) return;

    const serviceDate = target.servedOn || target.dateKey || pacificDateStringFrom(target.date);
    // A linked pickup can entitle both the recipient and the primary guest.
    const guestIds = new Set([target.guestId, target.pickedUpByGuestId]);
    for (const guestId of guestIds) {
        if (guestId) await retractLunchBagIfNoMealsLeft(set, guestId, serviceDate);
    }
};

export interface MealRecord {
    id: string;
    guestId: string;
    pickedUpByGuestId?: string | null;
    pickedUpByProxyId?: string | null;
    count: number;
    date: string;
    dateKey?: string;
    recordedAt?: string | null;
    servedOn?: string | null;
    createdAt?: string | null;
    type?: string | null;
    deduplicationKey?: string | null;
}

export interface FamilyMealRecord {
    id: string;
    familyId: string;
    primaryGuestId?: string | null;
    mealsPerMember: number;
    memberCountSnapshot: number;
    count: number;
    date: string;
    dateKey?: string;
    servedOn?: string | null;
    recordedAt?: string | null;
    notes?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    type?: string | null;
}

interface HolidayRecord {
    id: string;
    guestId: string;
    date: string;
    dateKey?: string;
    type: 'holiday';
}

interface HaircutRecord {
    id: string;
    guestId: string;
    date: string;
    dateKey?: string;
    type: 'haircut';
}

interface MealsState {
    mealRecords: MealRecord[]; // guest meals (default)
    rvMealRecords: MealRecord[];
    extraMealRecords: MealRecord[];
    dayWorkerMealRecords: MealRecord[];
    shelterMealRecords: MealRecord[];
    unitedEffortMealRecords: MealRecord[];
    lunchBagRecords: MealRecord[];
    familyMealRecords: FamilyMealRecord[];
    holidayRecords: HolidayRecord[];
    haircutRecords: HaircutRecord[];
    isLoaded: boolean;
    isLoading: boolean;
    lastLoadedAt?: string;
    /** The last windowed load failed, so missing records do not mean none were served. */
    loadFailed: boolean;
    /** Pacific date of the load cutoff. Later dates are complete; this date may be partial. */
    loadedSince: string | null;
    /** Dates fetched individually because the windowed load does not cover them. */
    loadedDates: string[];

    addMealRecord: (guestId: string, quantity?: number, pickedUpByGuestId?: string | null, serviceDate?: string) => Promise<MealRecord>;
    deleteMealRecord: (recordId: string) => Promise<void>;
    /**
     * Undo one snapshot tap against a shared guest-meal row. Returns true
     * when the row was found (quantity decremented in place); false when
     * the row holds no more than `quantity` (caller should take the full
     * delete path so lunch-bag retraction still runs) or the row is
     * unknown. Never throws for a missing row.
     */
    decrementMealRecord: (recordId: string, quantity: number) => Promise<boolean>;
    addRvMealRecord: (guestId: string, quantity?: number) => Promise<Partial<MealRecord>>;
    deleteRvMealRecord: (recordId: string) => Promise<void>;
    addExtraMealRecord: (guestId: string, quantity?: number) => Promise<Partial<MealRecord>>;
    deleteExtraMealRecord: (recordId: string) => Promise<void>;
    addBulkMealRecord: (mealType: string, quantity: number, label?: string, deduplicationKey?: string, date?: string, guestId?: string | null) => Promise<Partial<MealRecord>>;
    deleteBulkMealRecord: (recordId: string, mealType: string) => Promise<void>;
    addFamilyMealRecord: (familyId: string, mealsPerMember: number, memberCountSnapshot: number, serviceDate?: string, notes?: string | null) => Promise<FamilyMealRecord>;
    updateFamilyMealRecord: (recordId: string, updates: Partial<FamilyMealRecord>) => Promise<void>;
    deleteFamilyMealRecord: (recordId: string) => Promise<void>;
    addHolidayRecord: (guestId: string) => Promise<HolidayRecord | Partial<HolidayRecord>>;
    deleteHolidayRecord: (recordId: string) => Promise<void>;
    addHaircutRecord: (guestId: string) => Promise<HaircutRecord | Partial<HaircutRecord>>;
    deleteHaircutRecord: (recordId: string) => Promise<void>;

    // Updates
    updateMealRecord: (recordId: string, updates: Partial<MealRecord>) => Promise<void>;
    updateBulkMealRecord: (recordId: string, mealType: string, updates: Partial<MealRecord>) => Promise<void>;

    // Automation
    checkAndAddAutomaticMeals: () => Promise<void>;

    /** Returns today's base meal count, extra meal count, and total for a specific guest. */
    getTodayMealCountsForGuest: (guestId: string, serviceDate?: string) => { baseMeals: number; extraMeals: number; totalMeals: number };

    ensureLoaded: (options?: { force?: boolean; since?: string }) => Promise<void>;
    /** Load one service day in full, whatever its age. Rejects when the fetch fails. */
    loadDate: (serviceDate: string) => Promise<void>;
    loadFromSupabase: () => Promise<void>;
    clearMealRecords: () => void;
    // Getters for specific days are useful helpers
    getDetailsForDate: (dateStr: string) => {
        meals: MealRecord[];
        rv: MealRecord[];
        extras: MealRecord[];
        dayWorker: MealRecord[];
        shelter: MealRecord[];
        unitedEffort: MealRecord[];
        lunchBags: MealRecord[];
        familyMeals: FamilyMealRecord[];
    };
}

export const useMealsStore = create<MealsState>()(
    devtools(
        subscribeWithSelector(
            persist(
                immer((set, get) => ({
                    // State
                    mealRecords: [],
                    rvMealRecords: [],
                    extraMealRecords: [],
                    dayWorkerMealRecords: [],
                    shelterMealRecords: [],
                    unitedEffortMealRecords: [],
                    lunchBagRecords: [],
                    familyMealRecords: [],
                    holidayRecords: [],
                    haircutRecords: [],
                    isLoaded: false,
                    isLoading: false,
                    lastLoadedAt: undefined,
                    loadFailed: false,
                    loadedSince: null,
                    loadedDates: [],

                    // Helper: count today's meals for a guest
                    getTodayMealCountsForGuest: (guestId: string, serviceDate?: string) => {
                        const targetDate = serviceDate || todayPacificDateString();
                        const { mealRecords, extraMealRecords } = get();
                        const dateKey = (r: any) => r?.dateKey || pacificDateStringFrom(r.date);

                        let baseMeals = 0;
                        for (const r of mealRecords) {
                            if (r.guestId === guestId && dateKey(r) === targetDate) {
                                baseMeals += r.count || 1;
                            }
                        }

                        let extraMeals = 0;
                        for (const r of extraMealRecords) {
                            if (r.guestId === guestId && dateKey(r) === targetDate) {
                                extraMeals += r.count || 1;
                            }
                        }

                        return { baseMeals, extraMeals, totalMeals: baseMeals + extraMeals };
                    },

                    // Meal Actions
                    addMealRecord: async (guestId: string, quantity = 1, pickedUpByGuestId: string | null = null, serviceDate?: string) => {
                        if (!guestId) throw new Error('Guest ID is required');

                        const targetDate = serviceDate || todayPacificDateString();

                        // Enforce daily meal limit
                        const { baseMeals, totalMeals } = get().getTodayMealCountsForGuest(guestId, targetDate);
                        if (baseMeals + quantity > MAX_BASE_MEALS_PER_DAY) {
                            throw new Error(`Guest already has ${baseMeals} base meal${baseMeals !== 1 ? 's' : ''} today (max ${MAX_BASE_MEALS_PER_DAY})`);
                        }
                        if (totalMeals + quantity > MAX_TOTAL_MEALS_PER_DAY) {
                            throw new Error(`Guest already has ${totalMeals} total meal${totalMeals !== 1 ? 's' : ''} today (max ${MAX_TOTAL_MEALS_PER_DAY})`);
                        }

                        // Check for an existing guest-meal row on this date (DB has a unique
                        // index on (guest_id, served_on) WHERE meal_type='guest').  If a row
                        // already exists, increment its quantity instead of inserting a
                        // duplicate that would violate the constraint.
                        const dateKey = (r: MealRecord) => r?.dateKey || pacificDateStringFrom(r.date);
                        const existing = get().mealRecords.find(
                            (r) => r.guestId === guestId && dateKey(r) === targetDate
                        );

                        const supabase = createClient();

                        if (existing) {
                            const newQuantity = (existing.count || 1) + quantity;
                            const { data, error } = await supabase
                                .from('meal_attendance')
                                .update({ quantity: newQuantity })
                                .eq('id', existing.id)
                                .select()
                                .single();

                            if (error) {
                                console.error('Failed to update meal record in Supabase:', error);
                                throw friendlyMealError(error, 'Unable to save meal record');
                            }

                            const mapped = mapMealRow(data);
                            set((state) => {
                                const idx = state.mealRecords.findIndex((r) => r.id === existing.id);
                                if (idx !== -1) {
                                    state.mealRecords[idx] = mapped;
                                }
                            });

                            // One lunch bag per person per day. Attempt the guest's own bag
                            // again here rather than assuming the first meal created it:
                            // the first meal may have been an extra, or recorded on another
                            // device/import that skipped the bag, which is what made lunch
                            // bag totals drift below the number of guests served. The dedup
                            // key keeps this to at most one bag per guest per day.
                            if (await shouldAutoAddLunchBagsForDate(targetDate)) {
                                await autoAddLunchBag(get, guestId, targetDate);
                                if (pickedUpByGuestId && pickedUpByGuestId !== guestId) {
                                    await autoAddLunchBag(get, pickedUpByGuestId, targetDate, 'Auto-added for proxy pickup');
                                }
                            }

                            return mapped;
                        }

                        const payload: any = {
                            guest_id: guestId,
                            quantity,
                            served_on: targetDate,
                            recorded_at: new Date().toISOString(),
                            picked_up_by_guest_id: pickedUpByGuestId || null,
                        };

                        const { data, error } = await supabase
                            .from('meal_attendance')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            // Unique violation: another device already recorded this
                            // guest's first meal today. Recover by incrementing the
                            // authoritative row instead of surfacing a hard failure.
                            if (error.code === '23505') {
                                const { data: existingRow, error: fetchError } = await supabase
                                    .from('meal_attendance')
                                    .select()
                                    .eq('guest_id', guestId)
                                    .eq('served_on', targetDate)
                                    .eq('meal_type', 'guest')
                                    .maybeSingle();

                                if (!fetchError && existingRow) {
                                    const existingQuantity = existingRow.quantity || 1;
                                    if (existingQuantity + quantity > MAX_BASE_MEALS_PER_DAY) {
                                        throw new Error(`Guest already has ${existingQuantity} base meal${existingQuantity !== 1 ? 's' : ''} today (max ${MAX_BASE_MEALS_PER_DAY})`);
                                    }

                                    const { data: updated, error: updateError } = await supabase
                                        .from('meal_attendance')
                                        .update({ quantity: existingQuantity + quantity })
                                        .eq('id', existingRow.id)
                                        .select()
                                        .single();

                                    if (!updateError && updated) {
                                        const recovered = mapMealRow(updated);
                                        set((state) => {
                                            const idx = state.mealRecords.findIndex((r) => r.id === recovered.id);
                                            if (idx !== -1) state.mealRecords[idx] = recovered;
                                            else state.mealRecords.push(recovered);
                                        });
                                        // Still attempt the guest's bag: the other device may
                                        // have recorded the meal without one (e.g. it came in
                                        // as an extra). Dedup key prevents double-bagging.
                                        // The picker earns a bag too — same key as their
                                        // normal bag, so a race never costs them a bag.
                                        if (await shouldAutoAddLunchBagsForDate(targetDate)) {
                                            await autoAddLunchBag(get, guestId, targetDate);
                                            if (pickedUpByGuestId && pickedUpByGuestId !== guestId) {
                                                await autoAddLunchBag(get, pickedUpByGuestId, targetDate, 'Auto-added for proxy pickup');
                                            }
                                        }
                                        return recovered;
                                    }
                                }
                            }
                            console.error('Failed to add meal record to Supabase:', error);
                            throw friendlyMealError(error, 'Unable to save meal record');
                        }

                        const mapped = mapMealRow(data);
                        set((state) => {
                            state.mealRecords = state.mealRecords.filter((record) => record.id !== mapped.id);
                            state.mealRecords.push(mapped);
                        });

                        if (await shouldAutoAddLunchBagsForDate(targetDate)) {
                            await autoAddLunchBag(get, guestId, targetDate);
                            // Proxy picker gets their own single bag for the day — same
                            // key as their normal bag, so they never end up with two.
                            if (pickedUpByGuestId && pickedUpByGuestId !== guestId) {
                                await autoAddLunchBag(get, pickedUpByGuestId, targetDate, 'Auto-added for proxy pickup');
                            }
                        }

                        return mapped;
                    },

                    deleteMealRecord: (recordId: string) =>
                        deleteMealAndLunchBags(set, get, recordId, 'mealRecords'),

                    decrementMealRecord: async (recordId: string, quantity: number) => {
                        if (!recordId || !(quantity > 0)) return false;
                        const supabase = createClient();
                        const { data: row, error } = await supabase
                            .from('meal_attendance')
                            .select()
                            .eq('id', recordId)
                            .maybeSingle();

                        if (error) {
                            console.error('Failed to read meal record for undo:', error);
                            throw new Error('Unable to undo meal');
                        }
                        if (!row || (row as any).meal_type !== 'guest') return false;
                        const currentQuantity = (row as any).quantity || 1;
                        if (currentQuantity <= quantity) return false;

                        const { data: updated, error: updateError } = await supabase
                            .from('meal_attendance')
                            .update({ quantity: currentQuantity - quantity })
                            .eq('id', recordId)
                            .select()
                            .single();

                        if (updateError || !updated) {
                            console.error('Failed to decrement meal record:', updateError);
                            throw new Error('Unable to undo meal');
                        }

                        const next = mapMealRow(updated);
                        set((state) => {
                            const idx = state.mealRecords.findIndex((r) => r.id === recordId);
                            if (idx !== -1) state.mealRecords[idx] = next;
                            else state.mealRecords.push(next);
                        });
                        return true;
                    },

                    // RV Meal Actions
                    addRvMealRecord: async (guestId: string, quantity = 1) => {
                        // For RV meals, we might use a dummy/system guestId if it's not a registered guest,
                        // but usually it's tied to an internal ID or just a count. 
                        // If we are just tracking "100 meals delivered", we might not need a specific guestId if the DB allows nullable.
                        // However, the schema implies guest_id is a foreign key. 
                        // If the backend requires a guestId, we assume one is provided.

                        const supabase = createClient();
                        const todayStr = todayPacificDateString();

                        const payload = {
                            guest_id: guestId,
                            quantity,
                            served_on: todayStr,
                            meal_type: 'rv',
                            recorded_at: new Date().toISOString(),
                        };

                        const { data, error } = await supabase
                            .from('meal_attendance')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add RV meal record:', error);
                            // Fallback for optimistic UI or error handling
                            throw new Error('Unable to save RV meal record');
                        }

                        const mapped = mapMealRow(data);
                        set((state) => {
                            state.rvMealRecords.push(mapped);
                        });
                        return mapped;
                    },

                    deleteRvMealRecord: async (recordId: string) => {
                        const { rvMealRecords } = get();
                        // Optimistic update
                        set((state) => {
                            state.rvMealRecords = state.rvMealRecords.filter(r => r.id !== recordId);
                        });

                        const supabase = createClient();
                        const { error } = await supabase.from('meal_attendance').delete().eq('id', recordId);
                        if (error) {
                            console.error('Failed to delete RV meal record:', error);
                            // Revert if needed, but for now we trust optimistic
                        }
                    },

                    // Extra Meal Actions
                    addExtraMealRecord: async (guestId: string, quantity = 1) => {
                        const todayStr = todayPacificDateString();

                        // Enforce daily meal limit
                        const { extraMeals, totalMeals } = get().getTodayMealCountsForGuest(guestId, todayStr);
                        if (extraMeals + quantity > MAX_EXTRA_MEALS_PER_DAY) {
                            throw new Error(`Guest already has ${extraMeals} extra meal${extraMeals !== 1 ? 's' : ''} today (max ${MAX_EXTRA_MEALS_PER_DAY})`);
                        }
                        if (totalMeals + quantity > MAX_TOTAL_MEALS_PER_DAY) {
                            throw new Error(`Guest has reached the daily meal limit of ${MAX_TOTAL_MEALS_PER_DAY}`);
                        }

                        const supabase = createClient();

                        const payload = {
                            guest_id: guestId,
                            quantity,
                            served_on: todayStr,
                            meal_type: 'extra',
                            recorded_at: new Date().toISOString(),
                        };

                        const { data, error } = await supabase
                            .from('meal_attendance')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add Extra meal record:', error);
                            throw friendlyMealError(error, 'Unable to save Extra meal record');
                        }

                        const mapped = mapMealRow(data);
                        set((state) => {
                            state.extraMealRecords = state.extraMealRecords.filter((record) => record.id !== mapped.id);
                            state.extraMealRecords.push(mapped);
                        });

                        // A guest whose only meal today is an extra still gets their one
                        // lunch bag. Previously this path skipped bags entirely, so those
                        // guests were counted in "guests served" but never in lunch bags.
                        if (await shouldAutoAddLunchBagsForDate(todayStr)) {
                            await autoAddLunchBag(get, guestId, todayStr);
                        }

                        return mapped;
                    },

                    deleteExtraMealRecord: (recordId: string) =>
                        deleteMealAndLunchBags(set, get, recordId, 'extraMealRecords'),

                    // Bulk Meal Actions (Day Worker, Shelter, Lunch Bags, United Effort)
                    addBulkMealRecord: async (mealType: string, quantity: number, label?: string, deduplicationKey?: string, date?: string, guestId?: string | null) => {
                        const supabase = createClient();
                        const targetDate = date || todayPacificDateString();

                        // Bulk entries have no specific guest (null guest_id); auto-added
                        // lunch bags pass the guest so the assignment is attributable.
                        const payload = {
                            guest_id: guestId ?? null,
                            quantity,
                            served_on: targetDate,
                            meal_type: mealType,
                            recorded_at: new Date().toISOString(),
                            notes: label || null,
                            deduplication_key: deduplicationKey || null,
                        };

                        const { data, error } = await supabase
                            .from('meal_attendance')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            // If unique violation (duplicate key), just ignore/return null (idempotent)
                            if (error.code === '23505') {
                                console.log(`Skipping duplicate ${mealType} meal (deduplication key collision)`);
                                return {};
                            }
                            console.error(`Failed to add ${mealType} meal record:`, error);
                            throw new Error(`Unable to save ${mealType} meal record`);
                        }

                        const mapped = mapMealRow(data);
                        set((state) => {
                            // Push to appropriate array based on type
                            switch (mealType) {
                                case 'rv':
                                    state.rvMealRecords.push(mapped);
                                    break;
                                case 'day_worker':
                                    state.dayWorkerMealRecords.push(mapped);
                                    break;
                                case 'shelter':
                                    state.shelterMealRecords.push(mapped);
                                    break;
                                case 'lunch_bag':
                                    state.lunchBagRecords.push(mapped);
                                    break;
                                case 'united_effort':
                                    state.unitedEffortMealRecords.push(mapped);
                                    break;
                                default:
                                    state.extraMealRecords.push(mapped);
                            }
                        });
                        return mapped;
                    },

                    deleteBulkMealRecord: async (recordId: string, mealType: string) => {
                        set((state) => {
                            switch (mealType) {
                                case 'rv':
                                    state.rvMealRecords = state.rvMealRecords.filter(r => r.id !== recordId);
                                    break;
                                case 'day_worker':
                                    state.dayWorkerMealRecords = state.dayWorkerMealRecords.filter(r => r.id !== recordId);
                                    break;
                                case 'shelter':
                                    state.shelterMealRecords = state.shelterMealRecords.filter(r => r.id !== recordId);
                                    break;
                                case 'lunch_bag':
                                    state.lunchBagRecords = state.lunchBagRecords.filter(r => r.id !== recordId);
                                    break;
                                case 'united_effort':
                                    state.unitedEffortMealRecords = state.unitedEffortMealRecords.filter(r => r.id !== recordId);
                                    break;
                            }
                        });
                        const supabase = createClient();
                        const { error } = await supabase.from('meal_attendance').delete().eq('id', recordId);
                        if (error) {
                            console.error(`Failed to delete ${mealType} meal record:`, error);
                        }
                    },

                    addFamilyMealRecord: async (familyId, mealsPerMember, memberCountSnapshot, serviceDate, notes = null) => {
                        if (!familyId) throw new Error('Family ID is required');
                        if (mealsPerMember <= 0) throw new Error('Meals per member must be at least 1');
                        if (memberCountSnapshot <= 0) throw new Error('Family must have at least one member');

                        const targetDate = serviceDate || todayPacificDateString();
                        const supabase = createClient();
                        const payload = {
                            family_id: familyId,
                            meals_per_member: mealsPerMember,
                            member_count_snapshot: memberCountSnapshot,
                            served_on: targetDate,
                            recorded_at: new Date().toISOString(),
                            notes,
                        };

                        const { data, error } = await supabase
                            .from('family_meal_distributions')
                            .upsert(payload, { onConflict: 'family_id,served_on' })
                            .select('id,family_id,meals_per_member,member_count_snapshot,total_meals,served_on,recorded_at,notes,created_at,updated_at,guest_families(primary_guest_id)')
                            .single();

                        if (error) {
                            console.error('Failed to save family meal record:', error);
                            throw new Error('Unable to save family meal record');
                        }

                        const mapped = mapFamilyMealRow(data);
                        set((state) => {
                            state.familyMealRecords = [
                                mapped as any,
                                ...state.familyMealRecords.filter((r) => r.id !== mapped.id && !(r.familyId === familyId && (r.dateKey || pacificDateStringFrom(r.date)) === targetDate)),
                            ];
                        });
                        return mapped as FamilyMealRecord;
                    },

                    updateFamilyMealRecord: async (recordId, updates) => {
                        const supabase = createClient();
                        const payload: any = {};
                        if (updates.mealsPerMember !== undefined) payload.meals_per_member = updates.mealsPerMember;
                        if (updates.memberCountSnapshot !== undefined) payload.member_count_snapshot = updates.memberCountSnapshot;
                        if (updates.notes !== undefined) payload.notes = updates.notes;

                        const { data, error } = await supabase
                            .from('family_meal_distributions')
                            .update(payload)
                            .eq('id', recordId)
                            .select('id,family_id,meals_per_member,member_count_snapshot,total_meals,served_on,recorded_at,notes,created_at,updated_at,guest_families(primary_guest_id)')
                            .single();

                        if (error) {
                            console.error('Failed to update family meal record:', error);
                            throw new Error('Unable to update family meal record');
                        }

                        const mapped = mapFamilyMealRow(data);
                        set((state) => {
                            state.familyMealRecords = [mapped as any, ...state.familyMealRecords.filter((r) => r.id !== recordId)];
                        });
                    },

                    deleteFamilyMealRecord: async (recordId) => {
                        const target = get().familyMealRecords.find((r) => r.id === recordId);
                        set((state) => {
                            state.familyMealRecords = state.familyMealRecords.filter((r) => r.id !== recordId);
                        });
                        const supabase = createClient();
                        const { error } = await supabase.from('family_meal_distributions').delete().eq('id', recordId);
                        if (error) {
                            if (target) {
                                set((state) => {
                                    if (!state.familyMealRecords.some((r) => r.id === recordId)) {
                                        state.familyMealRecords.push(target);
                                    }
                                });
                            }
                            console.error('Failed to delete family meal record:', error);
                            throw new Error('Unable to delete family meal record');
                        }
                    },

                    // Holiday Records
                    addHolidayRecord: async (guestId: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        const todayStr = todayPacificDateString();
                        const supabase = createClient();

                        const payload = {
                            guest_id: guestId,
                            served_at: new Date().toISOString(),
                        };

                        const { data, error } = await supabase
                            .from('holiday_visits')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add holiday record to Supabase:', error);
                            throw new Error('Unable to save holiday record');
                        }

                        const mapped = mapHolidayRow(data);
                        set((state) => {
                            state.holidayRecords.push(mapped as any);
                        });
                        return mapped as HolidayRecord;
                    },

                    deleteHolidayRecord: async (recordId: string) => {
                        const { holidayRecords } = get();
                        const target = holidayRecords.find((r) => r.id === recordId);

                        set((state) => {
                            state.holidayRecords = state.holidayRecords.filter(
                                (r) => r.id !== recordId
                            );
                        });

                        const supabase = createClient();
                        if (target) {
                            const { error } = await supabase
                                .from('holiday_visits')
                                .delete()
                                .eq('id', recordId);

                            if (error) {
                                console.error('Failed to delete holiday record from Supabase:', error);
                            }
                        }
                    },

                    // Haircut Records
                    addHaircutRecord: async (guestId: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        const todayStr = todayPacificDateString();
                        const supabase = createClient();

                        const payload = {
                            guest_id: guestId,
                            served_at: new Date().toISOString(),
                        };

                        const { data, error } = await supabase
                            .from('haircut_visits')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add haircut record to Supabase:', error);
                            throw new Error('Unable to save haircut record');
                        }

                        const mapped = mapHaircutRow(data);
                        set((state) => {
                            state.haircutRecords.push(mapped as any);
                        });
                        return mapped as HaircutRecord;
                    },

                    deleteHaircutRecord: async (recordId: string) => {
                        const { haircutRecords } = get();
                        const target = haircutRecords.find((r) => r.id === recordId);

                        set((state) => {
                            state.haircutRecords = state.haircutRecords.filter(
                                (r) => r.id !== recordId
                            );
                        });

                        const supabase = createClient();
                        if (target) {
                            const { error } = await supabase
                                .from('haircut_visits')
                                .delete()
                                .eq('id', recordId);

                            if (error) {
                                console.error('Failed to delete haircut record from Supabase:', error);
                            }
                        }
                    },

                    // Updates
                    updateMealRecord: async (recordId: string, updates: Partial<MealRecord>) => {
                        const previous = get().mealRecords.find(r => r.id === recordId);
                        set((state) => {
                            const idx = state.mealRecords.findIndex(r => r.id === recordId);
                            if (idx !== -1) {
                                state.mealRecords[idx] = { ...state.mealRecords[idx], ...updates };
                            }
                        });
                        const supabase = createClient();
                        const { error } = await supabase.from('meal_attendance').update({
                            quantity: updates.count,
                            notes: (updates as any).notes // cast to any if notes not in MealRecord interface
                        }).eq('id', recordId);
                        if (error) {
                            // Revert the optimistic update so local state can't drift
                            // from the DB (e.g. when the daily-limit trigger rejects).
                            if (previous) {
                                set((state) => {
                                    const idx = state.mealRecords.findIndex(r => r.id === recordId);
                                    if (idx !== -1) state.mealRecords[idx] = previous;
                                });
                            }
                            console.error('Failed to update meal record:', error);
                            throw friendlyMealError(error, 'Unable to update meal record');
                        }
                    },

                    updateBulkMealRecord: async (recordId: string, mealType: string, updates: Partial<MealRecord>) => {
                        set((state) => {
                            let list: MealRecord[] | undefined;
                            switch (mealType) {
                                case 'rv': list = state.rvMealRecords; break;
                                case 'day_worker': list = state.dayWorkerMealRecords; break;
                                case 'shelter': list = state.shelterMealRecords; break;
                                case 'lunch_bag': list = state.lunchBagRecords; break;
                                case 'united_effort': list = state.unitedEffortMealRecords; break;
                                default: list = state.extraMealRecords;
                            }

                            if (list) {
                                const idx = list.findIndex(r => r.id === recordId);
                                if (idx !== -1) {
                                    list[idx] = { ...list[idx], ...updates };
                                }
                            }
                        });

                        const supabase = createClient();
                        const { error } = await supabase.from('meal_attendance').update({
                            quantity: updates.count
                        }).eq('id', recordId);
                        if (error) {
                            console.error(`Failed to update ${mealType} meal record:`, error);
                        }
                    },

                    // Automation
                    checkAndAddAutomaticMeals: async () => {
                        const todayStr = todayPacificDateString();
                        const dateParts = parsePacificDateParts(todayStr);
                        const dayOfWeek = dateParts?.dayOfWeek;
                        const automaticSupportMealsEnabled = await resolveAutoMealAdditionsEnabled();
                        await get().ensureLoaded();
                        const { rvMealRecords, dayWorkerMealRecords, lunchBagRecords, addBulkMealRecord } = get();

                        const dateKey = (r: MealRecord) => r?.dateKey || pacificDateStringFrom(r.date);
                        const todaysRv = rvMealRecords.filter(r => dateKey(r) === todayStr);
                        const todaysDayWorker = dayWorkerMealRecords.filter(r => dateKey(r) === todayStr);
                        const todaysLunchBags = lunchBagRecords.filter(r => dateKey(r) === todayStr);

                        // Schedule Logic (from older app's automaticMealEntries.js)
                        // Mon (1): 100 RV, 50 Day Worker
                        // Wed (3): RV distribution removed — no longer distributed on Wednesdays
                        // Thu (4): 100 RV
                        // Sat (6): 100 Lunch Bags, 100 RV

                        if (dayOfWeek === 1) { // Mon
                            if (automaticSupportMealsEnabled && todaysRv.length === 0) {
                                await addBulkMealRecord('rv', 100, 'Automatic Entry (Mon)', `rv_${todayStr}`);
                            }
                            if (automaticSupportMealsEnabled && todaysDayWorker.length === 0) {
                                await addBulkMealRecord('day_worker', 50, 'Automatic Entry (Mon)', `day_worker_${todayStr}`);
                            }
                        } else if (dayOfWeek === 4) { // Thu
                            if (automaticSupportMealsEnabled && todaysRv.length === 0) {
                                await addBulkMealRecord('rv', 100, 'Automatic Entry (Thu)', `rv_${todayStr}`);
                            }
                        } else if (dayOfWeek === 6) { // Sat
                            if (automaticSupportMealsEnabled && todaysLunchBags.length === 0) {
                                await addBulkMealRecord('lunch_bag', 100, 'Automatic Entry (Sat)', `lunch_bag_${todayStr}`);
                            }
                            if (automaticSupportMealsEnabled && todaysRv.length === 0) {
                                await addBulkMealRecord('rv', 100, 'Automatic Entry (Sat)', `rv_${todayStr}`);
                            }
                        }
                    },

                    // Load from Supabase
                    ensureLoaded: async ({ force = false, since }: { force?: boolean; since?: string } = {}) => {
                        if (!force && get().isLoaded) return;
                        if (get().isLoading) {
                            if (!force) return;
                            while (get().isLoading) {
                                await new Promise((resolve) => setTimeout(resolve, 25));
                            }
                        }

                        set((state) => {
                            state.isLoading = true;
                        });

                        try {
                            const effectiveSince = since || getOperationalSince();
                            // Use cached queries to prevent duplicate fetches in parallel loads
                            const [mealRows, familyMealRows, holidayRows, haircutRows] = await Promise.all([
                                getCachedMealRecords({ since: effectiveSince, pageSize: 500 }),
                                getCachedFamilyMealRecords({ since: effectiveSince, pageSize: 500 }),
                                getCachedHolidayRecords({ since: effectiveSince, pageSize: 500 }),
                                getCachedHaircutRecords({ since: effectiveSince, pageSize: 500 }),
                            ]);

                            set((state) => {
                                Object.assign(state, bucketMealRecords((mealRows || []) as MealRecord[]));
                                state.familyMealRecords = (familyMealRows || []) as any;

                                state.holidayRecords = (holidayRows || []) as any;
                                state.haircutRecords = (haircutRows || []) as any;
                                state.isLoaded = true;
                                state.loadFailed = false;
                                state.loadedSince = pacificDateStringFrom(effectiveSince);
                                // This load replaced every record, including days fetched on their own.
                                state.loadedDates = [];
                                state.lastLoadedAt = new Date().toISOString();
                            });
                        } catch (error) {
                            console.error('Failed to load meal records from Supabase:', error);
                            set((state) => {
                                state.loadFailed = true;
                            });
                        } finally {
                            set((state) => {
                                state.isLoading = false;
                            });
                        }
                    },

                    loadDate: async (serviceDate: string) => {
                        const before = get();
                        const [mealRows, familyMealRows] = await Promise.all([
                            getCachedMealRecords({ servedOn: serviceDate, pageSize: 500 }),
                            getCachedFamilyMealRecords({ servedOn: serviceDate, pageSize: 500 }),
                        ]);

                        const current = get();
                        const loaded = bucketMealRecords((mealRows || []) as MealRecord[]);
                        const buckets = Object.keys(loaded) as (keyof typeof loaded)[];

                        set((state) => {
                            for (const key of buckets) {
                                state[key] = mergeDayRecords<MealRecord>(serviceDate, loaded[key], before[key], current[key]);
                            }
                            state.familyMealRecords = mergeDayRecords(
                                serviceDate,
                                (familyMealRows || []) as FamilyMealRecord[],
                                before.familyMealRecords,
                                current.familyMealRecords,
                            );
                            if (!state.loadedDates.includes(serviceDate)) state.loadedDates.push(serviceDate);
                        });
                    },

                    loadFromSupabase: async () => {
                        await get().ensureLoaded({ force: true });
                    },

                    clearMealRecords: () => {
                        set((state) => {
                            state.mealRecords = [];
                            state.rvMealRecords = [];
                            state.extraMealRecords = [];
                            state.familyMealRecords = [];
                            state.holidayRecords = [];
                            state.haircutRecords = [];
                        });
                    },

                    // Selectors
                    getDetailsForDate: (dateStr: string) => {
                        const {
                            mealRecords, rvMealRecords, extraMealRecords,
                            dayWorkerMealRecords, shelterMealRecords,
                            unitedEffortMealRecords, lunchBagRecords, familyMealRecords
                        } = get();

                        const check = (r: { date: string; dateKey?: string }) => (r.dateKey || pacificDateStringFrom(r.date)) === dateStr;

                        return {
                            meals: mealRecords.filter(check),
                            rv: rvMealRecords.filter(check),
                            extras: extraMealRecords.filter(check),
                            dayWorker: dayWorkerMealRecords.filter(check),
                            shelter: shelterMealRecords.filter(check),
                            unitedEffort: unitedEffortMealRecords.filter(check),
                            lunchBags: lunchBagRecords.filter(check),
                            familyMeals: familyMealRecords.filter(check),
                        };
                    },
                })),
                {
                    name: 'hopes-corner-meals',
                    partialize: () => ({}),
                }
            )
        ),
        { name: 'MealsStore' }
    )
);
