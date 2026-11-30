import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import {
    HolidayChild,
    HolidayRegistration,
    HolidayRegistrationInput,
    HolidaySummaryMetrics,
} from '@/types/holiday';
import {
    getHolidayAgeGroup,
    isTeen14Plus,
    resolveHolidayChildAge,
} from '@/lib/holiday/ageGroups';

function areHolidayChildrenEqual(
    prevChildren: HolidayChild[] | undefined,
    nextChildren: HolidayChild[] | undefined
): boolean {
    const a = prevChildren ?? [];
    const b = nextChildren ?? [];
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const ca = a[i];
        const cb = b[i];
        if (
            ca.id !== cb.id ||
            ca.name !== cb.name ||
            (ca.birthdate ?? null) !== (cb.birthdate ?? null) ||
            ca.age !== cb.age ||
            (ca.school ?? null) !== (cb.school ?? null) ||
            (ca.gender ?? null) !== (cb.gender ?? null) ||
            ca.ageGroup !== cb.ageGroup
        ) {
            return false;
        }
    }
    return true;
}

function isSameHolidayRegistrationData(
    prev: HolidayRegistration,
    next: HolidayRegistration
): boolean {
    return (
        prev.id === next.id &&
        prev.ticketNumber === next.ticketNumber &&
        prev.eventYear === next.eventYear &&
        prev.parentName === next.parentName &&
        prev.phone === next.phone &&
        prev.city === next.city &&
        prev.housingStatus === next.housingStatus &&
        prev.incomeRange === next.incomeRange &&
        prev.timeSlot === next.timeSlot &&
        prev.language === next.language &&
        prev.status === next.status &&
        prev.groceryCards === next.groceryCards &&
        prev.teenCards === next.teenCards &&
        (prev.notes ?? null) === (next.notes ?? null) &&
        (prev.checkedInAt ?? null) === (next.checkedInAt ?? null) &&
        (prev.checkedInBy ?? null) === (next.checkedInBy ?? null) &&
        prev.updatedAt === next.updatedAt &&
        Boolean(prev.shopperToken) === Boolean(next.shopperToken) &&
        areHolidayChildrenEqual(prev.children, next.children)
    );
}

let activeLoadPromise: Promise<void> | null = null;
let mutationVersion = 0;



interface HolidayStoreState {
    registrations: HolidayRegistration[];
    isLoading: boolean;
    isLoaded: boolean;
    selectedSlotFilter: string | null;
    searchQuery: string;
    statusFilter: 'all' | 'registered' | 'checked_in';

