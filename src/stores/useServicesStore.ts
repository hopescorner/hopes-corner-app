import { create } from 'zustand';
import { persist, devtools, subscribeWithSelector } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { createClient } from '@/lib/supabase/client';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';
import { useGuestsStore } from '@/stores/useGuestsStore';
import {
    getCachedShowerRecords,
    getCachedLaundryRecords,
    getCachedBicycleRecords,
} from '@/lib/supabase/cachedQueries';
import {
    mapShowerRow,
    mapLaundryRow,
    mapBicycleRow,
    mapHaircutRow,
    mapHolidayRow,
    mapShowerStatusToDb,
    mapShowerStatusToApp,
    type ShowerDbRow,
    type LaundryDbRow,
    type ShowerAppStatus,
    type MappedShowerRecord,
    type MappedLaundryRecord,
} from '@/lib/utils/mappers';
import { todayPacificDateString, pacificDateStringFrom, weekStartPacificDateString, nextWeekStartPacificDateString } from '@/lib/utils/date';
import { isHaircutActiveStatus, normalizeHaircutSlotTime } from '@/lib/utils/haircutSlots';
import { MAX_GUESTS_PER_LAUNDRY_SLOT, LAUNDRY_SLOT_OCCUPYING_STATUSES, MAX_LAUNDRY_LOADS_PER_WEEK, LAUNDRY_WEEKLY_COUNT_STATUSES, LAUNDRY_WEEKLY_VOID_STATUSES } from '@/lib/constants/constants';
import { mergeDayRecords, mergeRefreshedRecords } from '@/lib/utils/mergeRefreshedRecords';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import type { HaircutStatusEnum } from '@/types/database';

const OPERATIONAL_WINDOW_DAYS = 45;

const getOperationalSince = () => {
    const d = new Date();
    d.setDate(d.getDate() - OPERATIONAL_WINDOW_DAYS);
    return d.toISOString();
};

const fetchMissingGuests = (...rowGroups: (any[] | null | undefined)[]) => {
    const guestStore = useGuestsStore.getState();
    const loadedGuestIds = new Set(guestStore.guests.map(g => g.id));
    const missingGuestIds = new Set<string>();
    for (const row of rowGroups.flatMap((rows) => rows || [])) {
        if (row?.guestId && !loadedGuestIds.has(row.guestId)) missingGuestIds.add(row.guestId);
    }
    Promise.all(Array.from(missingGuestIds, id => guestStore.fetchGuestById(id))).catch(err => {
        console.error('Failed to fetch missing guests:', err);
    });
};

// Client-side blocked-slot guard (defense in depth: the database triggers
// and the shower RPC are authoritative, but failing fast here avoids a
// wasted write and gives an instant, specific message).
const throwIfSlotBlocked = (serviceType: 'shower' | 'laundry', slot: string | null | undefined, date: string) => {
    if (!slot) return;
    if (useBlockedSlotsStore.getState().isSlotBlocked(serviceType, slot, date)) {
        throw new Error(`This ${serviceType} slot is blocked for ${date}. Please choose another time.`);
    }
};

// Surface machine-readable DB rejections (SLOT_BLOCKED sentinel, ban guard)
// as human-readable errors instead of generic save failures.
const friendlyServiceError = (message: string, fallback: string) => {
    if (message.includes('SLOT_BLOCKED')) {
        const detail = message.split('SLOT_BLOCKED:')[1]?.trim();
        return new Error(detail ? `${detail}. Please choose another time.` : 'This slot is blocked. Please choose another time.');
    }
    if (message.toLowerCase().includes('shelter guest') || message.toLowerCase().includes('provided at shelter')) {
        return new Error('Shower and laundry services provided at shelter.');
    }
    if (message.includes('banned from')) return new Error(message.split(' using ')[0]);
    return new Error(fallback);
};

const SHELTER_GUEST_SERVICE_MESSAGE = 'Shower and laundry services provided at shelter.';

const throwIfShelterGuest = (guestId: string) => {
    const guest = useGuestsStore.getState().guests.find((candidate) => candidate.id === guestId);
    if (guest && ((guest as any).shelter_guest || guest.shelterGuest)) {
        throw new Error(SHELTER_GUEST_SERVICE_MESSAGE);
    }
};

export type ShowerRecord = MappedShowerRecord;

export interface LaundryRecord extends MappedLaundryRecord {
    washType?: string; // App-side compatibility
}

export interface LaundryWeeklyUsage {
    /** Total loads (onsite + offsite, non-void) the guest already has for the week. */
    count: number;
    /** Configured per-week cap. */
    max: number;
    /** Loads the guest can still be assigned this week (max - count, floored at 0). */
    remaining: number;
    /** True when count >= max — UI should block further assignments. */
    limitReached: boolean;
    /** Pacific date string (YYYY-MM-DD) for the Monday that starts the week. */
    weekStart: string;
    /** Pacific date string (YYYY-MM-DD) for the Monday that starts the next week. */
    nextWeekStart: string;
}

interface BicycleRecord {
    id: string;
    guestId: string;
    date: string;
    dateKey?: string;
    type: string;
    repairType: string;
    repairTypes: string[];
    completedRepairs: string[];
    notes?: string;
    status: string;
    priority: number;
    doneAt?: string | null;
    lastUpdated?: string;
    returnedAt?: string | null;
    createdAt?: string;
}

export interface HaircutRecord {
    id: string;
    guestId: string;
    date: string;
    dateKey?: string;
    serviceDate?: string;
    slotTime?: string;
    stylistName?: string;
    status: HaircutStatusEnum | string;
    notes?: string;
    photoWaiverSignedAt?: string | null;
    beforePhotoCaptured?: boolean;
    afterPhotoCaptured?: boolean;
    type: string;
    createdAt?: string;
    updatedAt?: string;
}

export interface HaircutRecordOptions {
    serviceDate?: string;
    slotTime?: string;
    stylistName?: string;
    status?: HaircutStatusEnum;
    notes?: string;
}

interface HolidayRecord {
    id: string;
    guestId: string;
    date: string;
    dateKey?: string;
    type: string;
    createdAt?: string;
}

interface ServicesState {
    showerRecords: ShowerRecord[];
    laundryRecords: LaundryRecord[];
    bicycleRecords: BicycleRecord[];
    haircutRecords: HaircutRecord[];
    holidayRecords: HolidayRecord[];
    isLoaded: boolean;
    isLoading: boolean;
    lastLoadedAt?: string;
    loadError: string | null;
    /** Pacific date of the load cutoff. Later dates are complete; this date may be partial. */
    loadedSince: string | null;
    /** Dates fetched individually because the windowed load does not cover them. */
    loadedDates: string[];

