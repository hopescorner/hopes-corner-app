'use client';

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { WALMART_SHOWER_GC_SEASON_LIMIT, type ShowerWalmartGiftCard, type WalmartShowerGCStaff } from '@/lib/showers/walmartGiftCards';

interface ShowerGiftCardsState {
    season: string | null;
    limit: number;
    records: ShowerWalmartGiftCard[];
    byGuestId: Record<string, ShowerWalmartGiftCard>;
    isLoading: boolean;
    isLoaded: boolean;
    error: string | null;

    loadForSeason: (season: string, opts?: { force?: boolean }) => Promise<void>;
    issueCard: (input: {
        guestId: string;
        showerReservationId?: string | null;
        serial: string;
        handedOutBy: WalmartShowerGCStaff;
    }) => Promise<{ ok: true; record: ShowerWalmartGiftCard } | { ok: false; error: string }>;
    undoCard: (guestId: string, season?: string) => Promise<{ ok: true } | { ok: false; error: string }>;
    getCardForGuest: (guestId: string | undefined | null) => ShowerWalmartGiftCard | undefined;
}

function buildGuestMap(records: ShowerWalmartGiftCard[]): Record<string, ShowerWalmartGiftCard> {
    const map: Record<string, ShowerWalmartGiftCard> = {};
    for (const record of records) {
        map[record.guestId] = record;
    }
    return map;
}

let activeLoadRequest = 0;

export const useShowerGiftCardsStore = create<ShowerGiftCardsState>()(
    immer((set, get) => ({
        season: null,
        limit: WALMART_SHOWER_GC_SEASON_LIMIT,
        records: [],
        byGuestId: {},
        isLoading: false,
        isLoaded: false,
        error: null,

        loadForSeason: async (season, opts = {}) => {
            const state = get();
            if (!opts.force && state.isLoaded && state.season === season) return;
            if (!opts.force && state.isLoading && state.season === season) return;

            const requestId = ++activeLoadRequest;
            set((draft) => {
                draft.isLoading = true;
                draft.error = null;
                draft.season = season;
            });

            try {
                const response = await fetch(`/api/showers/gift-cards?season=${encodeURIComponent(season)}`, {
                    cache: 'no-store',
                });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(data.error || 'Could not load Walmart gift cards.');
                }
                const payload = (await response.json()) as {
                    season: string | null;
                    limit?: number;
                    records: ShowerWalmartGiftCard[];
                };
                if (requestId !== activeLoadRequest) return;
                const records = Array.isArray(payload.records) ? payload.records : [];
                set((draft) => {
                    draft.season = payload.season ?? season;
                    draft.limit = typeof payload.limit === 'number' && payload.limit > 0
                        ? payload.limit
                        : WALMART_SHOWER_GC_SEASON_LIMIT;
                    draft.records = records;
                    draft.byGuestId = buildGuestMap(records);
                    draft.isLoading = false;
                    draft.isLoaded = true;
                    draft.error = null;
                });
            } catch (err) {
                if (requestId !== activeLoadRequest) return;
                set((draft) => {
                    draft.isLoading = false;
                    draft.error = err instanceof Error ? err.message : 'Could not load Walmart gift cards.';
                });
            }
        },

        issueCard: async ({ guestId, showerReservationId, serial, handedOutBy }) => {
            try {
                const response = await fetch('/api/showers/gift-cards', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ guestId, showerReservationId, serial, handedOutBy }),
                });
                const payload = await response.json().catch(() => ({}));
                if (!response.ok) {
                    return { ok: false, error: payload.error || 'Could not save Walmart gift card.' };
                }
                const record = payload.record as ShowerWalmartGiftCard;
                set((draft) => {
                    draft.season = record.season;
                    draft.records = [record, ...draft.records.filter((item) => item.guestId !== record.guestId)];
                    draft.byGuestId[record.guestId] = record;
                    draft.isLoaded = true;
                });
                return { ok: true, record };
            } catch (err) {
                return {
                    ok: false,
                    error: err instanceof Error ? err.message : 'Network error saving gift card.',
                };
            }
        },

        undoCard: async (guestId, season) => {
            const targetSeason = season ?? get().season;
            if (!targetSeason) return { ok: false, error: 'Missing gift card season.' };
            try {
                const response = await fetch(
                    `/api/showers/gift-cards/${encodeURIComponent(guestId)}?season=${encodeURIComponent(targetSeason)}`,
                    { method: 'DELETE' },
                );
                const payload = await response.json().catch(() => ({}));
                if (!response.ok) {
                    return { ok: false, error: payload.error || 'Could not remove Walmart gift card.' };
                }
                set((draft) => {
                    draft.records = draft.records.filter((item) => item.guestId !== guestId);
                    delete draft.byGuestId[guestId];
                });
                return { ok: true };
            } catch (err) {
                return {
                    ok: false,
                    error: err instanceof Error ? err.message : 'Network error removing gift card.',
                };
            }
        },

        getCardForGuest: (guestId) => {
            if (!guestId) return undefined;
            return get().byGuestId[guestId];
        },
    })),
);
