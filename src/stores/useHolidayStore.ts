import { holidayAllocationDate, holidayRosterProgress, holidayToyCount } from '@/lib/holiday/distribution';
import type { HolidayStatusFilter } from '@/lib/holiday/rosterStatusFilterPreference';
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { holidayRosterQuery, normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import {
    HolidayChild,
    HolidayCheckInDetails,
    HolidayCheckInResult,
    HolidayFraudFlag,
    HolidayRegistration,
    HolidayRegistrationInput,
    HolidaySummaryMetrics,
} from '@/types/holiday';
import {
    calculateRecommendedCards,
    getHolidayAgeGroup,
    getTeenCardCountForAge,
    isTeen14Plus,
    resolveHolidayChildAge,
} from '@/lib/holiday/ageGroups';
import { HOLIDAY_WAITLIST_TIME_SLOT } from '@/lib/holiday/constants';
import { summarizeHolidayCardNumbers } from '@/lib/holiday/giftCardBrands';
import type { HolidayGiftCardSummary } from '@/types/holiday';

function areHolidayGiftCardsEqual(
    prevCards: HolidayGiftCardSummary[] | undefined,
    nextCards: HolidayGiftCardSummary[] | undefined
): boolean {
    const a = prevCards ?? [];
    const b = nextCards ?? [];
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const ca = a[i];
        const cb = b[i];
        if (
            ca.kind !== cb.kind ||
            ca.brand !== cb.brand ||
            (ca.brandName ?? null) !== (cb.brandName ?? null) ||
            ca.amount !== cb.amount
        ) {
            return false;
        }
    }
    return true;
}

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

function areHolidayFraudFlagsEqual(
    prevFlags: HolidayFraudFlag[] | undefined,
    nextFlags: HolidayFraudFlag[] | undefined
): boolean {
    const a = prevFlags ?? [];
    const b = nextFlags ?? [];
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i].code !== b[i].code || a[i].severity !== b[i].severity || a[i].message !== b[i].message) {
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
        prev.recordedCardCount === next.recordedCardCount &&
        Boolean(prev.cardsCompleted) === Boolean(next.cardsCompleted) &&
        (prev.reviewStatus ?? 'none') === (next.reviewStatus ?? 'none') &&
        (prev.reviewedAt ?? null) === (next.reviewedAt ?? null) &&
        (prev.reviewedBy ?? null) === (next.reviewedBy ?? null) &&
        areHolidayFraudFlagsEqual(prev.fraudFlags, next.fraudFlags) &&
        areHolidayGiftCardsEqual(prev.giftCards, next.giftCards) &&
        (prev.notes ?? null) === (next.notes ?? null) &&
        (prev.checkedInAt ?? null) === (next.checkedInAt ?? null) &&
        (prev.checkedInBy ?? null) === (next.checkedInBy ?? null) &&
        prev.updatedAt === next.updatedAt &&
        Boolean(prev.shopperToken) === Boolean(next.shopperToken) &&
        areHolidayChildrenEqual(prev.children, next.children)
    );
}

export class DuplicateHolidayCardError extends Error {}

let activeLoadPromise: Promise<void> | null = null;
let latestLoadSeq = 0;
let mutationVersion = 0;

interface LoadFromSupabaseOptions {
    force?: boolean;
}

interface HolidayStoreState {
    registrations: HolidayRegistration[];
    isLoading: boolean;
    isLoaded: boolean;
    loadFailed: boolean;
    selectedSlotFilter: string | null;
    searchQuery: string;
    statusFilter: HolidayStatusFilter;