    addShowerRecord: (guestId: string, time?: string, serviceDate?: string, initialStatus?: 'booked' | 'done') => Promise<ShowerRecord | Partial<ShowerRecord>>;
    addShowerWaitlist: (guestId: string, serviceDate?: string) => Promise<ShowerRecord | Partial<ShowerRecord>>;
    deleteShowerRecord: (recordId: string) => Promise<void>;
    addLaundryRecord: (guestId: string, washType: string, slotLabel?: string, bagNumber?: string, serviceDate?: string, initialStatus?: string) => Promise<LaundryRecord | Partial<LaundryRecord>>;
    addLaundryWaitlist: (guestId: string, washType?: string, serviceDate?: string) => Promise<LaundryRecord | Partial<LaundryRecord>>;
    deleteLaundryRecord: (recordId: string) => Promise<void>;
    updateLaundryStatus: (recordId: string, status: string) => Promise<boolean>;
    updateLaundryBagNumber: (recordId: string, bagNumber: string) => Promise<boolean>;
    updateShowerStatus: (recordId: string, status: string) => Promise<boolean>;
    cancelMultipleShowers: (recordIds: string[]) => Promise<boolean>;
    cancelMultipleLaundry: (recordIds: string[]) => Promise<boolean>;
    addBicycleRecord: (guestId: string, repairOptions?: any) => Promise<BicycleRecord | Partial<BicycleRecord>>;
    updateBicycleRecord: (recordId: string, updates: Partial<BicycleRecord>) => Promise<void>;
    deleteBicycleRecord: (recordId: string) => Promise<void>;
    addHaircutRecord: (guestId: string, options?: HaircutRecordOptions) => Promise<HaircutRecord | Partial<HaircutRecord>>;
    updateHaircutStatus: (recordId: string, status: HaircutStatusEnum | string) => Promise<boolean>;
    moveHaircutSlot: (
        recordId: string,
        options: {
            slotTime?: string | null;
            stylistName?: string | null;
            allowSwap?: boolean;
            nextStatus?: HaircutStatusEnum | null;
        }
    ) => Promise<HaircutRecord[]>;
    updateHaircutNotes: (recordId: string, notes: string) => Promise<boolean>;
    cancelMultipleHaircuts: (recordIds: string[]) => Promise<boolean>;
    patchHaircutMediaFlags: (
        recordId: string,
        flags: {
            photoWaiverSignedAt?: string | null;
            beforePhotoCaptured?: boolean;
            afterPhotoCaptured?: boolean;
        }
    ) => void;
    deleteHaircutRecord: (recordId: string) => Promise<void>;
    addHolidayRecord: (guestId: string) => Promise<HolidayRecord | Partial<HolidayRecord>>;
    deleteHolidayRecord: (recordId: string) => Promise<void>;
    ensureLoaded: (options?: { force?: boolean; since?: string }) => Promise<void>;
    loadFromSupabase: () => Promise<void>;
    /** Load one day of showers, laundry and bicycle repairs, whatever its age. Rejects when the fetch fails. */
    loadDate: (serviceDate: string) => Promise<void>;
    clearServiceRecords: () => void;
    getTodayShowers: () => ShowerRecord[];
    getTodayLaundry: () => LaundryRecord[];
    getTodayOnsiteLaundry: () => LaundryRecord[];
    getTodayOffsiteLaundry: () => LaundryRecord[];
    /** Returns the guest's weekly laundry load usage for the week containing the given date (defaults to today). */
    getLaundryWeeklyUsage: (guestId: string, dateLike?: string | Date) => LaundryWeeklyUsage;
    getActiveBicycles: () => BicycleRecord[];
    getTodayBicycles: () => BicycleRecord[];
}