    ensureLoaded: () => Promise<void>;
    loadFromSupabase: () => Promise<void>;
    checkInRegistration: (
        id: string,
        data: { groceryCards?: number; teenCards?: number; notes?: string; checkedInBy?: string }
    ) => Promise<boolean>;
    undoCheckIn: (id: string) => Promise<boolean>;
    updateRegistration: (id: string, updates: Partial<HolidayRegistration>) => Promise<boolean>;
    updateFamilyRegistration: (id: string, input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
    deleteRegistration: (id: string) => Promise<boolean>;
    addWalkInRegistration: (input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
    setSelectedSlotFilter: (slot: string | null) => void;
    setSearchQuery: (query: string) => void;
    setStatusFilter: (filter: 'all' | 'registered' | 'checked_in') => void;
}

export const useHolidayStore = create<HolidayStoreState>()(
    devtools(
        immer((set, get) => ({
            registrations: [],
            isLoading: false,
            isLoaded: false,
            selectedSlotFilter: null,
            searchQuery: '',
            statusFilter: 'all',

            ensureLoaded: async () => {
                if (get().isLoaded || get().isLoading) return;
                await get().loadFromSupabase();
            },

            loadFromSupabase: async () => {
                if (activeLoadPromise) {
                    return activeLoadPromise;
                }

                if (!get().isLoaded) {
                    set((state) => {
                        state.isLoading = true;
                    });
                }

                const startMutationVersion = mutationVersion;
                activeLoadPromise = (async () => {
                    try {
                        const res = await fetch('/api/holiday/staff/registrations');
                        if (!res.ok) {
                            console.error('[useHolidayStore] Error loading registrations:', res.statusText);
                            if (get().isLoading) {
                                set((state) => {
                                    state.isLoading = false;
                                });
                            }
                            return;
                        }

                        const json = await res.json();
                        // Do not overwrite newer optimistic check-ins, walk-ins, edits, or deletions
                        // that occurred while this refresh was in flight.
                        if (startMutationVersion !== mutationVersion) {
                            if (get().isLoading) {
                                set((state) => {
                                    state.isLoading = false;
                                });
                            }
                            return;
                        }

                        const incoming: HolidayRegistration[] = json.registrations || [];
                        const current = get();
                        const existingById = new Map<string, HolidayRegistration>();
                        for (const reg of current.registrations) {
                            existingById.set(reg.id, reg);
                        }

                        let anyChanged = current.registrations.length !== incoming.length;
                        const reconciled = incoming.map((nextReg, index) => {
                            const existing = existingById.get(nextReg.id);
                            if (existing && isSameHolidayRegistrationData(existing, nextReg)) {
                                if (current.registrations[index] !== existing) {
                                    anyChanged = true;
                                }
                                return existing;
                            }
                            anyChanged = true;
                            return nextReg;
                        });

                        if (!anyChanged && current.isLoaded && !current.isLoading) {
                            return;
                        }

                        set((state) => {
                            if (anyChanged || !state.isLoaded) {
                                state.registrations = reconciled;
                            }
                            state.isLoaded = true;
                            state.isLoading = false;
                        });
                    } catch (error) {
                        console.error('[useHolidayStore] Exception loading data:', error);
                        if (get().isLoading) {
                            set((state) => {
                                state.isLoading = false;
                            });
                        }
                    } finally {
                        activeLoadPromise = null;
                    }
                })();

                return activeLoadPromise;
            },

            checkInRegistration: async (id, data) => {
                mutationVersion++;
                const now = new Date().toISOString();
                set((state) => {
                    const item = state.registrations.find((r) => r.id === id);
                    if (item) {
                        item.status = 'checked_in';
                        item.checkedInAt = now;
                        if (data.checkedInBy) item.checkedInBy = data.checkedInBy;
                        if (typeof data.groceryCards === 'number') item.groceryCards = data.groceryCards;
                        if (typeof data.teenCards === 'number') item.teenCards = data.teenCards;
                        if (typeof data.notes === 'string') item.notes = data.notes;
                    }
                });

                try {
                    const res = await fetch('/api/holiday/staff/check-in', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            id,
                            groceryCards: data.groceryCards,
                            teenCards: data.teenCards,
                            notes: data.notes,
                        }),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error checking in:', res.statusText);
                        await get().loadFromSupabase();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception updating checkin:', error);
                    await get().loadFromSupabase();
                    return false;
                }
            },

            undoCheckIn: async (id) => {
                mutationVersion++;
                set((state) => {
                    const item = state.registrations.find((r) => r.id === id);
                    if (item) {
                        item.status = 'registered';
                        item.checkedInAt = undefined;
                    }
                });

                try {
                    const res = await fetch('/api/holiday/staff/undo-checkin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id }),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error undoing checkin:', res.statusText);
                        await get().loadFromSupabase();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception undoing checkin:', error);
                    await get().loadFromSupabase();
                    return false;
                }
            },

            updateRegistration: async (id, updates) => {
                mutationVersion++;
                set((state) => {
                    const item = state.registrations.find((r) => r.id === id);
                    if (item) {
                        Object.assign(item, updates);
                    }
                });

                try {
                    const res = await fetch('/api/holiday/staff/notes', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id, notes: updates.notes }),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error updating notes:', res.statusText);
                        await get().loadFromSupabase();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception updating registration:', error);
                    await get().loadFromSupabase();
                    return false;
                }
            },

            updateFamilyRegistration: async (id, input) => {
                try {
                    const res = await fetch(`/api/holiday/staff/registrations/${id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(input),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error updating family registration:', res.statusText);
                        const json = await res.json().catch(() => null);
                        if (json?.error) {
                            console.error('[useHolidayStore] Update failed:', json.error);
                        }
                        return null;
                    }

                    const json = await res.json();
                    const updated = json.registration as HolidayRegistration;
                    if (!updated) return null;

                    mutationVersion++;
                    set((state) => {
                        const idx = state.registrations.findIndex((r) => r.id === id);
                        if (idx >= 0) {
                            state.registrations[idx] = updated;
                        }
                    });

                    return updated;
                } catch (error) {
                    console.error('[useHolidayStore] Exception updating family registration:', error);
                    return null;
                }
            },

            deleteRegistration: async (id) => {
                mutationVersion++;
                set((state) => {
                    state.registrations = state.registrations.filter((r) => r.id !== id);
                });

                try {
                    const res = await fetch(`/api/holiday/staff/registrations/${id}`, {
                        method: 'DELETE',
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error deleting registration:', res.statusText);
                        await get().loadFromSupabase();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception deleting registration:', error);
                    await get().loadFromSupabase();
                    return false;
                }
            },

            addWalkInRegistration: async (input) => {
                try {
                    const res = await fetch('/api/holiday/staff/walk-in', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(input),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error adding walk-in:', res.statusText);
                        return null;
                    }

                    const json = await res.json();
                    const newReg = json.registration as HolidayRegistration;
                    if (!newReg) return null;

                    mutationVersion++;
                    set((state) => {
                        const exists = state.registrations.some((r) => r.id === newReg.id);
                        if (!exists) {
                            state.registrations.push(newReg);
                        }
                    });

                    return newReg;
                } catch (error) {
                    console.error('[useHolidayStore] Exception adding walk-in:', error);
                    return null;
                }
            },

            setSelectedSlotFilter: (slot) => {
                set((state) => {
                    state.selectedSlotFilter = slot;
                });
            },

            setSearchQuery: (query) => {
                set((state) => {
                    state.searchQuery = query;
                });
            },

            setStatusFilter: (filter) => {
                set((state) => {
                    state.statusFilter = filter;
                });
            },
        }))
    )
);

export function selectHolidayMetrics(registrations: HolidayRegistration[]): HolidaySummaryMetrics {
    let checkedInCount = 0;
    let pendingCount = 0;
    let infantsCount = 0;
    let toddlersCount = 0;
    let childrenCount = 0;
    let teen13Count = 0;
    let teen14Count = 0;
    let teen15Count = 0;
    let teen16To18Count = 0;
    let totalChildrenCount = 0;
    let teen14PlusCount = 0;
    let groceryCardsCount = 0;
    let teenCardsCount = 0;

    for (const reg of registrations) {
        if (reg.status === 'cancelled') continue;
        if (reg.status === 'checked_in') {
            checkedInCount++;
        } else {
            pendingCount++;
        }

        const children = reg.children || [];
        let regTeen14Plus = 0;

        for (const child of children) {
            totalChildrenCount++;
            const age = resolveHolidayChildAge(child);
            if (isTeen14Plus(age)) {
                teen14PlusCount++;
                regTeen14Plus++;
            }

            switch (getHolidayAgeGroup(age)) {
                case 'infant':
                    infantsCount++;
                    break;
                case 'toddler':
                    toddlersCount++;
                    break;
                case 'child':
                    childrenCount++;
                    break;
                case 'teen_13':
                    teen13Count++;
                    break;
                case 'teen_14':
                    teen14Count++;
                    break;
                case 'teen_15':
                    teen15Count++;
                    break;
                case 'teen_16_18':
                    teen16To18Count++;
                    break;
            }
        }

        const effectiveTeenCards =
            reg.status === 'checked_in'
                ? reg.teenCards || 0
                : Math.max(reg.teenCards || 0, regTeen14Plus);

        groceryCardsCount += reg.groceryCards || 0;
        teenCardsCount += effectiveTeenCards;
    }

    return {
        totalRegistrations: checkedInCount + pendingCount,
        checkedInCount,
        pendingCount,
        infantsCount,
        toddlersCount,
        childrenCount,
        teen13Count,
        teen14Count,
        teen15Count,
        teen16To18Count,
        totalChildrenCount,
        teen14PlusCount,
        groceryCardsCount,
        teenCardsCount,
    };
}

export function selectSlotCounts(registrations: HolidayRegistration[]): Record<string, number> {
    const map: Record<string, number> = {};
    for (const reg of registrations) {
        if (reg.status !== 'cancelled' && reg.timeSlot) {
            map[reg.timeSlot] = (map[reg.timeSlot] || 0) + 1;
        }
    }
    return map;
}

export function selectFilteredHolidayRegistrations(
    registrations: HolidayRegistration[],
    searchQuery: string,
    slotFilter: string | null,
    statusFilter: 'all' | 'registered' | 'checked_in'
): HolidayRegistration[] {
    const q = searchQuery.trim().toLowerCase();
    const qNum = parseInt(q.replace('#', ''), 10);

    return registrations.filter((r) => {
        if (r.status === 'cancelled') return false;

        if (statusFilter !== 'all' && r.status !== statusFilter) {
            return false;
        }

        if (slotFilter && r.timeSlot !== slotFilter) {
            return false;
        }

        if (q) {
            if (!isNaN(qNum) && r.ticketNumber === qNum) return true;
            if (r.parentName.toLowerCase().includes(q)) return true;
            if (r.phone.includes(q)) return true;
            if (r.city.toLowerCase().includes(q)) return true;
            if (r.notes && r.notes.toLowerCase().includes(q)) return true;
            if (r.children && r.children.some((c) => c.name.toLowerCase().includes(q) || (c.school && c.school.toLowerCase().includes(q)))) {
                return true;
            }
            return false;
        }

        return true;
    });
}