    ensureLoaded: () => Promise<void>;
    loadFromSupabase: (options?: LoadFromSupabaseOptions) => Promise<void>;
    checkInRegistration: (
        id: string,
        data: HolidayCheckInDetails
    ) => Promise<HolidayCheckInResult | false>;
    setCardsCompleted: (id: string, cardsCompleted: boolean, expectedUpdatedAt: string) => Promise<boolean>;
    reviewRegistration: (id: string, action: 'approve' | 'cancel') => Promise<boolean>;
    undoCheckIn: (id: string, expectedUpdatedAt: string) => Promise<boolean>;
    updateRegistration: (id: string, updates: Partial<HolidayRegistration>) => Promise<boolean>;
    updateFamilyRegistration: (id: string, input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
    deleteRegistration: (id: string) => Promise<boolean>;
    addWalkInRegistration: (input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
    addWaitlistRegistration: (input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
    setSelectedSlotFilter: (slot: string | null) => void;
    setSearchQuery: (query: string) => void;
    setStatusFilter: (filter: HolidayStatusFilter) => void;
}

export const useHolidayStore = create<HolidayStoreState>()(
    devtools(
        immer((set, get) => ({
            registrations: [],
            isLoading: false,
            isLoaded: false,
            loadFailed: false,
            selectedSlotFilter: null,
            searchQuery: '',
            statusFilter: 'all',

            ensureLoaded: async () => {
                if (get().isLoaded || get().isLoading) return;
                await get().loadFromSupabase();
            },

            loadFromSupabase: async (options) => {
                if (!options?.force && activeLoadPromise) {
                    return activeLoadPromise;
                }

                if (!get().isLoaded) {
                    set((state) => {
                        state.isLoading = true;
                    });
                }

                const mySeq = ++latestLoadSeq;
                const startMutationVersion = mutationVersion;
                const loadPromise = (async () => {
                    try {
                        let res = await fetch('/api/holiday/staff/registrations');
                        if (res.status === 403) {
                            res = await fetch('/api/holiday/report');
                        }
                        if (!res.ok) {
                            throw new Error('Registration request failed (' + res.status + ')');
                        }

                        const json = await res.json();
                        // Do not overwrite newer check-ins, walk-ins, edits, deletions,
                        // or a newer forced reconciliation load that started after this fetch.
                        if (mySeq !== latestLoadSeq || startMutationVersion !== mutationVersion) {
                            if (mySeq === latestLoadSeq && get().isLoading) {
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

                        if (!anyChanged && current.isLoaded && !current.isLoading && !current.loadFailed) {
                            return;
                        }

                        set((state) => {
                            if (anyChanged || !state.isLoaded) {
                                state.registrations = reconciled;
                            }
                            state.loadFailed = false;
                            state.isLoaded = true;
                            state.isLoading = false;
                        });
                    } catch (error) {
                        console.error('[useHolidayStore] Exception loading data:', error);
                        if (mySeq === latestLoadSeq) {
                            set((state) => {
                                state.isLoading = false;
                                state.loadFailed = true;
                            });
                        }
                    } finally {
                        if (mySeq === latestLoadSeq) {
                            activeLoadPromise = null;
                        }
                    }
                })();

                activeLoadPromise = loadPromise;
                return loadPromise;
            },

            checkInRegistration: async (id, data) => {
                try {
                    const res = await fetch('/api/holiday/staff/check-in', {
                        method: data.editing ? 'PATCH' : 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            id,
                            groceryCards: data.groceryCards,
                            teenCards: data.teenCards,
                            cardNumbers: data.cardNumbers,
                            notes: data.notes,
                            expectedUpdatedAt: data.expectedUpdatedAt,
                            ...(data.cardsCompleted !== undefined ? { cardsCompleted: data.cardsCompleted } : {}),
                        }),
                    });
                    if (!res.ok) {
                        if (res.status === 409 && (await res.json().catch(() => null))?.duplicateCard) {
                            throw new DuplicateHolidayCardError();
                        }
                        await get().loadFromSupabase({ force: true });
                        return false;
                    }

                    // Only show a completed check-in after the server confirms it.
                    const { registration } = await res.json();
                    const saved: HolidayCheckInResult = {
                        status: 'checked_in',
                        checkedInAt: registration.checked_in_at,
                        checkedInBy: registration.checked_in_by,
                        groceryCards: registration.grocery_cards ?? data.cardNumbers?.grocery.length ?? 0,
                        teenCards: registration.teen_cards ?? data.cardNumbers?.teen.length ?? 0,
                        recordedCardCount: data.cardNumbers
                            ? data.cardNumbers.grocery.length + data.cardNumbers.teen.length : 0,
                        cardsCompleted: Boolean(registration.cards_completed),
                        giftCards: summarizeHolidayCardNumbers(data.cardNumbers),
                        notes: registration.notes,
                        updatedAt: registration.updated_at,
                    };
                    mutationVersion++;
                    // A scan can be newer than the roster. Return the committed fields
                    // to the scanner immediately, but never merge different snapshots.
                    const current = get().registrations.find((r) => r.id === id);
                    if (!current || current.updatedAt !== data.expectedUpdatedAt) {
                        void get().loadFromSupabase({ force: true });
                    } else {
                        set((state) => {
                            const item = state.registrations.find((r) => r.id === id);
                            if (item) Object.assign(item, saved);
                        });
                    }
                    return saved;
                } catch (error) {
                    if (error instanceof DuplicateHolidayCardError) throw error;
                    console.error('[useHolidayStore] Exception updating checkin:', error);
                    await get().loadFromSupabase({ force: true });
                    return false;
                }
            },

            setCardsCompleted: async (id, cardsCompleted, expectedUpdatedAt) => {
                try {
                    const res = await fetch('/api/holiday/staff/check-in', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id, cardsCompleted, expectedUpdatedAt }),
                    });
                    if (!res.ok) {
                        await get().loadFromSupabase({ force: true });
                        return false;
                    }
                    const { registration } = await res.json();
                    mutationVersion++;
                    const current = get().registrations.find((r) => r.id === id);
                    if (!current || current.updatedAt !== expectedUpdatedAt) {
                        void get().loadFromSupabase({ force: true });
                    } else {
                        set((state) => {
                            const item = state.registrations.find((r) => r.id === id);
                            if (!item) return;
                            item.cardsCompleted = Boolean(registration.cards_completed);
                            item.updatedAt = registration.updated_at;
                        });
                    }
                    return true;
                } catch {
                    await get().loadFromSupabase({ force: true });
                    return false;
                }
            },

            reviewRegistration: async (id, action) => {
                try {
                    const res = await fetch(`/api/holiday/staff/registrations/${id}/review`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action }),
                    });
                    if (!res.ok) {
                        await get().loadFromSupabase({ force: true });
                        return false;
                    }
                    const { registration } = await res.json();
                    mutationVersion++;
                    set((state) => {
                        const item = state.registrations.find((r) => r.id === id);
                        if (!item || !registration) return;
                        item.status = registration.status;
                        item.reviewStatus = registration.review_status;
                        item.reviewedAt = registration.reviewed_at ?? undefined;
                        item.reviewedBy = registration.reviewed_by ?? undefined;
                        item.updatedAt = registration.updated_at;
                    });
                    return true;
                } catch {
                    await get().loadFromSupabase({ force: true });
                    return false;
                }
            },

            undoCheckIn: async (id, expectedUpdatedAt) => {
                const previousReg = get().registrations.find((r) => r.id === id);
                mutationVersion++;
                set((state) => {
                    const item = state.registrations.find((r) => r.id === id);
                    if (item?.status === 'checked_in' && item.updatedAt === expectedUpdatedAt) {
                        const isWaitlist = item.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT;
                        const recommended = isWaitlist
                            ? { groceryCards: 0, teenCards: 0 }
                            : calculateRecommendedCards(item.children || []);
                        item.status = isWaitlist ? 'waitlisted' : 'registered';
                        item.recordedCardCount = 0;
                        item.cardsCompleted = false;
                        item.giftCards = [];
                        item.checkedInAt = undefined;
                        item.checkedInBy = undefined;
                        item.groceryCards = recommended.groceryCards;
                        item.teenCards = recommended.teenCards;
                        item.notes = undefined;
                    }
                });

                const rollbackAndReconcile = async () => {
                    if (previousReg) {
                        mutationVersion++;
                        set((state) => {
                            const idx = state.registrations.findIndex((r) => r.id === id);
                            if (idx >= 0 && state.registrations[idx].updatedAt === expectedUpdatedAt) {
                                state.registrations[idx] = previousReg;
                            }
                        });
                    }
                    await get().loadFromSupabase({ force: true });
                };

                try {
                    const res = await fetch('/api/holiday/staff/undo-checkin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id, expectedUpdatedAt }),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error undoing checkin:', res.statusText);
                        await rollbackAndReconcile();
                        return false;
                    }
                    const { updatedAt, registration } = await res.json();
                    mutationVersion++;
                    if (get().registrations.find(r => r.id === id)?.updatedAt !== expectedUpdatedAt) {
                        void get().loadFromSupabase({ force: true });
                        return true;
                    }
                    set((state) => {
                        const item = state.registrations.find((r) => r.id === id);
                        if (!item) return;
                        item.updatedAt = registration?.updated_at ?? updatedAt;
                        if (registration) {
                            item.status = registration.status;
                            item.groceryCards = registration.grocery_cards;
                            item.teenCards = registration.teen_cards;
                            item.notes = registration.notes ?? undefined;
                            item.checkedInAt = registration.checked_in_at ?? undefined;
                            item.checkedInBy = registration.checked_in_by ?? undefined;
                            item.recordedCardCount = 0;
                            item.cardsCompleted = false;
                            item.giftCards = [];
                        }
                    });
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception undoing checkin:', error);
                    await rollbackAndReconcile();
                    return false;
                }
            },