export const useServicesStore = create<ServicesState>()(
    devtools(
        subscribeWithSelector(
            persist(
                immer((set, get) => ({
                    // State
                    showerRecords: [],
                    laundryRecords: [],
                    bicycleRecords: [],
                    haircutRecords: [],
                    holidayRecords: [],
                    isLoaded: false,
                    isLoading: false,
                    lastLoadedAt: undefined,
                    loadError: null,
                    loadedSince: null,
                    loadedDates: [],

                    // Shower Actions
                    addShowerRecord: async (guestId: string, time: string | null = null, serviceDate?: string, initialStatus: 'booked' | 'done' = 'booked') => {
                        if (!guestId) throw new Error('Guest ID is required');
                        throwIfShelterGuest(guestId);
                        const targetDate = serviceDate || todayPacificDateString();
                        const supabase = createClient();

                        throwIfSlotBlocked('shower', time, targetDate);

                        // ── Atomic slot-capacity-checked insert via RPC ──
                        // Uses pg_advisory_xact_lock inside the DB function to
                        // prevent race conditions when multiple staff book the same slot.
                        if (time) {
                            const { data, error } = await supabase
                                .rpc('book_shower_slot', {
                                    p_guest_id: guestId,
                                    p_scheduled_for: targetDate,
                                    p_scheduled_time: time,
                                    p_status: initialStatus,
                                })
                                .single();

                            if (error) {
                                console.error('Failed to book shower slot:', error);
                                // Surface the DB capacity / duplicate messages when available
                                const msg = error.message || '';
                                if (msg.includes('full') || msg.includes('already has a shower reservation')) {
                                    throw new Error(msg);
                                }
                                throw friendlyServiceError(msg, 'Unable to book shower slot. Please try again.');
                            }

                            const mapped = mapShowerRow(data as ShowerDbRow);
                            set((state) => {
                                const existingIndex = state.showerRecords.findIndex((record) => record.id === mapped.id);
                                if (existingIndex === -1) {
                                    state.showerRecords.push(mapped);
                                } else {
                                    state.showerRecords[existingIndex] = mapped;
                                }
                            });
                            return mapped;
                        }

                        // Fallback path for records with no time (rare—shouldn't normally happen)
                        const payload = {
                            guest_id: guestId,
                            scheduled_for: targetDate,
                            scheduled_time: time,
                            status: initialStatus,
                        };

                        const { data, error } = await supabase
                            .from('shower_reservations')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            if (error.code === '23505') {
                                throw new Error('This guest already has a shower reservation for this date.');
                            }
                            console.error('Failed to add shower record to Supabase:', error);
                            throw new Error('Unable to save shower record');
                        }

                        const mapped = mapShowerRow(data);
                        set((state) => {
                            state.showerRecords.push(mapped);
                        });
                        return mapped;
                    },

                    addShowerWaitlist: async (guestId: string, serviceDate?: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        throwIfShelterGuest(guestId);
                        const targetDate = serviceDate || todayPacificDateString();
                        const supabase = createClient();

                        const cancelledRecord = get().showerRecords.find((record) => {
                            const recordDate = record.dateKey || record.scheduledFor || pacificDateStringFrom(record.date);
                            return record.guestId === guestId &&
                                recordDate === targetDate &&
                                (record.status === 'cancelled' || record.status === 'no_show');
                        });

                        if (cancelledRecord) {
                            const { data, error } = await supabase
                                .from('shower_reservations')
                                .update({ scheduled_time: null, status: 'waitlisted' })
                                .eq('id', cancelledRecord.id)
                                .select()
                                .single();

                            if (error) {
                                console.error('Failed to re-add shower waitlist record:', error);
                                throw new Error('Unable to add to waitlist');
                            }

                            const mapped = mapShowerRow(data);
                            set((state) => {
                                const existingIndex = state.showerRecords.findIndex((record) => record.id === mapped.id);
                                if (existingIndex !== -1) state.showerRecords[existingIndex] = mapped;
                            });
                            return mapped;
                        }

                        const payload = {
                            guest_id: guestId,
                            scheduled_for: targetDate,
                            status: 'waitlisted',
                        };

                        const { data, error } = await supabase
                            .from('shower_reservations')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add waitlist record to Supabase:', error);
                            throw new Error('Unable to add to waitlist');
                        }

                        const mapped = mapShowerRow(data);
                        set((state) => {
                            state.showerRecords.push(mapped);
                        });
                        return mapped;
                    },

                    deleteShowerRecord: async (recordId: string) => {
                        const { showerRecords } = get();
                        const target = showerRecords.find((r) => r.id === recordId);
                        const targetIndex = showerRecords.findIndex((r) => r.id === recordId);

                        set((state) => {
                            state.showerRecords = state.showerRecords.filter(
                                (r) => r.id !== recordId
                            );
                        });

                        const supabase = createClient();
                        if (target) {
                            const { error } = await supabase
                                .from('shower_reservations')
                                .delete()
                                .eq('id', recordId);

                            if (error) {
                                console.error('Failed to delete shower record from Supabase:', error);
                                set((state) => {
                                    if (target && !state.showerRecords.some((r) => r.id === recordId)) {
                                        state.showerRecords.splice(Math.max(targetIndex, 0), 0, target);
                                    }
                                });
                                throw new Error('Unable to delete shower record');
                            }
                        }
                    },

                    // Laundry Actions
                    addLaundryRecord: async (guestId: string, washType: string, slotLabel: string | null = null, bagNumber: string = '', serviceDate?: string, initialStatus?: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        if (!washType) throw new Error('Wash type is required');
                        throwIfShelterGuest(guestId);

                        const targetDate = serviceDate || todayPacificDateString();
                        const supabase = createClient();
                        const normalizedType = washType.toLowerCase();
                        const resolvedStatus = initialStatus || (normalizedType === 'offsite' ? 'pending' : 'waiting');

                        if (slotLabel && normalizedType === 'onsite') {
                            throwIfSlotBlocked('laundry', slotLabel, targetDate);
                        }

                        // ── Onsite slot capacity check ──
                        if (slotLabel && washType.toLowerCase() === 'onsite') {
                            const { count, error: countError } = await supabase
                                .from('laundry_bookings')
                                .select('*', { count: 'exact', head: true })
                                .eq('scheduled_for', targetDate)
                                .eq('slot_label', slotLabel)
                                .eq('laundry_type', 'onsite')
                                .in('status', Array.from(LAUNDRY_SLOT_OCCUPYING_STATUSES));

                            if (countError) {
                                console.error('Failed to check laundry slot capacity:', countError);
                                throw new Error('Unable to verify slot availability');
                            }

                            if ((count ?? 0) >= MAX_GUESTS_PER_LAUNDRY_SLOT) {
                                throw new Error(
                                    `This laundry slot is already booked. Please choose another time.`
                                );
                            }
                        }

                        // ── Weekly per-guest laundry limit ──
                        // Guests are capped at MAX_LAUNDRY_LOADS_PER_WEEK (onsite + offsite
                        // combined) per rolling week. The week resets every Monday (Pacific).
                        // Count only statuses that exist in the DB enum; invalid enum filters block booking.
                        if (initialStatus !== 'waitlisted') {
                            const weekStart = weekStartPacificDateString(targetDate);
                            const nextWeekStart = nextWeekStartPacificDateString(targetDate);
                            const { count: weekCount, error: weekCountError } = await supabase
                                .from('laundry_bookings')
                                .select('*', { count: 'exact', head: true })
                                .eq('guest_id', guestId)
                                .gte('scheduled_for', weekStart)
                                .lt('scheduled_for', nextWeekStart)
                                .in('status', LAUNDRY_WEEKLY_COUNT_STATUSES);

                            if (weekCountError) {
                                console.error('Failed to check weekly laundry limit:', weekCountError);
                                throw new Error('Unable to verify weekly laundry limit');
                            }

                            if ((weekCount ?? 0) >= MAX_LAUNDRY_LOADS_PER_WEEK) {
                                throw new Error(
                                    `Weekly laundry limit reached (${MAX_LAUNDRY_LOADS_PER_WEEK} loads). ` +
                                    `This guest can be assigned laundry again on Monday.`
                                );
                            }
                        }

                        const payload = {
                            guest_id: guestId,
                            laundry_type: normalizedType,
                            slot_label: slotLabel,
                            bag_number: bagNumber,
                            scheduled_for: targetDate,
                            status: resolvedStatus,
                        };

                        // C7: a guest whose booking was cancelled (e.g. by End-of-Day)
                        // must be re-bookable the same day. The laundry_one_per_day
                        // unique index intentionally prevents a second row, so reuse
                        // the voided row via UPDATE — mirroring the shower RPC's
                        // cancelled/no-show reuse. The capacity/weekly triggers
                        // re-fire on the UPDATE, so limits stay enforced.
                        const { data: reusableRows, error: reuseLookupError } = await supabase
                            .from('laundry_bookings')
                            .select('id')
                            .eq('guest_id', guestId)
                            .eq('scheduled_for', targetDate)
                            .in('status', ['cancelled', 'no_show']);

                        const reusableId = !reuseLookupError && Array.isArray(reusableRows) && reusableRows.length > 0
                            ? (reusableRows[0] as { id: string }).id
                            : null;

                        if (reusableId) {
                            const { data: reused, error: reuseError } = await supabase
                                .from('laundry_bookings')
                                .update({
                                    laundry_type: normalizedType,
                                    slot_label: slotLabel,
                                    bag_number: bagNumber,
                                    status: resolvedStatus,
                                })
                                .eq('id', reusableId)
                                .select()
                                .single();

                            if (reuseError) {
                                const message = reuseError.message || '';
                                if (message.includes('LAUNDRY_WEEKLY_LIMIT_REACHED')) {
                                    throw new Error(
                                        `Weekly laundry limit reached (${MAX_LAUNDRY_LOADS_PER_WEEK} loads). ` +
                                        `This guest can be assigned laundry again on Monday.`
                                    );
                                }
                                if (message.includes('already booked')) {
                                    throw new Error('This laundry slot was just booked on another device. Please choose another time.');
                                }
                                console.error('Failed to re-book laundry record in Supabase:', reuseError);
                                throw friendlyServiceError(message, 'Unable to save laundry record');
                            }

                            const remapped = mapLaundryRow(reused);
                            set((state) => {
                                const existingIndex = state.laundryRecords.findIndex((record) => record.id === remapped.id);
                                if (existingIndex === -1) state.laundryRecords.push(remapped);
                                else state.laundryRecords[existingIndex] = remapped;
                            });
                            return remapped;
                        }

                        const { data, error } = await supabase
                            .from('laundry_bookings')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            // DB triggers are authoritative under parallel use; map their
                            // errors to the same friendly messages as the pre-checks above.
                            const message = error.message || '';
                            if (message.includes('LAUNDRY_WEEKLY_LIMIT_REACHED')) {
                                throw new Error(
                                    `Weekly laundry limit reached (${MAX_LAUNDRY_LOADS_PER_WEEK} loads). ` +
                                    `This guest can be assigned laundry again on Monday.`
                                );
                            }
                            if (message.includes('already booked')) {
                                throw new Error('This laundry slot was just booked on another device. Please choose another time.');
                            }
                            if (error.code === '23505' || message.includes('laundry_one_per_day')) {
                                throw new Error('This guest already has a laundry booking for this date.');
                            }
                            console.error('Failed to add laundry record to Supabase:', error);
                            throw friendlyServiceError(message, 'Unable to save laundry record');
                        }

                        const mapped = mapLaundryRow(data);
                        set((state) => {
                            state.laundryRecords.push(mapped);
                        });
                        return mapped;
                    },

                    addLaundryWaitlist: async (guestId: string, washType: string = 'onsite', serviceDate?: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        throwIfShelterGuest(guestId);
                        const targetDate = serviceDate || todayPacificDateString();
                        const supabase = createClient();

                        const payload = {
                            guest_id: guestId,
                            laundry_type: washType.toLowerCase(),
                            scheduled_for: targetDate,
                            status: 'waitlisted',
                        };

                        const { data, error } = await supabase
                            .from('laundry_bookings')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add laundry waitlist to Supabase:', error);
                            throw new Error('Unable to add to waitlist');
                        }

                        const mapped = mapLaundryRow(data);
                        set((state) => {
                            state.laundryRecords.push(mapped);
                        });
                        return mapped;
                    },

                    deleteLaundryRecord: async (recordId: string) => {
                        const { laundryRecords } = get();
                        const target = laundryRecords.find((r) => r.id === recordId);
                        const targetIndex = laundryRecords.findIndex((r) => r.id === recordId);

                        set((state) => {
                            state.laundryRecords = state.laundryRecords.filter(
                                (r) => r.id !== recordId
                            );
                        });

                        const supabase = createClient();
                        if (target) {
                            const { error } = await supabase
                                .from('laundry_bookings')
                                .delete()
                                .eq('id', recordId);

                            if (error) {
                                console.error('Failed to delete laundry record from Supabase:', error);
                                set((state) => {
                                    if (target && !state.laundryRecords.some((r) => r.id === recordId)) {
                                        state.laundryRecords.splice(Math.max(targetIndex, 0), 0, target);
                                    }
                                });
                                throw new Error('Unable to delete laundry record');
                            }
                        }
                    },

                    updateLaundryStatus: async (recordId: string, status: string) => {
                        const { laundryRecords } = get();
                        const target = laundryRecords.find((r) => r.id === recordId);
                        if (!target) return false;

                        set((state) => {
                            const index = state.laundryRecords.findIndex((r) => r.id === recordId);
                            if (index !== -1) {
                                state.laundryRecords[index].status = status;
                            }
                        });
                        const optimisticRecord = get().laundryRecords.find(r => r.id === recordId);

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('laundry_bookings')
                            .update({ status })
                            .eq('id', recordId);

                        if (error) {
                            console.error('Failed to update laundry status:', error);
                            // Revert
                            set((state) => {
                                if (get().laundryRecords.find(r => r.id === recordId) !== optimisticRecord) return;
                                const index = state.laundryRecords.findIndex((r) => r.id === recordId);
                                if (index !== -1) state.laundryRecords[index].status = target.status;
                            });
                            // Surface DB business-rule rejections (weekly limit, slot
                            // capacity) so staff see the real reason, not a generic toast.
                            const message = error.message || '';
                            if (message.includes('LAUNDRY_WEEKLY_LIMIT_REACHED')) {
                                throw new Error(`Weekly laundry limit reached (${MAX_LAUNDRY_LOADS_PER_WEEK} loads). This guest can be assigned laundry again on Monday.`);
                            }
                            if (message.includes('already booked')) {
                                throw new Error('This laundry slot is already booked. Please choose another time.');
                            }
                            return false;
                        }
                        return true;
                    },

                    updateLaundryBagNumber: async (recordId: string, bagNumber: string) => {
                        const { laundryRecords } = get();
                        const target = laundryRecords.find((r) => r.id === recordId);
                        if (!target) return false;

                        set((state) => {
                            const index = state.laundryRecords.findIndex((r) => r.id === recordId);
                            if (index !== -1) {
                                state.laundryRecords[index].bagNumber = bagNumber;
                            }
                        });
                        const optimisticRecord = get().laundryRecords.find(r => r.id === recordId);

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('laundry_bookings')
                            .update({ bag_number: bagNumber })
                            .eq('id', recordId);

                        if (error) {
                            console.error('Failed to update laundry bag number:', error);
                            // Revert
                            set((state) => {
                                if (get().laundryRecords.find(r => r.id === recordId) !== optimisticRecord) return;
                                const index = state.laundryRecords.findIndex((r) => r.id === recordId);
                                if (index !== -1) state.laundryRecords[index].bagNumber = target.bagNumber;
                            });
                            return false;
                        }
                        return true;
                    },

                    updateShowerStatus: async (recordId: string, status: string) => {
                        const { showerRecords } = get();
                        const target = showerRecords.find((r) => r.id === recordId);
                        if (!target) return false;

                        const canCompleteAsWaitlistGuest =
                            status === 'done' &&
                            (target.status === 'cancelled' || target.status === 'no_show');

                        // Optimistically show the display-canonical status: raw
                        // 'booked' (e.g. from reopen/undo-cancel) would flash an
                        // unstyled badge until realtime maps it back to
                        // 'awaiting'. The database write below still uses the
                        // DB-canonical value.
                        const displayStatus = mapShowerStatusToApp(status);
                        set((state) => {
                            const index = state.showerRecords.findIndex((r) => r.id === recordId);
                            if (index !== -1) {
                                state.showerRecords[index].status = displayStatus;
                            }
                        });
                        const optimisticRecord = get().showerRecords.find(r => r.id === recordId);

                        const supabase = createClient();
                        // Map app status to DB status (e.g., 'awaiting' -> 'booked')
                        const dbStatus = mapShowerStatusToDb(status);
                        let { error: updateError } = await supabase
                            .from('shower_reservations')
                            .update({ status: dbStatus })
                            .eq('id', recordId);

                        if (
                            updateError &&
                            canCompleteAsWaitlistGuest &&
                            updateError.message?.toLowerCase().includes('full')
                        ) {
                            const { error: waitlistError } = await supabase
                                .from('shower_reservations')
                                .update({ scheduled_time: null, status: dbStatus })
                                .eq('id', recordId);
                            updateError = waitlistError;

                            if (!updateError) {
                                set((state) => {
                                    const index = state.showerRecords.findIndex((r) => r.id === recordId);
                                    if (index !== -1) state.showerRecords[index].time = null;
                                });
                            }
                        }

                        if (updateError) {
                            console.error('Failed to update shower status:', updateError);
                            // Revert
                            set((state) => {
                                if (get().showerRecords.find(r => r.id === recordId) !== optimisticRecord) return;
                                const index = state.showerRecords.findIndex((r) => r.id === recordId);
                                if (index !== -1) {
                                    state.showerRecords[index].status = target.status;
                                    state.showerRecords[index].time = target.time;
                                }
                            });
                            return false;
                        }
                        return true;
                    },

                    // End Service Day - Cancel Multiple Actions
                    cancelMultipleShowers: async (recordIds: string[]) => {
                        if (!recordIds.length) return true;

                        const { showerRecords } = get();
                        const previousStatuses = new Map<string, ShowerAppStatus>();

                        // Store previous statuses for potential rollback
                        recordIds.forEach((id) => {
                            const record = showerRecords.find((r) => r.id === id);
                            if (record) previousStatuses.set(id, record.status);
                        });

                        // Optimistic update
                        set((state) => {
                            state.showerRecords = state.showerRecords.map((r) =>
                                recordIds.includes(r.id) ? { ...r, status: 'cancelled' } : r
                            );
                        });

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('shower_reservations')
                            .update({ status: 'cancelled' })
                            .in('id', recordIds);

                        if (error) {
                            console.error('Failed to cancel showers:', error);
                            // Rollback
                            set((state) => {
                                state.showerRecords = state.showerRecords.map((r) => {
                                    const prev = previousStatuses.get(r.id);
                                    return prev ? { ...r, status: prev } : r;
                                });
                            });
                            return false;
                        }
                        return true;
                    },

                    cancelMultipleLaundry: async (recordIds: string[]) => {
                        if (!recordIds.length) return true;

                        const { laundryRecords } = get();
                        const previousStatuses = new Map<string, string>();

                        // Store previous statuses for potential rollback
                        recordIds.forEach((id) => {
                            const record = laundryRecords.find((r) => r.id === id);
                            if (record) previousStatuses.set(id, record.status);
                        });

                        // Optimistic update
                        set((state) => {
                            state.laundryRecords = state.laundryRecords.map((r) =>
                                recordIds.includes(r.id) ? { ...r, status: 'cancelled' } : r
                            );
                        });

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('laundry_bookings')
                            .update({ status: 'cancelled' })
                            .in('id', recordIds);

                        if (error) {
                            console.error('Failed to cancel laundry:', error);
                            // Rollback
                            set((state) => {
                                state.laundryRecords = state.laundryRecords.map((r) => {
                                    const prev = previousStatuses.get(r.id);
                                    return prev ? { ...r, status: prev } : r;
                                });
                            });
                            return false;
                        }
                        return true;
                    },

                    // Bicycle Actions
                    addBicycleRecord: async (guestId: string, repairOptions: any = {}) => {
                        if (!guestId) throw new Error('Guest ID is required');

                        const {
                            repairType = 'Flat Tire',
                            repairTypes = null,
                            notes = '',
                            status = 'pending',
                            priority = 0,
                        } = repairOptions;

                        const supabase = createClient();
                        const payload = {
                            guest_id: guestId,
                            repair_type: repairType,
                            repair_types: repairTypes || [repairType],
                            notes,
                            status,
                            priority,
                            completed_repairs: [],
                            requested_at: new Date().toISOString(),
                        };

                        const { data, error } = await supabase
                            .from('bicycle_repairs')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            console.error('Failed to add bicycle record to Supabase:', error);
                            throw new Error('Unable to save bicycle record');
                        }

                        const mapped = mapBicycleRow(data);
                        set((state) => {
                            state.bicycleRecords.push(mapped as any);
                        });
                        return mapped;
                    },

                    updateBicycleRecord: async (recordId: string, updates: any) => {
                        const { bicycleRecords } = get();
                        const target = bicycleRecords.find((r) => r.id === recordId);

                        if (!target) throw new Error('Bicycle record not found');

                        const completedAt = updates.status === 'done' ? new Date().toISOString() : null;

                        set((state) => {
                            const index = state.bicycleRecords.findIndex(
                                (r) => r.id === recordId
                            );
                            if (index !== -1) {
                                Object.assign(state.bicycleRecords[index], {
                                    ...updates,
                                    doneAt: updates.status === 'done' ? completedAt : state.bicycleRecords[index].doneAt,
                                });
                            }
                        });

                        const supabase = createClient();
                        // Convert camelCase to snake_case for database
                        const payload: any = {};
                        Object.keys(updates).forEach((key) => {
                            if (key === 'completedRepairs') {
                                payload.completed_repairs = updates[key];
                            } else {
                                payload[key] = updates[key];
                            }
                        });
                        
                        if (updates.status === 'done') {
                            payload.completed_at = completedAt;
                        }

                        const { error } = await supabase
                            .from('bicycle_repairs')
                            .update(payload)
                            .eq('id', recordId);

                        if (error) {
                            console.error('Failed to update bicycle repair in Supabase:', error);
                            // Revert optimistic update
                            set((state) => {
                                const index = state.bicycleRecords.findIndex(
                                    (r) => r.id === recordId
                                );
                                if (index !== -1) {
                                    state.bicycleRecords[index] = { ...target };
                                }
                            });
                            throw new Error('Unable to update bicycle repair');
                        }
                    },

                    deleteBicycleRecord: async (recordId: string) => {
                        const { bicycleRecords } = get();
                        const target = bicycleRecords.find((r) => r.id === recordId);

                        set((state) => {
                            state.bicycleRecords = state.bicycleRecords.filter(
                                (r) => r.id !== recordId
                            );
                        });

                        const supabase = createClient();
                        if (target) {
                            const { error } = await supabase
                                .from('bicycle_repairs')
                                .delete()
                                .eq('id', recordId);

                            if (error) {
                                console.error('Failed to delete bicycle record from Supabase:', error);
                            }
                        }
                    },

                    addHaircutRecord: async (guestId: string, options?: HaircutRecordOptions) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        const targetDate = options?.serviceDate || todayPacificDateString();
                        const normalizedSlot = normalizeHaircutSlotTime(options?.slotTime) || null;
                        const normalizedStylist = options?.stylistName?.trim() || null;
                        const resolvedStatus: HaircutStatusEnum =
                            options?.status || (normalizedSlot && normalizedStylist ? 'assigned' : 'waiting');
                        const normalizedNotes = options?.notes?.trim() || null;

                        if ((normalizedSlot && !normalizedStylist) || (!normalizedSlot && normalizedStylist)) {
                            throw new Error('Both slot time and stylist are required for scheduled haircuts');
                        }

                        if (isHaircutActiveStatus(resolvedStatus)) {
                            const duplicateGuest = get().haircutRecords.some((record) => {
                                if (!isHaircutActiveStatus(record.status)) return false;
                                const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);
                                return record.guestId === guestId && recordDate === targetDate;
                            });

                            if (duplicateGuest) {
                                throw new Error('This guest already has a haircut for this date.');
                            }

                            if (normalizedSlot && normalizedStylist) {
                                const conflict = get().haircutRecords.some((record) => {
                                    if (!isHaircutActiveStatus(record.status)) return false;
                                    const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);
                                    return (
                                        recordDate === targetDate &&
                                        normalizeHaircutSlotTime(record.slotTime) === normalizedSlot &&
                                        record.stylistName === normalizedStylist
                                    );
                                });

                                if (conflict) {
                                    throw new Error('That stylist slot is already assigned. Please choose another slot.');
                                }
                            }
                        }

                        const supabase = createClient();

                        const { data, error } = await supabase
                            .rpc('book_haircut_slot', {
                                p_guest_id: guestId,
                                p_service_date: targetDate,
                                p_slot_time: normalizedSlot,
                                p_stylist_name: normalizedStylist,
                                p_status: resolvedStatus,
                                p_notes: normalizedNotes,
                            })
                            .single();

                        if (error) {
                            const msg = error.message || '';
                            const constraint = `${msg} ${error.details || ''}`;
                            if (msg.includes('already assigned') || constraint.includes('haircut_visits_schedule_unique')) {
                                throw new Error('That stylist slot was just taken on another device. Please choose another slot.');
                            }
                            if (msg.includes('already has a haircut') || error.code === '23505') {
                                throw new Error('This guest already has a haircut for this date.');
                            }
                            console.error('Failed to add haircut record to Supabase:', error);
                            throw friendlyServiceError(msg, 'Unable to save haircut record');
                        }

                        const mapped = mapHaircutRow(data as any);
                        set((state) => {
                            const existingIndex = state.haircutRecords.findIndex((record) => record.id === mapped.id);
                            if (existingIndex === -1) {
                                state.haircutRecords.push(mapped as any);
                            } else {
                                state.haircutRecords[existingIndex] = mapped as any;
                            }
                        });
                        return mapped;
                    },

                    updateHaircutStatus: async (recordId: string, status: HaircutStatusEnum | string) => {
                        const { haircutRecords } = get();
                        const target = haircutRecords.find((r) => r.id === recordId);
                        if (!target) return false;

                        set((state) => {
                            const index = state.haircutRecords.findIndex((r) => r.id === recordId);
                            if (index !== -1) {
                                state.haircutRecords[index].status = status;
                            }
                        });
                        const optimisticRecord = get().haircutRecords.find((r) => r.id === recordId);

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('haircut_visits')
                            .update({ status })
                            .eq('id', recordId);

                        if (error) {
                            console.error('Failed to update haircut status:', error);
                            set((state) => {
                                if (get().haircutRecords.find((r) => r.id === recordId) !== optimisticRecord) return;
                                const index = state.haircutRecords.findIndex((r) => r.id === recordId);
                                if (index !== -1) state.haircutRecords[index].status = target.status;
                            });
                            const msg = error.message || '';
                            if (msg.includes('haircut_visits_schedule_unique')) {
                                throw new Error('That stylist slot is now occupied by another guest.');
                            }
                            if (msg.includes('haircut_visits_one_per_guest_per_day')) {
                                throw new Error('This guest already has an active haircut for this date.');
                            }
                            return false;
                        }
                        return true;
                    },

                    moveHaircutSlot: async (recordId, options) => {
                        const normalizedSlot = normalizeHaircutSlotTime(options.slotTime) || null;
                        const normalizedStylist = options.stylistName?.trim() || null;

                        if ((normalizedSlot && !normalizedStylist) || (!normalizedSlot && normalizedStylist)) {
                            throw new Error('Both slot time and stylist are required for scheduled haircuts');
                        }

                        const supabase = createClient();
                        const { data, error } = await supabase.rpc('move_haircut_slot', {
                            p_record_id: recordId,
                            p_slot_time: normalizedSlot,
                            p_stylist_name: normalizedStylist,
                            p_allow_swap: options.allowSwap ?? true,
                            p_next_status: options.nextStatus ?? null,
                        });

                        if (error) {
                            const msg = error.message || '';
                            if (msg.includes('already assigned') || msg.includes('haircut_visits_schedule_unique')) {
                                throw new Error('That stylist slot is already assigned. Please choose another slot.');
                            }
                            if (msg.includes('Cannot move a cancelled')) {
                                throw new Error('Cannot move a cancelled or no-show haircut.');
                            }
                            console.error('Failed to move haircut slot:', error);
                            throw friendlyServiceError(msg, 'Unable to move haircut slot');
                        }

                        const rows = Array.isArray(data) ? data : data ? [data] : [];
                        const mappedRows = rows.map((row) => mapHaircutRow(row as any));

                        set((state) => {
                            for (const mapped of mappedRows) {
                                const index = state.haircutRecords.findIndex((r) => r.id === mapped.id);
                                if (index === -1) {
                                    state.haircutRecords.push(mapped as any);
                                } else {
                                    state.haircutRecords[index] = mapped as any;
                                }
                            }
                        });

                        return mappedRows;
                    },

                    updateHaircutNotes: async (recordId: string, notes: string) => {
                        const { haircutRecords } = get();
                        const target = haircutRecords.find((r) => r.id === recordId);
                        if (!target) return false;

                        const trimmed = notes.trim();
                        set((state) => {
                            const index = state.haircutRecords.findIndex((r) => r.id === recordId);
                            if (index !== -1) {
                                state.haircutRecords[index].notes = trimmed || undefined;
                            }
                        });
                        const optimisticRecord = get().haircutRecords.find((r) => r.id === recordId);

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('haircut_visits')
                            .update({ notes: trimmed || null })
                            .eq('id', recordId);

                        if (error) {
                            console.error('Failed to update haircut notes:', error);
                            set((state) => {
                                if (get().haircutRecords.find((r) => r.id === recordId) !== optimisticRecord) return;
                                const index = state.haircutRecords.findIndex((r) => r.id === recordId);
                                if (index !== -1) state.haircutRecords[index].notes = target.notes;
                            });
                            return false;
                        }
                        return true;
                    },

                    cancelMultipleHaircuts: async (recordIds: string[]) => {
                        if (!recordIds.length) return true;

                        const { haircutRecords } = get();
                        const previousStatuses = new Map<string, string>();
                        recordIds.forEach((id) => {
                            const record = haircutRecords.find((r) => r.id === id);
                            if (record) previousStatuses.set(id, record.status);
                        });

                        set((state) => {
                            state.haircutRecords = state.haircutRecords.map((r) =>
                                recordIds.includes(r.id) ? { ...r, status: 'cancelled' } : r
                            );
                        });

                        const supabase = createClient();
                        const { error } = await supabase
                            .from('haircut_visits')
                            .update({ status: 'cancelled' })
                            .in('id', recordIds);

                        if (error) {
                            console.error('Failed to cancel haircuts:', error);
                            set((state) => {
                                state.haircutRecords = state.haircutRecords.map((r) => {
                                    const prev = previousStatuses.get(r.id);
                                    return prev ? { ...r, status: prev } : r;
                                });
                            });
                            return false;
                        }
                        return true;
                    },

                    patchHaircutMediaFlags: (recordId, flags) => {
                        set((state) => {
                            const index = state.haircutRecords.findIndex((r) => r.id === recordId);
                            if (index === -1) return;
                            if (flags.photoWaiverSignedAt !== undefined) {
                                state.haircutRecords[index].photoWaiverSignedAt = flags.photoWaiverSignedAt;
                            }
                            if (flags.beforePhotoCaptured !== undefined) {
                                state.haircutRecords[index].beforePhotoCaptured = flags.beforePhotoCaptured;
                            }
                            if (flags.afterPhotoCaptured !== undefined) {
                                state.haircutRecords[index].afterPhotoCaptured = flags.afterPhotoCaptured;
                            }
                        });
                    },

                    deleteHaircutRecord: async (recordId: string) => {
                        const { haircutRecords } = get();
                        const target = haircutRecords.find((r) => r.id === recordId);
                        const targetIndex = haircutRecords.findIndex((r) => r.id === recordId);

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
                                set((state) => {
                                    if (target && !state.haircutRecords.some((r) => r.id === recordId)) {
                                        state.haircutRecords.splice(Math.max(targetIndex, 0), 0, target);
                                    }
                                });
                                throw new Error('Unable to delete haircut record');
                            }
                        }
                    },

                    addHolidayRecord: async (guestId: string) => {
                        if (!guestId) throw new Error('Guest ID is required');
                        const todayStr = todayPacificDateString();
                        const supabase = createClient();

                        const payload = {
                            guest_id: guestId,
                            visit_date: todayStr, // Holiday visits usually keyed by date
                            served_at: new Date().toISOString()
                        };

                        const { data, error } = await supabase
                            .from('holiday_visits')
                            .insert(payload)
                            .select()
                            .single();

                        if (error) {
                            if (error.code === '23505') {
                                throw new Error('This guest already has a holiday visit for today.');
                            }
                            console.error('Failed to add holiday record to Supabase:', error);
                            throw new Error('Unable to save holiday record');
                        }

                        const mapped = mapHolidayRow(data);
                        set((state) => {
                            state.holidayRecords.push(mapped as any);
                        });
                        return mapped;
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

                    // Load from Supabase
                    ensureLoaded: async ({ force = false, since }: { force?: boolean; since?: string } = {}) => {
                        if (!force && get().isLoaded) return;
                        if (get().isLoading) {
                            if (!force) return;
                            while (get().isLoading) {
                                await new Promise((resolve) => setTimeout(resolve, 25));
                            }
                        }

                        const beforeLoad = get();
                        set((state) => {
                            state.isLoading = true;
                            state.loadError = null;
                        });

                        try {
                            const supabase = createClient();
                            const effectiveSince = since || getOperationalSince();
                            const [showerRows, laundryRows, bicycleRows, haircutRows, holidayRows] = await Promise.all([
                                getCachedShowerRecords({ since: effectiveSince, pageSize: 500 }),
                                getCachedLaundryRecords({ since: effectiveSince, pageSize: 500 }),
                                getCachedBicycleRecords({ since: effectiveSince, pageSize: 500 }),
                                // Haircuts and holidays still use direct queries (not in cached)
                                fetchAllPaginated(supabase, {
                                    table: 'haircut_visits',
                                    select: 'id,guest_id,served_at,service_date,slot_time,stylist_name,status,notes,photo_waiver_signed_at,before_photo_captured,after_photo_captured,updated_at,created_at',
                                    orderBy: 'created_at',
                                    ascending: false,
                                    pageSize: 500,
                                    ...(since ? { sinceColumn: 'created_at', sinceValue: since } : {}),
                                    mapper: mapHaircutRow,
                                }),
                                fetchAllPaginated(supabase, {
                                    table: 'holiday_visits',
                                    select: 'id,guest_id,served_at,visit_date,created_at',
                                    orderBy: 'created_at',
                                    ascending: false,
                                    pageSize: 500,
                                    sinceColumn: 'created_at',
                                    sinceValue: effectiveSince,
                                    mapper: mapHolidayRow,
                                }),
                            ]);

                            const current = get();
                            const loadedSince = pacificDateStringFrom(effectiveSince);
                            // This load runs every couple of minutes. Carry over older days
                            // that were fetched on their own, or they would vanish on screen.
                            const olderDates = new Set(current.loadedDates.filter((date) => date <= loadedSince));
                            const withOlderDays = <T extends { id: string; date: string; dateKey?: string }>(rows: T[], before: T[]): T[] => {
                                if (olderDates.size === 0) return rows;
                                const ids = new Set(rows.map((r) => r.id));
                                return rows.concat(before.filter((r) => !ids.has(r.id) && olderDates.has(r.dateKey || pacificDateStringFrom(r.date))));
                            };
                            set((state) => {
                                state.showerRecords = mergeRefreshedRecords(withOlderDays(showerRows || [], beforeLoad.showerRecords), beforeLoad.showerRecords, current.showerRecords);
                                state.laundryRecords = mergeRefreshedRecords(withOlderDays(laundryRows || [], beforeLoad.laundryRecords), beforeLoad.laundryRecords, current.laundryRecords);
                                state.bicycleRecords = mergeRefreshedRecords(withOlderDays(bicycleRows || [], beforeLoad.bicycleRecords), beforeLoad.bicycleRecords, current.bicycleRecords);
                                state.loadedSince = loadedSince;
                                state.haircutRecords = mergeRefreshedRecords(haircutRows || [], beforeLoad.haircutRecords, current.haircutRecords);
                                state.holidayRecords = mergeRefreshedRecords(holidayRows || [], beforeLoad.holidayRecords, current.holidayRecords);
                                state.isLoaded = true;
                                state.lastLoadedAt = new Date().toISOString();
                            });

                            fetchMissingGuests(showerRows, laundryRows, bicycleRows, haircutRows, holidayRows);
                        } catch (error) {
                            console.error('Failed to load service records from Supabase:', error);
                            set({ loadError: 'Unable to load service bookings. Please try again.' });
                        } finally {
                            set((state) => {
                                state.isLoading = false;
                            });
                        }
                    },

                    loadFromSupabase: async () => {
                        await get().ensureLoaded({ force: true });
                    },

                    loadDate: async (serviceDate: string) => {
                        const before = get();
                        const options = { servedOn: serviceDate, pageSize: 500 };
                        const [showerRows, laundryRows, bicycleRows] = await Promise.all([
                            getCachedShowerRecords(options),
                            getCachedLaundryRecords(options),
                            getCachedBicycleRecords(options),
                        ]);

                        const current = get();
                        set((state) => {
                            state.showerRecords = mergeDayRecords(serviceDate, showerRows || [], before.showerRecords, current.showerRecords);
                            state.laundryRecords = mergeDayRecords(serviceDate, laundryRows || [], before.laundryRecords, current.laundryRecords);
                            state.bicycleRecords = mergeDayRecords(serviceDate, bicycleRows || [], before.bicycleRecords, current.bicycleRecords);
                            if (!state.loadedDates.includes(serviceDate)) state.loadedDates.push(serviceDate);
                        });
                        fetchMissingGuests(showerRows, laundryRows, bicycleRows);
                    },

                    clearServiceRecords: () => {
                        set((state) => {
                            state.showerRecords = [];
                            state.laundryRecords = [];
                            state.bicycleRecords = [];
                            state.haircutRecords = [];
                            state.holidayRecords = [];
                        });
                    },

                    // Selectors
                    getTodayShowers: () => {
                        const today = todayPacificDateString();
                        return get().showerRecords.filter(
                            (r) => pacificDateStringFrom(r.date) === today
                        );
                    },

                    getTodayLaundry: () => {
                        const today = todayPacificDateString();
                        return get().laundryRecords.filter(
                            (r) => pacificDateStringFrom(r.date) === today
                        );
                    },

                    getTodayOnsiteLaundry: () => {
                        const today = todayPacificDateString();
                        return get().laundryRecords.filter(
                            (r) =>
                                pacificDateStringFrom(r.date) === today &&
                                r.laundryType === 'onsite'
                        );
                    },

                    getTodayOffsiteLaundry: () => {
                        const today = todayPacificDateString();
                        return get().laundryRecords.filter(
                            (r) =>
                                pacificDateStringFrom(r.date) === today &&
                                r.laundryType === 'offsite'
                        );
                    },

                    getLaundryWeeklyUsage: (guestId: string, dateLike: string | Date = new Date()) => {
                        const weekStart = weekStartPacificDateString(dateLike);
                        const nextWeekStart = nextWeekStartPacificDateString(dateLike);
                        const count = get().laundryRecords.reduce((acc, r) => {
                            if (r.guestId !== guestId) return acc;
                            if (LAUNDRY_WEEKLY_VOID_STATUSES.has(r.status)) return acc;
                            // Resolve the booking's Pacific YYYY-MM-DD. dateKey is the
                            // mapper-populated Pacific date string; scheduledFor may be
                            // either a plain date or ISO timestamp, so normalize carefully
                            // to avoid UTC-midnight day-shifting.
                            let recordDate = '';
                            if (r.dateKey) {
                                recordDate = r.dateKey;
                            } else if (r.scheduledFor && /^\d{4}-\d{2}-\d{2}$/.test(r.scheduledFor)) {
                                recordDate = r.scheduledFor;
                            } else {
                                recordDate = pacificDateStringFrom(r.scheduledFor || r.date);
                            }
                            return recordDate >= weekStart && recordDate < nextWeekStart
                                ? acc + 1
                                : acc;
                        }, 0);
                        const remaining = Math.max(MAX_LAUNDRY_LOADS_PER_WEEK - count, 0);
                        return {
                            count,
                            max: MAX_LAUNDRY_LOADS_PER_WEEK,
                            remaining,
                            limitReached: count >= MAX_LAUNDRY_LOADS_PER_WEEK,
                            weekStart,
                            nextWeekStart,
                        } as LaundryWeeklyUsage;
                    },

                    getActiveBicycles: () => {
                        return get().bicycleRecords.filter((r) => r.status !== 'done');
                    },

                    getTodayBicycles: () => {
                        const today = todayPacificDateString();
                        return get().bicycleRecords.filter(
                            (r) => pacificDateStringFrom(r.date) === today
                        );
                    },
                })),
                {
                    name: 'hopes-corner-services',
                    partialize: () => ({}),
                }
            )
        ),
        { name: 'ServicesStore' }
    )
);
