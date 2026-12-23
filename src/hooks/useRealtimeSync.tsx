'use client';

import { createElement, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { ShowerHead, WashingMachine, Scissors } from 'lucide-react';
import { subscribeToTables, type SubscriptionOptions } from '@/lib/supabase/realtime';
import {
    mapShowerRow,
    mapLaundryRow,
    mapBicycleRow,
    mapHaircutRow,
    mapMealRow,
    mapFamilyMealRow,
    mapGuestRow,
    mapGuestWarningRow,
    mapGuestProxyRow,
    mapGuestFamilyRow,
    mapGuestFamilyMemberRow,
    mapGuestReminderRow,
    mapDailyNoteRow,
    mapDonationRow,
} from '@/lib/utils/mappers';
import { useServicesStore } from '@/stores/useServicesStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useRemindersStore } from '@/stores/useRemindersStore';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { useDailyNotesStore } from '@/stores/useDailyNotesStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { useCheckInStore } from '@/stores/useCheckInStore';


import { pacificDateStringFrom } from '@/lib/utils/date';
import { displayHaircutSlotTime, normalizeHaircutSlotTime } from '@/lib/utils/haircutSlots';

function resolveGuestName(guestId: string): string {
    const guests = useGuestsStore.getState().guests;
    const guest = guests.find((g: any) => g.id === guestId);
    if (!guest) return 'A guest';
    const display = guest.preferredName || `${guest.firstName} ${guest.lastName}`.trim();
    return display || 'A guest';
}

/**
 * Hook to set up realtime subscriptions for all critical tables.
 * This ensures all devices stay in sync when data changes.
 * 
 * Should be used once at the app root level (e.g., in MainLayout or a provider).
 */
export function useRealtimeSync() {
    const servicesLoadFromSupabase = useServicesStore(state => state.loadFromSupabase);
    const mealsLoadFromSupabase = useMealsStore(state => state.loadFromSupabase);
    const guestsLoadFromSupabase = useGuestsStore(state => state.loadFromSupabase);
    const guestsLoadWarnings = useGuestsStore(state => state.loadGuestWarningsFromSupabase);
    const guestsLoadProxies = useGuestsStore(state => state.loadGuestProxiesFromSupabase);
    const guestsLoadFamilies = useGuestsStore(state => state.loadGuestFamiliesFromSupabase);
    const remindersLoadFromSupabase = useRemindersStore(state => state.loadFromSupabase);
    const blockedSlotsFetch = useBlockedSlotsStore(state => state.fetchBlockedSlots);
    const dailyNotesLoadFromSupabase = useDailyNotesStore(state => state.loadFromSupabase);
    const donationsLoadFromSupabase = useDonationsStore(state => state.loadFromSupabase);

    // Track if subscriptions are set up
    const subscriptionsRef = useRef<(() => void)[]>([]);
    const isSetupRef = useRef(false);
    const realtimeDebugEnabled = process.env.NEXT_PUBLIC_REALTIME_DEBUG === 'true';

    useEffect(() => {
        // Prevent double setup in strict mode
        if (isSetupRef.current) {
            return;
        }
        isSetupRef.current = true;

        if (realtimeDebugEnabled) {
            console.log('[RealtimeSync] Setting up realtime subscriptions');
        }

        // Debounce updates per table so unrelated events don't cancel each other
        const refreshTimeouts: Record<string, ReturnType<typeof setTimeout> | null> = {
            showers: null,
            laundry: null,
            bicycles: null,
            guests: null,
            warnings: null,
            proxies: null,
            families: null,
            familyMembers: null,
            familyMeals: null,
            reminders: null,
            blockedSlots: null,
            dailyNotes: null,
            donations: null,
            holiday: null,
            serviceReconcile: null,
        };


        const debouncedWork = (key: keyof typeof refreshTimeouts, work: () => void | Promise<void>, delay = 150) => {
            if (refreshTimeouts[key]) {
                clearTimeout(refreshTimeouts[key]!);
            }
            refreshTimeouts[key] = setTimeout(() => {
                try {
                    const result = work();
                    if (result && typeof (result as any).catch === 'function') {
                        (result as any).catch((err: any) => console.error('[RealtimeSync] Realtime update error:', err));
                    }
                } catch (err) {
                    console.error('[RealtimeSync] Realtime update error:', err);
                }
            }, delay);
        };

        const fallbackReload = (reloadFn: () => void | Promise<void>, label: string) => {
            try {
                const result = reloadFn();
                if (result && typeof (result as any).catch === 'function') {
                    (result as any).catch((err: any) => console.error(`[RealtimeSync] ${label} fallback reload failed:`, err));
                }
            } catch (err) {
                console.error(`[RealtimeSync] ${label} fallback reload failed:`, err);
            }
        };

        const patchCheckInService = (
            payload: any,
            service: 'shower' | 'laundry' | 'bicycle' | 'haircut',
            serviceDate: string,
            time?: string | null,
            stylistName?: string | null,
        ) => {
            const checkIn = useCheckInStore.getState();
            const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
            if (!checkIn.isReady || !row?.id || !row?.guest_id || serviceDate !== checkIn.serviceDate) return;
            const inactive = payload.eventType === 'DELETE' || ['cancelled', 'no_show'].includes(row.status);
            checkIn.applyRealtimeServiceRecord({
                id: row.id,
                guestId: row.guest_id,
                service,
                record: inactive ? null : {
                    id: row.id,
                    time: time ?? null,
                    status: row.status || '',
                    ...(stylistName ? { stylistName } : {}),
                },
                version: row.updated_at || row.created_at || new Date().toISOString(),
            });
        };

        // Subscribe to shower changes
        const showerSubscription: SubscriptionOptions = {
            table: 'shower_reservations',
            onChange: (payload) => debouncedWork(`shower:${(payload.eventType === 'DELETE' ? (payload.old as any)?.id : (payload.new as any)?.id) ?? 'unknown'}`, () => {
                try {
                    const realtimeRow = payload.eventType === 'DELETE' ? payload.old as any : payload.new as any;
                    patchCheckInService(payload, 'shower', realtimeRow?.scheduled_for, realtimeRow?.scheduled_time);
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing shower id in delete payload');
                        useServicesStore.setState((state: any) => ({
                            showerRecords: state.showerRecords.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing shower row payload');
                    const mapped = mapShowerRow(row);
                    const isNew = payload.eventType === 'INSERT';
                    if (row.guest_id) {
                        const guestStore = useGuestsStore.getState();
                        if (!guestStore.guests.some((g) => g.id === row.guest_id)) {
                            guestStore.fetchGuestById(row.guest_id).catch(() => {});
                        }
                    }
                    useServicesStore.setState((state: any) => ({
                        showerRecords: [mapped, ...state.showerRecords.filter((r: any) => r.id !== mapped.id)],
                    }));
                    if (isNew && row.guest_id) {
                        const name = resolveGuestName(row.guest_id);
                        const slot = row.scheduled_time || '';
                        const msg = slot
                            ? `${name} was signed up for Shower at ${slot}`
                            : `${name} was signed up for Shower`;
                        toast(msg, { icon: createElement(ShowerHead, { size: 18 }), id: `rt-shower-${row.id}` });
                    }
                } catch (error) {
                    console.error('[RealtimeSync] Shower patch failed, reloading:', error);
                    fallbackReload(servicesLoadFromSupabase, 'shower');
                }
            }),
        };

        // Subscribe to laundry changes
        const laundrySubscription: SubscriptionOptions = {
            table: 'laundry_bookings',
            // Debounce per record id: a shared key would let back-to-back events
            // for different records cancel each other, dropping updates
            // (e.g. bag numbers saved on another device)
            onChange: (payload) => debouncedWork(`laundry:${(payload.eventType === 'DELETE' ? (payload.old as any)?.id : (payload.new as any)?.id) ?? 'unknown'}`, () => {
                try {
                    const realtimeRow = payload.eventType === 'DELETE' ? payload.old as any : payload.new as any;
                    patchCheckInService(payload, 'laundry', realtimeRow?.scheduled_for, realtimeRow?.slot_label);
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing laundry id in delete payload');
                        useServicesStore.setState((state: any) => ({
                            laundryRecords: state.laundryRecords.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing laundry row payload');
                    const mapped = mapLaundryRow(row);
                    const isNew = payload.eventType === 'INSERT';
                    if (row.guest_id) {
                        const guestStore = useGuestsStore.getState();
                        if (!guestStore.guests.some((g) => g.id === row.guest_id)) {
                            guestStore.fetchGuestById(row.guest_id).catch(() => {});
                        }
                    }
                    useServicesStore.setState((state: any) => ({
                        laundryRecords: [mapped, ...state.laundryRecords.filter((r: any) => r.id !== mapped.id)],
                    }));
                    if (isNew && row.guest_id) {
                        const name = resolveGuestName(row.guest_id);
                        const slot = row.slot_label || '';
                        const msg = slot
                            ? `${name} was signed up for Laundry at ${slot}`
                            : `${name} was signed up for Laundry`;
                        toast(msg, { icon: createElement(WashingMachine, { size: 18 }), id: `rt-laundry-${row.id}` });
                    }
                } catch (error) {
                    console.error('[RealtimeSync] Laundry patch failed, reloading:', error);
                    fallbackReload(servicesLoadFromSupabase, 'laundry');
                }
            }),
        };

        // Subscribe to meal attendance changes
        const mealSubscription: SubscriptionOptions = {
            table: 'meal_attendance',
            // Every event matters: a later guest or lunch-bag row must not
            // cancel an earlier meal, extra-meal, or undo update.
            onChange: (payload) => {
                try {
                    const realtimeRow = payload.eventType === 'DELETE' ? payload.old as any : payload.new as any;
                    const checkIn = useCheckInStore.getState();
                    // Only guest/extra rows feed the check-in per-guest meal counts.
                    // Auto-added lunch bags (and rv/shelter/etc.) are attributed to a
                    // guest_id too, but they are not that guest's meals — letting them
                    // through made a 2-meal check-in display as "1 MEAL", because the
                    // lunch bag's quantity of 1 overwrote the real base count.
                    const isCheckInMealRow = realtimeRow?.meal_type === 'guest'
                        || realtimeRow?.meal_type === 'extra'
                        || !realtimeRow?.meal_type;
                    if (checkIn.isReady && isCheckInMealRow && realtimeRow?.id && realtimeRow?.guest_id && realtimeRow?.served_on === checkIn.serviceDate) {
                        checkIn.applyRealtimeMealRecord({
                            id: realtimeRow.id,
                            guestId: realtimeRow.guest_id,
                            extra: realtimeRow.meal_type === 'extra',
                            quantity: Number(realtimeRow.quantity || 1),
                            eventType: payload.eventType,
                            version: realtimeRow.updated_at || realtimeRow.recorded_at || realtimeRow.created_at || new Date().toISOString(),
                        });
                    }
                    const bucketOf = (type?: string | null) => {
                        switch (type) {
                            case 'rv': return 'rvMealRecords';
                            case 'extra': return 'extraMealRecords';
                            case 'day_worker': return 'dayWorkerMealRecords';
                            case 'shelter': return 'shelterMealRecords';
                            case 'united_effort': return 'unitedEffortMealRecords';
                            case 'lunch_bag': return 'lunchBagRecords';
                            default: return 'mealRecords';
                        }
                    };
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing meal id in delete payload');
                        useMealsStore.setState((state: any) => ({
                            mealRecords: state.mealRecords.filter((r: any) => r.id !== deletedId),
                            rvMealRecords: state.rvMealRecords.filter((r: any) => r.id !== deletedId),
                            extraMealRecords: state.extraMealRecords.filter((r: any) => r.id !== deletedId),
                            dayWorkerMealRecords: state.dayWorkerMealRecords.filter((r: any) => r.id !== deletedId),
                            shelterMealRecords: state.shelterMealRecords.filter((r: any) => r.id !== deletedId),
                            unitedEffortMealRecords: state.unitedEffortMealRecords.filter((r: any) => r.id !== deletedId),
                            lunchBagRecords: state.lunchBagRecords.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing meal row payload');
                    const mapped = mapMealRow(row);
                    if (row.guest_id) {
                        const guestStore = useGuestsStore.getState();
                        if (!guestStore.guests.some((g) => g.id === row.guest_id)) {
                            guestStore.fetchGuestById(row.guest_id).catch(() => {});
                        }
                    }
                    const bucket = bucketOf(mapped.type);
                    // The check-in snapshot seeds a synthetic `snapshot-meal-<guestId>`
                    // record per guest. A guest has exactly one real guest-meal row per
                    // day, so a realtime guest row supersedes the synthetic record and
                    // must replace it or the meal counts double. (Synthetic extras stay:
                    // they aggregate pre-snapshot rows, while each new extra is its own row.)
                    const syntheticMealId = mapped.type === 'guest' ? `snapshot-meal-${row.guest_id}` : null;
                    useMealsStore.setState((state: any) => {
                        const cleared = {
                            mealRecords: state.mealRecords.filter((r: any) => r.id !== mapped.id && r.id !== syntheticMealId),
                            rvMealRecords: state.rvMealRecords.filter((r: any) => r.id !== mapped.id),
                            extraMealRecords: state.extraMealRecords.filter((r: any) => r.id !== mapped.id),
                            dayWorkerMealRecords: state.dayWorkerMealRecords.filter((r: any) => r.id !== mapped.id),
                            shelterMealRecords: state.shelterMealRecords.filter((r: any) => r.id !== mapped.id),
                            unitedEffortMealRecords: state.unitedEffortMealRecords.filter((r: any) => r.id !== mapped.id),
                            lunchBagRecords: state.lunchBagRecords.filter((r: any) => r.id !== mapped.id),
                        } as any;
                        cleared[bucket] = [mapped, ...cleared[bucket]];
                        return cleared;
                    });
                } catch (error) {
                    console.error('[RealtimeSync] Meal patch failed, reloading:', error);
                    fallbackReload(mealsLoadFromSupabase, 'meal');
                }
            },
        };

        const familyMealSubscription: SubscriptionOptions = {
            table: 'family_meal_distributions',
            onChange: (payload) => debouncedWork('familyMeals', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing family meal id in delete payload');
                        useMealsStore.setState((state: any) => ({
                            familyMealRecords: state.familyMealRecords.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing family meal row payload');
                    const mapped = mapFamilyMealRow(row);
                    const family = useGuestsStore.getState().guestFamilies.find((item: any) => item.id === mapped.familyId);
                    const record = mapped.primaryGuestId || !family
                        ? mapped
                        : { ...mapped, primaryGuestId: family.primaryGuestId };
                    useMealsStore.setState((state: any) => ({
                        familyMealRecords: [record, ...state.familyMealRecords.filter((r: any) => r.id !== record.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Family meal patch failed, reloading:', error);
                    fallbackReload(mealsLoadFromSupabase, 'family_meal');
                }
            }),
        };

        // Subscribe to bicycle repairs changes
        const bicycleSubscription: SubscriptionOptions = {
            table: 'bicycle_repairs',
            onChange: (payload) => debouncedWork('bicycles', () => {
                try {
                    const realtimeRow = payload.eventType === 'DELETE' ? payload.old as any : payload.new as any;
                    patchCheckInService(
                        payload,
                        'bicycle',
                        realtimeRow?.requested_at ? pacificDateStringFrom(realtimeRow.requested_at) : '',
                    );
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing bicycle id in delete payload');
                        useServicesStore.setState((state: any) => ({
                            bicycleRecords: state.bicycleRecords.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing bicycle row payload');
                    const mapped = mapBicycleRow(row);
                    if (row.guest_id) {
                        const guestStore = useGuestsStore.getState();
                        if (!guestStore.guests.some((g) => g.id === row.guest_id)) {
                            guestStore.fetchGuestById(row.guest_id).catch(() => {});
                        }
                    }
                    useServicesStore.setState((state: any) => ({
                        bicycleRecords: [mapped, ...state.bicycleRecords.filter((r: any) => r.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Bicycle patch failed, reloading:', error);
                    fallbackReload(servicesLoadFromSupabase, 'bicycle');
                }
            }),
        };

        // Subscribe to haircut changes
        const haircutSubscription: SubscriptionOptions = {
            table: 'haircut_visits',
            onChange: (payload) => debouncedWork(`haircut:${(payload.eventType === 'DELETE' ? (payload.old as any)?.id : (payload.new as any)?.id) ?? 'unknown'}`, () => {
                try {
                    const realtimeRow = payload.eventType === 'DELETE' ? payload.old as any : payload.new as any;
                    const serviceDate = realtimeRow?.service_date || (realtimeRow?.served_at ? pacificDateStringFrom(realtimeRow.served_at) : '');
                    const slotTime = normalizeHaircutSlotTime(realtimeRow?.slot_time) ?? null;
                    patchCheckInService(payload, 'haircut', serviceDate, slotTime, realtimeRow?.stylist_name ?? null);
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing haircut id in delete payload');
                        useServicesStore.setState((state: any) => ({
                            haircutRecords: (state.haircutRecords || []).filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing haircut row payload');
                    const mapped = mapHaircutRow(row);
                    const isNew = payload.eventType === 'INSERT';
                    if (row.guest_id) {
                        const guestStore = useGuestsStore.getState();
                        if (!guestStore.guests.some((g) => g.id === row.guest_id)) {
                            guestStore.fetchGuestById(row.guest_id).catch(() => {});
                        }
                    }
                    useServicesStore.setState((state: any) => ({
                        haircutRecords: [mapped, ...(state.haircutRecords || []).filter((r: any) => r.id !== mapped.id)],
                    }));
                    if (isNew && row.guest_id) {
                        const name = resolveGuestName(row.guest_id);
                        const slotLabel = slotTime ? displayHaircutSlotTime(slotTime) : '';
                        const msg = slotLabel && row.stylist_name
                            ? `${name} was signed up for Haircut at ${slotLabel} (${row.stylist_name})`
                            : `${name} joined the Haircut waitlist`;
                        toast(msg, { icon: createElement(Scissors, { size: 18 }), id: `rt-haircut-${row.id}` });
                    }
                } catch (error) {
                    console.error('[RealtimeSync] Haircut patch failed, reloading:', error);
                    fallbackReload(servicesLoadFromSupabase, 'haircut');
                }
            }),
        };

        // Subscribe to guest changes
        const guestSubscription: SubscriptionOptions = {
            table: 'guests',
            onChange: (payload) => debouncedWork('guests', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing guest id in delete payload');
                        useGuestsStore.setState((state: any) => ({
                            guests: state.guests.filter((g: any) => g.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing guest row payload');
                    const mapped = mapGuestRow(row);
                    useGuestsStore.setState((state: any) => ({
                        guests: [mapped, ...state.guests.filter((g: any) => g.id !== mapped.id)],
                    }));
                    // The check-in directory renders snapshot guests: keep the
                    // shelter flag in sync so another device's enroll/unenroll
                    // reflects without waiting for the next reconcile.
                    if (row.shelter_guest !== undefined) {
                        const flag = row.shelter_guest === true;
                        useCheckInStore.setState((state: any) => {
                            const prev = state?.guestsById?.[mapped.id];
                            if (!prev || Boolean((prev as any).shelterGuest) === flag) return state;
                            const next = { ...prev, shelterGuest: flag };
                            const entry = state?.searchIndex?.byId?.get?.(mapped.id);
                            if (entry) entry.guest = next;
                            return {
                                guests: (state.guests || []).map((g: any) => (g?.id === mapped.id ? next : g)),
                                guestsById: { ...(state.guestsById || {}), [mapped.id]: next },
                            };
                        });
                    }
                } catch (error) {
                    console.error('[RealtimeSync] Guest patch failed, reloading:', error);
                    fallbackReload(guestsLoadFromSupabase, 'guest');
                }
            }),
        };

        // Subscribe to guest warnings changes
        const warningSubscription: SubscriptionOptions = {
            table: 'guest_warnings',
            onChange: (payload) => debouncedWork('warnings', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing warning id in delete payload');
                        useGuestsStore.setState((state: any) => ({
                            warnings: state.warnings.filter((w: any) => w.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing warning row payload');
                    const mapped = mapGuestWarningRow(row);
                    useGuestsStore.setState((state: any) => ({
                        warnings: [mapped, ...state.warnings.filter((w: any) => w.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Warning patch failed, reloading:', error);
                    fallbackReload(guestsLoadWarnings, 'warning');
                }
            }),
        };

        // Subscribe to guest proxies changes
        const proxySubscription: SubscriptionOptions = {
            table: 'guest_proxies',
            onChange: (payload) => debouncedWork('proxies', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing proxy id in delete payload');
                        useGuestsStore.setState((state: any) => ({
                            guestProxies: state.guestProxies.filter((p: any) => p.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing proxy row payload');
                    const mapped = mapGuestProxyRow(row);
                    useGuestsStore.setState((state: any) => ({
                        guestProxies: [mapped, ...state.guestProxies.filter((p: any) => p.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Proxy patch failed, reloading:', error);
                    fallbackReload(guestsLoadProxies, 'proxy');
                }
            }),
        };

        const familySubscription: SubscriptionOptions = {
            table: 'guest_families',
            onChange: (payload) => debouncedWork('families', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing family id in delete payload');
                        useGuestsStore.setState((state: any) => ({
                            guestFamilies: state.guestFamilies.filter((f: any) => f.id !== deletedId),
                            guestFamilyMembers: state.guestFamilyMembers.filter((m: any) => m.familyId !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing family row payload');
                    const mapped = mapGuestFamilyRow(row);
                    useGuestsStore.setState((state: any) => ({
                        guestFamilies: [mapped, ...state.guestFamilies.filter((f: any) => f.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Family patch failed, reloading:', error);
                    fallbackReload(guestsLoadFamilies, 'family');
                }
            }),
        };

        const familyMemberSubscription: SubscriptionOptions = {
            table: 'guest_family_members',
            onChange: (payload) => debouncedWork('familyMembers', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing family member id in delete payload');
                        useGuestsStore.setState((state: any) => ({
                            guestFamilyMembers: state.guestFamilyMembers.filter((m: any) => m.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing family member row payload');
                    const mapped = mapGuestFamilyMemberRow(row);
                    useGuestsStore.setState((state: any) => ({
                        guestFamilyMembers: [
                            mapped,
                            ...state.guestFamilyMembers.filter((m: any) => m.id !== mapped.id && m.guestId !== mapped.guestId),
                        ],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Family member patch failed, reloading:', error);
                    fallbackReload(guestsLoadFamilies, 'family_member');
                }
            }),
        };

        // Subscribe to guest reminders changes
        const reminderSubscription: SubscriptionOptions = {
            table: 'guest_reminders',
            onChange: (payload) => debouncedWork('reminders', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing reminder id in delete payload');
                        useRemindersStore.setState((state: any) => ({
                            reminders: state.reminders.filter((r: any) => r.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing reminder row payload');
                    const mapped = mapGuestReminderRow(row);
                    useRemindersStore.setState((state: any) => ({
                        reminders: [mapped, ...state.reminders.filter((r: any) => r.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Reminder patch failed, reloading:', error);
                    fallbackReload(remindersLoadFromSupabase, 'reminder');
                }
            }),
        };

        // Subscribe to blocked slots changes (affects shower/laundry availability)
        const blockedSlotSubscription: SubscriptionOptions = {
            table: 'blocked_slots',
            onChange: () => debouncedWork('blockedSlots', blockedSlotsFetch),
        };

        // Subscribe to daily notes changes
        const dailyNoteSubscription: SubscriptionOptions = {
            table: 'daily_notes',
            onChange: (payload) => debouncedWork('dailyNotes', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing daily note id in delete payload');
                        useDailyNotesStore.setState((state: any) => ({
                            notes: state.notes.filter((n: any) => n.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing daily note row payload');
                    const mapped = mapDailyNoteRow(row);
                    useDailyNotesStore.setState((state: any) => ({
                        notes: [mapped, ...state.notes.filter((n: any) => n.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Daily note patch failed, reloading:', error);
                    fallbackReload(dailyNotesLoadFromSupabase, 'daily_note');
                }
            }),
        };

        // Subscribe to donations changes
        const donationSubscription: SubscriptionOptions = {
            table: 'donations',
            onChange: (payload) => debouncedWork('donations', () => {
                try {
                    if (payload.eventType === 'DELETE') {
                        const deletedId = (payload.old as any)?.id;
                        if (!deletedId) throw new Error('missing donation id in delete payload');
                        useDonationsStore.setState((state: any) => ({
                            donationRecords: state.donationRecords.filter((d: any) => d.id !== deletedId),
                        }));
                        return;
                    }
                    const row = payload.new as any;
                    if (!row?.id) throw new Error('missing donation row payload');
                    const mapped = mapDonationRow(row);
                    useDonationsStore.setState((state: any) => ({
                        donationRecords: [mapped, ...state.donationRecords.filter((d: any) => d.id !== mapped.id)],
                    }));
                } catch (error) {
                    console.error('[RealtimeSync] Donation patch failed, reloading:', error);
                    fallbackReload(donationsLoadFromSupabase, 'donation');
                }
            }),
        };

        // Store unsubscribe functions
        subscriptionsRef.current = [subscribeToTables([
            showerSubscription,
            laundrySubscription,
            mealSubscription,
            familyMealSubscription,
            bicycleSubscription,
            haircutSubscription,
            guestSubscription,
            warningSubscription,
            proxySubscription,
            familySubscription,
            familyMemberSubscription,
            reminderSubscription,
            blockedSlotSubscription,
            dailyNoteSubscription,
            donationSubscription,
        ], 'operations', (status) => {
            useCheckInStore.setState({ realtimeConnected: status === 'SUBSCRIBED' });
            if (status === 'SUBSCRIBED') {
                debouncedWork('serviceReconcile', servicesLoadFromSupabase);
                debouncedWork('blockedSlots', blockedSlotsFetch);
            }
        })];


        // Cleanup on unmount
        return () => {
            if (realtimeDebugEnabled) {
                console.log('[RealtimeSync] Cleaning up realtime subscriptions');
            }
            for (const key of Object.keys(refreshTimeouts)) {
                const t = refreshTimeouts[key];
                if (t) clearTimeout(t);
            }
            subscriptionsRef.current.forEach(unsub => unsub());
            subscriptionsRef.current = [];
            isSetupRef.current = false;
            useCheckInStore.setState({ realtimeConnected: false });
        };
    }, [
        servicesLoadFromSupabase,
        mealsLoadFromSupabase,
        guestsLoadFromSupabase,
        guestsLoadWarnings,
        guestsLoadProxies,
        guestsLoadFamilies,
        remindersLoadFromSupabase,
        blockedSlotsFetch,
        dailyNotesLoadFromSupabase,
        donationsLoadFromSupabase,
    ]);
}

/**
 * Provider component that sets up realtime sync.
 * Wrap your app with this component to enable realtime updates.
 */
export function RealtimeSyncProvider({ children }: { children: React.ReactNode }) {
    useRealtimeSync();
    return <>{children}</>;
}