            updateRegistration: async (id, updates) => {
                const previousReg = get().registrations.find((r) => r.id === id);
                mutationVersion++;
                set((state) => {
                    const item = state.registrations.find((r) => r.id === id);
                    if (item) {
                        Object.assign(item, updates);
                    }
                });

                const rollbackAndReconcile = async () => {
                    if (previousReg) {
                        mutationVersion++;
                        set((state) => {
                            const idx = state.registrations.findIndex((r) => r.id === id);
                            if (idx >= 0) {
                                state.registrations[idx] = previousReg;
                            }
                        });
                    }
                    await get().loadFromSupabase({ force: true });
                };

                try {
                    const res = await fetch('/api/holiday/staff/notes', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id, notes: updates.notes }),
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error updating notes:', res.statusText);
                        await rollbackAndReconcile();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception updating registration:', error);
                    await rollbackAndReconcile();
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
                const currentList = get().registrations;
                const previousIndex = currentList.findIndex((r) => r.id === id);
                const previousReg = previousIndex >= 0 ? currentList[previousIndex] : undefined;
                mutationVersion++;
                set((state) => {
                    state.registrations = state.registrations.filter((r) => r.id !== id);
                });

                const rollbackAndReconcile = async () => {
                    if (previousReg) {
                        mutationVersion++;
                        set((state) => {
                            if (!state.registrations.some((r) => r.id === id)) {
                                const insertAt = Math.min(previousIndex, state.registrations.length);
                                state.registrations.splice(insertAt, 0, previousReg);
                            }
                        });
                    }
                    await get().loadFromSupabase({ force: true });
                };

                try {
                    const res = await fetch(`/api/holiday/staff/registrations/${id}`, {
                        method: 'DELETE',
                    });

                    if (!res.ok) {
                        console.error('[useHolidayStore] Error deleting registration:', res.statusText);
                        await rollbackAndReconcile();
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('[useHolidayStore] Exception deleting registration:', error);
                    await rollbackAndReconcile();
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

            addWaitlistRegistration: async (input) => {
                try {
                    const res = await fetch('/api/holiday/staff/waitlist', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(input),
                    });

                    if (!res.ok) {
                        const body = await res.json().catch(() => null);
                        console.error(
                            '[useHolidayStore] Error adding waitlist registration:',
                            res.status,
                            res.statusText,
                            body
                        );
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
                    console.error('[useHolidayStore] Exception adding waitlist registration:', error);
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

export function selectHolidayMetrics(
    registrations: HolidayRegistration[],
    referenceDate?: Date | string
): HolidaySummaryMetrics {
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
    let totalToyCount = 0;
    let toysHandedOutCount = 0;
    let teen14PlusCheckedInCount = 0;
    let checkedInGroceryCardsCount = 0;
    let checkedInTeenCardsCount = 0;
    let checkedInInfantsCount = 0;
    let checkedInToddlersCount = 0;
    let checkedInChildrenCount = 0;
    let checkedInTeen13Count = 0;
    let checkedInTeen14Count = 0;
    let checkedInTeen15Count = 0;
    let checkedInTeen16To18Count = 0;

    for (const reg of registrations) {
        if (reg.status === 'cancelled' || reg.status === 'waitlisted') continue;
        const isCheckedIn = reg.status === 'checked_in';
        if (isCheckedIn) {
            checkedInCount++;
        } else {
            pendingCount++;
        }

        const children = reg.children || [];
        const allocationDate = holidayAllocationDate(reg, referenceDate);
        let regPlannedTeenCards = 0;

        for (const child of children) {
            totalChildrenCount++;

            const age = resolveHolidayChildAge(child, allocationDate);
            regPlannedTeenCards += getTeenCardCountForAge(age);
            if (isTeen14Plus(age)) {
                teen14PlusCount++;
                if (isCheckedIn) {
                    teen14PlusCheckedInCount++;
                }
            }

            switch (getHolidayAgeGroup(age)) {
                case 'infant':
                    infantsCount++;
                    if (isCheckedIn) checkedInInfantsCount++;
                    break;
                case 'toddler':
                    toddlersCount++;
                    if (isCheckedIn) checkedInToddlersCount++;
                    break;
                case 'child':
                    childrenCount++;
                    if (isCheckedIn) checkedInChildrenCount++;
                    break;
                case 'teen_13':
                    teen13Count++;
                    if (isCheckedIn) checkedInTeen13Count++;
                    break;
                case 'teen_14':
                    teen14Count++;
                    if (isCheckedIn) checkedInTeen14Count++;
                    break;
                case 'teen_15':
                    teen15Count++;
                    if (isCheckedIn) checkedInTeen15Count++;
                    break;
                case 'teen_16_18':
                    teen16To18Count++;
                    if (isCheckedIn) checkedInTeen16To18Count++;
                    break;
            }
        }

        const isWaitlist = reg.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT;
        let recordedGrocery = 0;
        let recordedTeen = 0;
        if (Array.isArray(reg.giftCards)) {
            for (const card of reg.giftCards) {
                if (card.kind === 'grocery') recordedGrocery++;
                else if (card.kind === 'teen') recordedTeen++;
            }
        } else if (isCheckedIn) {
            recordedGrocery = reg.groceryCards || 0;
            recordedTeen = reg.teenCards || 0;
        }
        const plannedGrocery = isWaitlist ? 0 : (children.length > 0 ? 1 : 0);
        const plannedTeen = isWaitlist ? 0 : regPlannedTeenCards;

        const toys = holidayToyCount(reg, referenceDate);
        totalToyCount += toys;
        if (isCheckedIn) toysHandedOutCount += toys;

        groceryCardsCount += isCheckedIn
            ? Math.max(plannedGrocery, recordedGrocery)
            : Math.max(reg.groceryCards || 0, plannedGrocery);
        teenCardsCount += isCheckedIn
            ? Math.max(plannedTeen, recordedTeen)
            : Math.max(reg.teenCards || 0, plannedTeen);

        if (isCheckedIn) {
            checkedInGroceryCardsCount += recordedGrocery;
            checkedInTeenCardsCount += recordedTeen;
        }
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
        totalGiftsCount: totalToyCount + teenCardsCount,
        giftsHandedOutCount: toysHandedOutCount + checkedInTeenCardsCount,
        toysHandedOutCount,
        teen14PlusCheckedInCount,
        checkedInGroceryCardsCount,
        checkedInTeenCardsCount,
        checkedInInfantsCount,
        checkedInToddlersCount,
        checkedInChildrenCount,
        checkedInTeen13Count,
        checkedInTeen14Count,
        checkedInTeen15Count,
        checkedInTeen16To18Count,
    };
}

export function selectSlotCounts(registrations: HolidayRegistration[]): Record<string, number> {
    const map: Record<string, number> = {};
    for (const reg of registrations) {
        if (reg.status !== 'cancelled' && reg.status !== 'waitlisted' &&
            reg.timeSlot && reg.timeSlot !== HOLIDAY_WAITLIST_TIME_SLOT) {
            map[reg.timeSlot] = (map[reg.timeSlot] || 0) + 1;
        }
    }
    return map;
}

export function selectFilteredHolidayRegistrations(
    registrations: HolidayRegistration[],
    searchQuery: string,
    slotFilter: string | null,
    statusFilter: HolidayStatusFilter
): HolidayRegistration[] {
    const { text: q, ticket, phoneDigits } = holidayRosterQuery(searchQuery);

    return registrations.filter((r) => {
        if (r.status === 'cancelled' || r.status === 'waitlisted') return false;

        if (statusFilter !== 'all' && holidayRosterProgress(r).status !== statusFilter) {
            return false;
        }

        if (slotFilter && r.timeSlot !== slotFilter) {
            return false;
        }

        if (q) {
            if (ticket !== null && r.ticketNumber === ticket) return true;
            if (r.parentName.toLowerCase().includes(q)) return true;
            if (phoneDigits && normalizeHolidayPhoneDigits(r.phone).includes(phoneDigits)) return true;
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
