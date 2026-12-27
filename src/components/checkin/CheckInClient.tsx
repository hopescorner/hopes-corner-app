'use client';

import { Suspense, use, useState, useMemo, useCallback, useEffect, useRef, useDeferredValue, useTransition, useSyncExternalStore } from 'react';
import { AlertTriangle, Search, UserPlus, X, Users } from 'lucide-react';
import { useGuestsStore, Guest } from '@/stores/useGuestsStore';
import { getGuestsMap } from '@/lib/utils/guestLookup';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useRemindersStore } from '@/stores/useRemindersStore';
import { useDailyNotesStore } from '@/stores/useDailyNotesStore';
import { flexibleNameSearch } from '@/lib/utils/flexibleNameSearch';
import { findFuzzySuggestions, type FuzzySuggestion } from '@/lib/utils/fuzzyMatch';
import { GuestCard } from '@/components/guests/GuestCard';
import { ServiceStatusOverview } from '@/components/checkin/ServiceStatusOverview';
import { MealServiceTimer } from '@/components/checkin/MealServiceTimer';
import { TodayStats } from '@/components/checkin/TodayStats';
import { LiveConnectionPill } from '@/components/checkin/LiveConnectionPill';
import { RecentCheckinsBar } from '@/components/checkin/RecentCheckinsBar';
import { UndoTray } from '@/components/checkin/UndoTray';
import { RunningTurkey } from '@/components/checkin/RunningTurkey';
import { useModalStore } from '@/stores/useModalStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { useTodayStatusMaps } from '@/stores/selectors/todayStatusSelectors';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';
import { useShallow } from 'zustand/react/shallow';
import { useWindowVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { useSecretTap } from '@/hooks/useSecretTap';
import dynamic from 'next/dynamic';
import { useCheckInStore } from '@/stores/useCheckInStore';
import { getServiceBookingBlock } from '@/lib/checkin/serviceBookingBlock';
import { useWeeklyLaundryLimit } from '@/hooks/useWeeklyLaundryLimit';
import { hydrateLegacyStoresFromSnapshot, snapshotToMealStatusMap } from '@/lib/checkin/legacyAdapter';
import { getEmptyQueue, getPendingCommands, subscribeToQueue, replayOfflineCommands } from '@/lib/checkin/offlineQueue';
import type { CheckInSnapshot } from '@/types/checkin';
import type { PotentialDuplicatePair } from '@/lib/utils/duplicateDetection';
import type { MountainViewWeather } from '@/lib/weather/mountainView';

const PenaltyKickGame = dynamic(
  () => import('@/components/checkin/PenaltyKickGame').then((m) => m.PenaltyKickGame),
  { ssr: false },
);
const GuestCreateModal = dynamic(
    () => import('@/components/guests/GuestCreateModal').then((module) => module.GuestCreateModal),
);
const RealtimeSyncProvider = dynamic(
    () => import('@/components/providers/RealtimeSyncProvider').then((module) => module.RealtimeSyncProvider),
    { ssr: false },
);
const DuplicateGuestResolutionModal = dynamic(
    () => import('@/components/checkin/DuplicateGuestResolutionModal').then((module) => module.DuplicateGuestResolutionModal),
);
const WeatherBadge = dynamic(
    () => import('@/components/checkin/WeatherBadge').then((module) => module.WeatherBadge),
    { ssr: false },
);
const KeyboardShortcutsBar = dynamic(
    () => import('@/components/checkin/KeyboardShortcutsBar').then((module) => module.KeyboardShortcutsBar),
);
const DailyNotesSection = dynamic(
    () => import('@/components/checkin/DailyNotesSection').then((module) => module.DailyNotesSection),
);

// Threshold for disabling animations for better performance
const LARGE_LIST_THRESHOLD = 20;

type SortKey = 'firstName' | 'lastName' | null;
type SortDirection = 'asc' | 'desc';
type DuplicateCandidateIds = { firstGuestId: string; secondGuestId: string };

function CheckInWeather({ forecast }: { forecast?: Promise<MountainViewWeather | null> }) {
    const weather = forecast ? use(forecast) : null;
    return <WeatherBadge initialWeather={weather} />;
}

export default function CheckInClient({
    initialSnapshot,
    weatherPromise,
    v2Enabled = true,
}: {
    initialSnapshot?: CheckInSnapshot | null;
    weatherPromise?: Promise<MountainViewWeather | null>;
    v2Enabled?: boolean;
}) {
    const { t, language, setLanguage } = useLanguage();
    const [searchQuery, setSearchQuery] = useState('');
    const [showCreateModal, setShowCreateModal] = useState(false);
    const snapshotReady = useCheckInStore((s) => s.isReady);
    const [isLoading, setIsLoading] = useState(() => !initialSnapshot && !snapshotReady);
    const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: SortDirection }>({ key: null, direction: 'asc' });
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [defaultLocation, setDefaultLocation] = useState('');
    const [scrollMargin, setScrollMargin] = useState(0);
    const [fuzzySuggestions, setFuzzySuggestions] = useState<FuzzySuggestion[]>([]);
    const [duplicatePairToResolve, setDuplicatePairToResolve] = useState<PotentialDuplicatePair | null>(null);
    const [duplicateCandidateIds, setDuplicateCandidateIds] = useState<DuplicateCandidateIds[]>([]);
    const [, startTransition] = useTransition();
    const searchInputRef = useRef<HTMLInputElement>(null);
    const guestCardRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
    const listContainerRef = useRef<HTMLDivElement>(null);
    const firstSearchMarkRef = useRef(false);
    const firstCreateModalMarkRef = useRef(false);
    const [showPenaltyGame, setShowPenaltyGame] = useState(false);
    const [isMac, setIsMac] = useState(false);
    const handleSecretTap = useSecretTap(() => setShowPenaltyGame(true));

    // Platform glyph for the New Guest shortcut hint (set post-hydration to
    // avoid a server/client mismatch; non-Mac keeps the explicit text form)
    useEffect(() => {
        setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || ''));
    }, []);

    const pending = useSyncExternalStore(subscribeToQueue, getPendingCommands, getEmptyQueue);
    const pendingGuestIds = useMemo(() => new Set(pending.map(cmd => cmd.body.guestId)), [pending]);
    const markPerf = useCallback((name: string) => {
        if (typeof performance === 'undefined') return;
        performance.mark(name);
    }, []);

    // Use deferred value for search to prevent UI jank during typing
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const searching = Boolean(searchQuery.trim());
    const updating = searchQuery !== deferredSearchQuery;
    const searchPanelRef = useRef<HTMLDivElement>(null);
    const resultsRef = useRef<HTMLDivElement>(null);

    const legacyGuests = useGuestsStore((s) => s.guests);
    const warnings = useGuestsStore((s) => s.warnings);
    const guestProxies = useGuestsStore((s) => s.guestProxies);
    const reminders = useRemindersStore((s) => s.reminders);
    const snapshotGuests = useCheckInStore((s) => s.guests);
    const snapshotTodayByGuest = useCheckInStore((s) => s.todayByGuest);
    const snapshotServiceDate = useCheckInStore((s) => s.serviceDate);
    const hydrateCheckIn = useCheckInStore((s) => s.hydrate);
    const searchSnapshotGuests = useCheckInStore((s) => s.searchGuests);
    const snapshotRecentGuests = useCheckInStore((s) => s.recentGuestIds);
    const snapshotLastVisitDates = useCheckInStore((s) => s.lastVisitDateMap);
    const guests: Guest[] = snapshotReady
        ? snapshotGuests as unknown as Guest[]
        : (initialSnapshot?.guests as unknown as Guest[] | undefined) ?? legacyGuests;

    const {
        ensureLoaded: ensureGuestsLoaded,
        loadGuestWarningsFromSupabase,
        loadGuestProxiesFromSupabase,
        loadGuestFamiliesFromSupabase,
    } = useGuestsStore(
        useShallow((s) => ({
            ensureLoaded: s.ensureLoaded,
            loadGuestWarningsFromSupabase: s.loadGuestWarningsFromSupabase,
            loadGuestProxiesFromSupabase: s.loadGuestProxiesFromSupabase,
            loadGuestFamiliesFromSupabase: s.loadGuestFamiliesFromSupabase,
        }))
    );
    const ensureMealsLoaded = useMealsStore((s) => s.ensureLoaded);
    const ensureServicesLoaded = useServicesStore((s) => s.ensureLoaded);
    const ensureBlockedSlotsLoaded = useBlockedSlotsStore((s) => s.ensureLoaded);
    const loadReminders = useRemindersStore((s) => s.loadFromSupabase);
    const { ensureLoaded: ensureDailyNotesLoaded, subscribeToRealtime: subscribeDailyNotes } = useDailyNotesStore(
        useShallow((s) => ({ ensureLoaded: s.ensureLoaded, subscribeToRealtime: s.subscribeToRealtime }))
    );
    const { setShowerPickerGuest, setLaundryPickerGuest, setBicyclePickerGuest } = useModalStore(
        useShallow((s) => ({
            setShowerPickerGuest: s.setShowerPickerGuest,
            setLaundryPickerGuest: s.setLaundryPickerGuest,
            setBicyclePickerGuest: s.setBicyclePickerGuest,
        }))
    );
    const { undoAction, getActionsForGuestToday } = useActionHistoryStore(
        useShallow((s) => ({
            undoAction: s.undoAction,
            getActionsForGuestToday: s.getActionsForGuestToday,
        }))
    );

    const handleSelectRecentGuest = useCallback((recentGuest: Guest) => {
        const query = recentGuest.preferredName || recentGuest.name || `${recentGuest.firstName || ''} ${recentGuest.lastName || ''}`.trim();
        setSearchQuery(query);
        setSelectedId(recentGuest.id);
        searchInputRef.current?.focus();
    }, []);

    // Precomputed status maps for efficient per-guest lookups
    const {
        mealStatus: legacyMealStatus,
        serviceStatus,
        actionStatus,
        recentGuests: legacyRecentGuests,
        lastVisitDates: legacyLastVisitDates,
        nextAvailableShowerSlot,
        nextAvailableLaundrySlot,
        nextAvailableHaircutSlot,
    } = useTodayStatusMaps();
    const laundryLimitGuestIds = useWeeklyLaundryLimit();
    const mealStatus = useMemo(() => snapshotReady
        ? snapshotToMealStatusMap(snapshotTodayByGuest, snapshotServiceDate)
        : legacyMealStatus,
    [snapshotReady, snapshotTodayByGuest, snapshotServiceDate, legacyMealStatus]);

    const recentGuests = snapshotReady ? snapshotRecentGuests : legacyRecentGuests;
    const lastVisitDates = snapshotReady ? snapshotLastVisitDates : legacyLastVisitDates;

    const applySnapshot = useCallback((snapshot: CheckInSnapshot, expectedTodayByGuest?: CheckInSnapshot['todayByGuest']) => {
        if (hydrateCheckIn(snapshot, expectedTodayByGuest)) {
            hydrateLegacyStoresFromSnapshot(snapshot);
        }
    }, [hydrateCheckIn]);

    // Shared function to load all data
    const loadAllData = useCallback(async () => {
        if (initialSnapshot) {
            applySnapshot(initialSnapshot);
            void loadGuestProxiesFromSupabase();
            void loadGuestWarningsFromSupabase();
            void loadGuestFamiliesFromSupabase();
            void ensureBlockedSlotsLoaded?.();
            return;
        }
        if (typeof useCheckInStore.getState === 'function' && useCheckInStore.getState()?.isReady) {
            void loadGuestProxiesFromSupabase();
            void loadGuestWarningsFromSupabase();
            void loadGuestFamiliesFromSupabase();
            void ensureBlockedSlotsLoaded?.();
            return;
        }
        if (v2Enabled) {
            try {
                const response = await fetch('/api/check-in/snapshot', { cache: 'no-store' });
                if (!response.ok) throw new Error(`Snapshot request failed (${response.status})`);
                applySnapshot(await response.json() as CheckInSnapshot);
                void loadGuestProxiesFromSupabase();
                void loadGuestWarningsFromSupabase();
                void loadGuestFamiliesFromSupabase();
                void ensureBlockedSlotsLoaded?.();
                return;
            } catch (error) {
                console.warn('[check-in] Snapshot unavailable; using legacy loader', error);
            }
        }
        await Promise.all([
            ensureGuestsLoaded(),
            loadGuestWarningsFromSupabase(),
            loadGuestProxiesFromSupabase(),
            ensureMealsLoaded(),
            ensureServicesLoaded(),
            ensureBlockedSlotsLoaded(),
            loadReminders(),
            ensureDailyNotesLoaded()
        ]);
    }, [v2Enabled, initialSnapshot, applySnapshot, ensureGuestsLoaded, loadGuestWarningsFromSupabase, loadGuestProxiesFromSupabase, loadGuestFamiliesFromSupabase, ensureMealsLoaded, ensureServicesLoaded, ensureBlockedSlotsLoaded, loadReminders, ensureDailyNotesLoaded]);

    // Initial data load
    useEffect(() => {
        const alreadyReady = Boolean(
            initialSnapshot || (typeof useCheckInStore.getState === 'function' && useCheckInStore.getState()?.isReady)
        );
        const init = async () => {
            if (!alreadyReady) setIsLoading(true);
            try {
                await loadAllData();
            } catch (error) {
                console.error('Failed to load initial data:', error);
            } finally {
                setIsLoading(false);
            }
        };
        init();
    }, [initialSnapshot, loadAllData]);

    // Subscribe to real-time daily notes updates
    useEffect(() => {
        const unsubscribe = subscribeDailyNotes();
        return () => {
            unsubscribe();
        };
    }, [subscribeDailyNotes]);

    const reconcile = useCallback(async () => {
        const countsAtRequestStart = useCheckInStore.getState().todayByGuest;
        try {
            const response = await fetch('/api/check-in/reconcile', { cache: 'no-store' });
            if (response.ok) applySnapshot(await response.json() as CheckInSnapshot, countsAtRequestStart);
        } catch {
            // Realtime remains active; the next reconciliation can recover.
        }
    }, [applySnapshot]);

    const [syncing, setSyncing] = useState(false);
    const replaying = useRef(false);
    const syncPending = useCallback(async () => {
        if (replaying.current || !navigator.onLine) return;
        replaying.current = true;
        setSyncing(true);
        try {
            const { successCount, failCount } = await replayOfflineCommands();
            if (successCount || failCount) await reconcile();
            if (successCount > 0) {
                toast.success(`Synced ${successCount} offline check-in${successCount > 1 ? 's' : ''}`);
            }
            if (failCount > 0) toast.error('Some check-ins could not sync. Check the guest records.');
        } catch {
            toast.error('Could not read pending check-ins. Please retry.');
        } finally {
            replaying.current = false;
            setSyncing(false);
        }
    }, [reconcile]);

    useEffect(() => {
        window.addEventListener('online', syncPending);
        void syncPending();
        return () => window.removeEventListener('online', syncPending);
    }, [syncPending]);

    useEffect(() => {
        if (!snapshotReady) return;
        const timer = window.setTimeout(reconcile, 1500);
        // Realtime events can be missed while the tab is hidden or the device
        // sleeps (dropped websocket); re-reconcile whenever the tab returns so
        // a stale device converges without a manual reload.
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') void reconcile();
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        // A front-desk tab can stay visible all day while its websocket dies
        // silently; a periodic reconcile bounds how stale it can get.
        const interval = window.setInterval(() => {
            if (document.visibilityState === 'visible') void reconcile();
        }, 120_000);
        return () => {
            window.clearTimeout(timer);
            window.clearInterval(interval);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [snapshotReady, reconcile]);

    // Search logic using the migrated flexibleNameSearch (with deferred value)
    // Deduplicate results to prevent duplicate key React errors
    const filteredGuests = useMemo(() => {
        if (!deferredSearchQuery.trim()) {
            return [];
        }
        const results: Guest[] = snapshotReady
            ? searchSnapshotGuests(deferredSearchQuery) as unknown as Guest[]
            : flexibleNameSearch(deferredSearchQuery, guests);
        // Deduplicate by guest ID to prevent React key warnings
        const seen = new Set<string>();
        return results.filter((guest: Guest) => {
            if (!guest || !guest.id || seen.has(guest.id)) {
                return false;
            }
            seen.add(guest.id);
            return true;
        });
    }, [snapshotReady, searchSnapshotGuests, guests, deferredSearchQuery]);

    // Apply sorting
    const sortedGuests = useMemo(() => {
        if (!sortConfig.key) return filteredGuests;

        return [...filteredGuests].sort((a: Guest, b: Guest) => {
            const aValue = ((a[sortConfig.key as keyof Guest] || '') as string).toLowerCase();
            const bValue = ((b[sortConfig.key as keyof Guest] || '') as string).toLowerCase();
            const comparison = aValue.localeCompare(bValue);
            return sortConfig.direction === 'asc' ? comparison : -comparison;
        });
    }, [filteredGuests, sortConfig]);

    const selectedIndex = selectedId ? sortedGuests.findIndex(g => g.id === selectedId) : -1;
    const duplicateCandidatePairs = useMemo(() => {
        const byId = getGuestsMap(guests);
        return duplicateCandidateIds.flatMap(({ firstGuestId, secondGuestId }) => {
            const first = byId.get(firstGuestId);
            const second = byId.get(secondGuestId);
            return first && second ? [{ first, second, reason: 'Exact name match', confidence: 1 }] : [];
        });
    }, [duplicateCandidateIds, guests]);
    const searchDuplicatePairs = useMemo(() => {
        if (!deferredSearchQuery.trim()) return [];
        const resultIds = new Set(sortedGuests.map((guest) => guest.id));
        return duplicateCandidatePairs.filter((pair) => resultIds.has(pair.first.id) && resultIds.has(pair.second.id));
    }, [deferredSearchQuery, duplicateCandidatePairs, sortedGuests]);

    useEffect(() => {
        if (guests.length === 0) return;
        let cancelled = false;
        fetch('/api/check-in/guests/duplicates', { cache: 'no-store' })
            .then(async (response) => {
                if (!response.ok) throw new Error(`Duplicate candidate request failed (${response.status})`);
                return response.json() as Promise<DuplicateCandidateIds[]>;
            })
            .then((pairs) => {
                if (!cancelled) setDuplicateCandidateIds(Array.isArray(pairs) ? pairs : []);
            })
            .catch((error) => console.warn('[check-in] Duplicate candidates unavailable', error));
        return () => { cancelled = true; };
    }, [guests]);

    // Determine if we should use virtualization and disable animations
    const isLargeList = sortedGuests.length > LARGE_LIST_THRESHOLD;

    const warningsCountMap = useMemo(() => {
        if (snapshotReady) return new Map(snapshotGuests.map((guest) => [guest.id, guest.warningCount]));
        const map = new Map<string, number>();
        for (const w of warnings || []) {
            if (!w?.guestId || !w.active) continue;
            map.set(w.guestId, (map.get(w.guestId) || 0) + 1);
        }
        return map;
    }, [snapshotReady, snapshotGuests, warnings]);

    const linkedGuestsCountMap = useMemo(() => {
        if (snapshotReady) return new Map(snapshotGuests.map((guest) => [guest.id, guest.linkedGuestCount]));
        const sets = new Map<string, Set<string>>();
        for (const p of guestProxies || []) {
            if (!p?.guestId || !p?.proxyId) continue;
            if (!sets.has(p.guestId)) sets.set(p.guestId, new Set());
            if (!sets.has(p.proxyId)) sets.set(p.proxyId, new Set());
            sets.get(p.guestId)!.add(p.proxyId);
            sets.get(p.proxyId)!.add(p.guestId);
        }
        const counts = new Map<string, number>();
        sets.forEach((set, id) => counts.set(id, set.size));
        return counts;
    }, [snapshotReady, snapshotGuests, guestProxies]);

    const activeRemindersCountMap = useMemo(() => {
        if (snapshotReady) return new Map(snapshotGuests.map((guest) => [guest.id, guest.reminderCount]));
        const map = new Map<string, number>();
        for (const r of reminders || []) {
            if (!r?.guestId || r.dismissedAt) continue;
            map.set(r.guestId, (map.get(r.guestId) || 0) + 1);
        }
        return map;
    }, [snapshotReady, snapshotGuests, reminders]);

    useEffect(() => {
        if (!isLargeList) return;
        const el = listContainerRef.current;
        if (!el || el.closest('[hidden]')) return;
        const measure = () => setScrollMargin(el.getBoundingClientRect().top + window.scrollY);
        measure();
        // The animated search panel changes the document offset of virtual rows.
        const observer = new ResizeObserver(measure);
        if (searchPanelRef.current) observer.observe(searchPanelRef.current);
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [isLargeList, sortedGuests.length, searchDuplicatePairs.length]);

    const rowVirtualizer = useWindowVirtualizer({
        count: sortedGuests.length,
        estimateSize: () => 190,
        overscan: 10,
        scrollPaddingStart: pending.length ? 150 : 96,
        gap: 16,
        scrollMargin,
    });

    useEffect(() => {
        if (!isLargeList) return;
        if (selectedIndex < 0 || selectedIndex >= sortedGuests.length) return;

        rowVirtualizer.scrollToIndex(selectedIndex, { align: 'auto' });
        const frame = requestAnimationFrame(() => {
            const guest = sortedGuests[selectedIndex];
            if (guest?.id) guestCardRefs.current[guest.id]?.focus();
        });
        return () => cancelAnimationFrame(frame);
    }, [isLargeList, selectedIndex, sortedGuests, rowVirtualizer]);

    // Fuzzy suggestions for when there are no matches (deprioritized to keep typing responsive)
    useEffect(() => {
        if (deferredSearchQuery.trim().length < 2 || filteredGuests.length > 0) {
            setFuzzySuggestions([]);
            return;
        }
        startTransition(() => {
            setFuzzySuggestions(findFuzzySuggestions(deferredSearchQuery, guests, 3));
        });
    }, [deferredSearchQuery, filteredGuests.length, guests, startTransition]);

    const handleShowCreateForm = useCallback(() => {
        if (!firstCreateModalMarkRef.current) {
            firstCreateModalMarkRef.current = true;
            markPerf('checkin:first-create-modal-open');
        }
        const rawSearch = searchQuery.trim();
        let defaultCity = '';
        let workingSearch = rawSearch;

        // Smart suffix handling
        if (rawSearch.toLowerCase().endsWith(' mv')) {
            defaultCity = 'Mountain View';
            workingSearch = rawSearch.slice(0, -3).trim();
        } else if (rawSearch.toLowerCase().endsWith(' mountain view')) {
            defaultCity = 'Mountain View';
            workingSearch = rawSearch.slice(0, -14).trim();
        }

        setSearchQuery(workingSearch); // Clean up the search box
        setDefaultLocation(defaultCity);
        setShowCreateModal(true);
    }, [searchQuery, markPerf]);

    const handleClearSearch = useCallback(() => {
        setSearchQuery('');
        setSelectedId(null);
        searchInputRef.current?.focus();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }, []);

    const handleGuestCreated = useCallback(async () => {
        if (!snapshotReady) return;
        const response = await fetch('/api/check-in/snapshot', { cache: 'no-store' });
        if (response.ok) applySnapshot(await response.json() as CheckInSnapshot);
    }, [snapshotReady, reconcile]);

    const handleMergeGuests = useCallback(async (selection: { keepGuestId: string; duplicateGuestId: string }) => {
        const response = await fetch('/api/check-in/guests/merge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(selection),
        });
        const result = await response.json().catch(() => ({})) as { error?: string; transferredRecords?: number };
        if (!response.ok) {
            const message = result.error || 'Unable to merge guest profiles';
            toast.error(message);
            throw new Error(message);
        }

        const snapshotResponse = await fetch('/api/check-in/reconcile', { cache: 'no-store' });
        if (snapshotResponse.ok) {
            applySnapshot(await snapshotResponse.json() as CheckInSnapshot);
        } else {
            await ensureGuestsLoaded({ force: true });
        }
        setDuplicatePairToResolve(null);
        toast.success(`Duplicate removed and ${result.transferredRecords || 0} related records consolidated.`);
    }, [applySnapshot, ensureGuestsLoaded]);

    const handleDismissDuplicate = useCallback(async (selection: DuplicateCandidateIds) => {
        const response = await fetch('/api/check-in/guests/duplicates/dismiss', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(selection),
        });
        if (!response.ok) {
            const result = await response.json().catch(() => ({})) as { error?: string };
            const message = result.error || 'Unable to save duplicate review';
            toast.error(message);
            throw new Error(message);
        }
        setDuplicateCandidateIds((pairs) => pairs.filter((pair) =>
            !(
                (pair.firstGuestId === selection.firstGuestId && pair.secondGuestId === selection.secondGuestId) ||
                (pair.firstGuestId === selection.secondGuestId && pair.secondGuestId === selection.firstGuestId)
            )
        ));
        setDuplicatePairToResolve(null);
        toast.success('These profiles were marked as different people.');
    }, []);

    const handleSort = (key: SortKey) => {
        setSortConfig(prev => {
            if (prev.key === key) {
                return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
            }
            return { key, direction: 'asc' };
        });
    };

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (searchInputRef.current?.closest('[hidden]')) return;
            // An open booking window owns the keyboard, including Escape.
            if (e.defaultPrevented || e.isComposing || showCreateModal || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
            const target = e.target as HTMLElement;
            const isEditable = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

            // Cmd/Ctrl + K to focus search
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                searchInputRef.current?.focus();
                return;
            }

            // Cmd/Ctrl + Alt + G to open create guest form
            if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === 'g') {
                if (isEditable || showCreateModal) return;
                e.preventDefault();
                handleShowCreateForm();
                return;
            }

            const inSearch = target === searchInputRef.current;
            if (isEditable && !inSearch) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                handleClearSearch();
                return;
            }
            if (updating || searchDuplicatePairs.length || !sortedGuests.length) return;

            const selectResult = (index: number) => {
                const guest = sortedGuests[index];
                setSelectedId(guest?.id ?? null);
                if (!guest) searchInputRef.current?.focus();
                else guestCardRefs.current[guest.id]?.focus();
            };
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectResult(inSearch ? 0 : Math.min(selectedIndex + 1, sortedGuests.length - 1));
                return;
            }
            if (!isEditable) {
                if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    selectResult(Math.max(selectedIndex - 1, -1));
                    return;
                }

                // Use the same pending, restriction and offline handling as a tap.
                if ((e.key === '1' || e.key === '2') && selectedIndex >= 0) {
                    e.preventDefault();
                    if (e.repeat) return;
                    const guest = sortedGuests[selectedIndex];
                    if (mealStatus.get(guest.id)?.hasMeal) {
                        toast.error(`${guest.preferredName || guest.firstName} already has a meal today`);
                    } else {
                        guestCardRefs.current[guest.id]?.querySelector<HTMLButtonElement>(`[data-meal-count="${e.key}"]`)?.click();
                    }
                    return;
                }

                // S - shower picker for selected guest
                if (e.key.toLowerCase() === 's' && selectedIndex >= 0 && sortedGuests[selectedIndex]) {
                    e.preventDefault();
                    const guest = sortedGuests[selectedIndex];
                    const block = getServiceBookingBlock(guest, 'shower', serviceStatus?.get(guest.id));
                    if (block) toast.error(block);
                    else setShowerPickerGuest(guest);
                    return;
                }

                // L - laundry picker for selected guest
                if (e.key.toLowerCase() === 'l' && selectedIndex >= 0 && sortedGuests[selectedIndex]) {
                    e.preventDefault();
                    const guest = sortedGuests[selectedIndex];
                    const block = getServiceBookingBlock(guest, 'laundry', serviceStatus?.get(guest.id), laundryLimitGuestIds.has(guest.id));
                    if (block) toast.error(block);
                    else setLaundryPickerGuest(guest);
                    return;
                }

                // B - bicycle picker for selected guest
                if (e.key.toLowerCase() === 'b' && selectedIndex >= 0 && sortedGuests[selectedIndex]) {
                    e.preventDefault();
                    const guest = sortedGuests[selectedIndex];
                    setBicyclePickerGuest(guest);
                    return;
                }

                // H - history for selected guest
                if (e.key.toLowerCase() === 'h' && selectedIndex >= 0 && sortedGuests[selectedIndex]) {
                    e.preventDefault();
                    const guest = sortedGuests[selectedIndex];
                    const cardEl = guestCardRefs.current[guest.id];
                    if (cardEl) {
                        const historyBtn = cardEl.querySelector('button[title*="history" i]') as HTMLButtonElement | null;
                        historyBtn?.click();
                    }
                    return;
                }

                // U or Z - undo last action for selected guest
                if ((e.key.toLowerCase() === 'u' || e.key.toLowerCase() === 'z') && selectedIndex >= 0 && sortedGuests[selectedIndex]) {
                    e.preventDefault();
                    const guest = sortedGuests[selectedIndex];
                    const actions = getActionsForGuestToday(guest.id);
                    const latestAction = actions[0];
                    if (latestAction) {
                        void undoAction(latestAction.id).then((success: boolean) => {
                            if (success) toast.success('Action undone');
                            else toast.error('Failed to undo action');
                        });
                    } else {
                        toast.error('No recent actions to undo for this guest');
                    }
                    return;
                }

                // Enter - expand first card or current selection
                if (e.key === 'Enter' && !target.closest?.('button, a')) {
                    if (selectedIndex < 0) {
                        e.preventDefault();
                        selectResult(0);
                        return;
                    }
                    const currentGuest = sortedGuests[selectedIndex];
                    const cardEl = currentGuest ? guestCardRefs.current[currentGuest.id] : null;
                    if (cardEl && document.activeElement === cardEl) {
                        e.preventDefault();
                        const detailsBtn = cardEl.querySelector('button[aria-expanded]') as HTMLButtonElement | null;
                        detailsBtn?.click();
                        return;
                    }
                }

                // R - reset selection and focus search
                if (e.key.toLowerCase() === 'r' && selectedIndex >= 0) {
                    e.preventDefault();
                    handleClearSearch();
                    return;
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [showCreateModal, sortedGuests, selectedIndex, handleClearSearch, handleShowCreateForm, mealStatus, serviceStatus, laundryLimitGuestIds, updating, searchDuplicatePairs.length, undoAction, getActionsForGuestToday, setShowerPickerGuest, setLaundryPickerGuest, setBicyclePickerGuest]);

    const renderGuest = (guest: Guest, row?: VirtualItem) => (
        <div
            key={guest.id}
            data-index={row?.index}
            className={cn('outline-none scroll-mb-32', pending.length ? 'scroll-mt-36' : 'scroll-mt-24')}
            tabIndex={-1}
            style={row && {
                position: 'absolute', top: 0, left: 0, width: '100%',
                transform: `translateY(${row.start - scrollMargin}px)`,
            }}
            ref={el => {
                if (el && row) rowVirtualizer.measureElement(el);
                guestCardRefs.current[guest.id] = el;
            }}
        >
            <GuestCard
                guest={guest}
                searchQuery={deferredSearchQuery}
                pendingSync={pendingGuestIds.has(guest.id)}
                onClearSearch={handleClearSearch}
                isSelected={selectedId === guest.id}
                mealStatusMap={mealStatus}
                serviceStatusMap={serviceStatus}
                actionStatusMap={actionStatus}
                recentGuestsMap={recentGuests}
                lastVisitDateMap={lastVisitDates}
                nextAvailableShowerSlot={nextAvailableShowerSlot}
                nextAvailableLaundrySlot={nextAvailableLaundrySlot}
                nextAvailableHaircutSlot={nextAvailableHaircutSlot}
                laundryLimitReached={laundryLimitGuestIds.has(guest.id)}
                warningsCount={warningsCountMap.get(guest.id) || 0}
                linkedGuestsCount={linkedGuestsCountMap.get(guest.id) || 0}
                activeRemindersCount={activeRemindersCountMap.get(guest.id) || 0}
                disableLayoutAnimation={Boolean(row)}
                onExpandedChange={row ? () => rowVirtualizer.measure() : undefined}
            />
        </div>
    );

    return (
        <div className="max-w-4xl mx-auto space-y-4 pb-20">
            {!isLoading && <RealtimeSyncProvider />}
            {/* Header with Stats */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                <div>
                    <h1
                        className="text-2xl font-bold text-slate-900 select-none"
                        onClick={handleSecretTap}
                    >Check-In</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        <p className="text-sm text-slate-500 hidden md:block">
                            {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                        </p>
                        <Suspense fallback={null}>
                            <CheckInWeather forecast={weatherPromise} />
                        </Suspense>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2">
                    {pending.length === 0 && <LiveConnectionPill />}
                    <MealServiceTimer />
                    <TodayStats todayByGuest={snapshotReady ? snapshotTodayByGuest : initialSnapshot?.todayByGuest} />
                </div>
            </div>

            {/* Search Header */}
            <div
                ref={searchPanelRef}
                className={cn(
                    'z-30 bg-white rounded-2xl shadow-lg shadow-emerald-900/5 border border-emerald-100 motion-safe:transition-[padding] duration-200',
                    searching ? 'sticky top-0 p-2 sm:p-3' : 'relative p-4 sm:p-6'
                )}
            >
                <div inert={searching} className={cn('checkin-fold', searching && 'is-collapsed')}>
                    <div className="overflow-hidden">
                        <div className="flex items-center justify-between gap-2 pb-4">
                            <div className="flex items-center gap-3">
                                <div className="hidden sm:block p-2.5 bg-emerald-100 rounded-xl">
                                    <Users size={22} className="text-emerald-600" />
                                </div>
                                <div>
                                    <h2 className="text-base sm:text-xl font-extrabold text-slate-900">{t.findOrAddGuests}</h2>
                                    <p className="hidden sm:block text-xs text-slate-500 font-medium">{t.searchSubtitle}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-1 self-start sm:self-auto rounded-xl bg-slate-100 p-1 text-xs font-bold" role="group" aria-label={t.language}>
                                <button
                                    type="button"
                                    onClick={() => setLanguage('en')}
                                    className={cn(
                                        'min-h-10 min-w-11 px-2.5 py-2 rounded-lg transition-all',
                                        language === 'en' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                                    )}
                                    aria-label="Switch to English"
                                >
                                    EN
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setLanguage('es')}
                                    className={cn(
                                        'min-h-10 min-w-11 px-2.5 py-2 rounded-lg transition-all',
                                        language === 'es' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                                    )}
                                    aria-label="Cambiar a Español"
                                >
                                    ES
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {pending.length > 0 && (
                    <LiveConnectionPill className="mb-2 w-fit" syncing={syncing} onRetry={syncPending} />
                )}
                <div className="flex items-center gap-2 sm:gap-3">
                    <div className="relative group min-w-0 flex-1">
                        <div className="pointer-events-none absolute inset-0 bg-emerald-500/10 rounded-2xl blur-xl group-focus-within:opacity-100 opacity-0 transition-opacity" />
                        <div className="relative flex items-center">
                            <Search className="absolute left-3 text-slate-500 pointer-events-none" size={20} />
                            <input
                                ref={searchInputRef}
                                type="text"
                                aria-label={t.findOrAddGuests}
                                autoComplete="off"
                                value={searchQuery}
                                onChange={(e) => {
                                    if (!firstSearchMarkRef.current) {
                                        firstSearchMarkRef.current = true;
                                        markPerf('checkin:first-search-interaction');
                                    }
                                    setSearchQuery(e.target.value);
                                    const top = searchPanelRef.current?.getBoundingClientRect().top;
                                    if (top !== undefined && top <= 0 && window.scrollY > 0) {
                                        resultsRef.current?.scrollIntoView?.({ block: 'start' });
                                    }
                                    setSelectedId(null);
                                }}
                                placeholder={language === 'es' ? 'Nombre o iniciales' : 'Name or initials'}
                                className="w-full pl-11 pr-12 py-2.5 sm:py-3 rounded-2xl border-2 border-slate-100 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 transition-all text-lg sm:text-xl font-bold placeholder:text-slate-500 outline-none shadow-inner touch-manipulation"
                                autoFocus
                            />
                            {searchQuery && (
                                <button
                                    onClick={handleClearSearch}
                                    className="absolute right-1.5 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-200 text-slate-600 hover:bg-slate-300 hover:text-slate-800 rounded-full transition-all touch-manipulation active:scale-90"
                                    aria-label={t.clearSearch}
                                >
                                    <X size={18} strokeWidth={3} />
                                </button>
                            )}
                        </div>
                    </div>
                    <button
                        aria-label={t.newGuest}
                        onClick={handleShowCreateForm}
                        className="inline-flex items-center justify-center gap-2 min-h-12 min-w-12 shrink-0 px-3 sm:px-5 py-2.5 rounded-xl bg-slate-900 text-white hover:bg-black transition-all text-sm font-bold shadow-lg shadow-slate-200 active:scale-95 touch-manipulation"
                    >
                        <UserPlus size={18} />
                        <span className="hidden sm:inline">{t.newGuest}</span>
                    </button>
                    <span className="hidden lg:inline-flex items-center text-xs text-slate-400" title="Open the New Guest form">
                        <kbd className="px-1.5 py-0.5 text-[10px] font-bold text-slate-400 bg-slate-100 rounded border border-slate-200">
                            {isMac ? '⌘⌥G' : 'Ctrl+Alt+G'}
                        </kbd>
                    </span>
                </div>
                <div inert={searching} className={cn('checkin-fold', searching && 'is-collapsed')}>
                    <div className="overflow-hidden">
                        {/* Recent check-ins for one-tap re-selection (hidden when none today) */}
                        <RecentCheckinsBar
                            guests={guests}
                            onSelectGuest={handleSelectRecentGuest}
                            className="mt-4"
                        />

                        {/* Keyboard Shortcuts Bar */}
                        <KeyboardShortcutsBar className="mt-4" />
                    </div>
                </div>
            </div>

            {/* Results Section */}
            <div
                ref={resultsRef}
                className={cn('space-y-3 empty:hidden', pending.length ? 'scroll-mt-36' : 'scroll-mt-24')}
                aria-busy={updating}
                inert={updating}
                onTouchMove={() => {
                    if (document.activeElement === searchInputRef.current) {
                        searchInputRef.current?.blur();
                    }
                }}
            >
                {isLoading ? (
                    <div className="space-y-4" aria-busy="true" aria-label="Loading guest database">
                        <p className="sr-only">Loading guest database...</p>
                        {[0, 1, 2].map((i) => (
                            <div key={i} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 animate-pulse">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-xl bg-slate-200" />
                                    <div className="flex-1 space-y-2">
                                        <div className="h-4 w-1/3 bg-slate-200 rounded" />
                                        <div className="h-3 w-1/2 bg-slate-100 rounded" />
                                    </div>
                                    <div className="w-24 h-10 bg-slate-100 rounded-xl" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : !searching || (updating && !sortedGuests.length) ? null : sortedGuests.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden shadow-sm">
                        <div className="p-5 sm:p-8 flex flex-col items-center text-center">
                            <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center mb-3">
                                <Search size={40} className="text-slate-200" />
                            </div>
                            <h3 aria-live="polite" className="text-xl font-extrabold text-slate-900 mb-2 break-all">
                                {t.noMatchesFor} &quot;{searchQuery}&quot;
                            </h3>
                            <p className="text-slate-500 max-w-sm font-medium">
                                Try a different spelling or search by initials.
                            </p>

                            {fuzzySuggestions.length > 0 && (
                                <div className="mt-8 w-full max-w-md">
                                    <p className="text-xs font-extrabold text-slate-600 uppercase tracking-widest mb-3">{t.didYouMean}</p>
                                    <div className="flex flex-wrap justify-center gap-2">
                                        {fuzzySuggestions.map((suggestion) => (
                                            <button
                                                key={suggestion.id}
                                                onClick={() => setSearchQuery(suggestion.preferredName || suggestion.name || '')}
                                                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-sm font-bold hover:bg-amber-100 transition-all active:scale-95 touch-manipulation flex items-center justify-center"
                                            >
                                                {suggestion.preferredName || suggestion.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <button
                                onClick={handleShowCreateForm}
                                className="mt-8 inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200 active:scale-95 touch-manipulation"
                            >
                                <UserPlus size={20} />
                                Add &quot;{searchQuery}&quot; as New Guest
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {searchDuplicatePairs.length > 0 && (
                            <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-5">
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-start gap-3">
                                        <AlertTriangle className="mt-0.5 shrink-0 text-red-600" size={22} />
                                        <div>
                                            <p className="font-extrabold text-red-900">Check-in blocked: these profiles may be the same person</p>
                                            <p className="mt-1 text-sm font-medium text-red-700">Review the profiles and merge the duplicate before recording meals or services under either identity.</p>
                                        </div>
                                    </div>
                                    <button type="button" onClick={() => setDuplicatePairToResolve(searchDuplicatePairs[0])} className="shrink-0 rounded-xl bg-red-600 px-4 py-2.5 font-bold text-white hover:bg-red-700">Resolve duplicate</button>
                                </div>
                            </div>
                        )}

                        {searchDuplicatePairs.length === 0 && (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span role="status" className="mr-auto text-sm font-bold text-slate-700">
                                        {sortedGuests.length} {language === 'es'
                                            ? (sortedGuests.length === 1 ? 'resultado' : 'resultados')
                                            : (sortedGuests.length === 1 ? 'guest found' : 'guests found')}
                                    </span>
                                    <span className="hidden md:block mr-3 text-xs text-slate-500">↑↓ Navigate · Enter Expand · Esc Clear</span>
                                    <span className="hidden sm:inline text-xs font-medium text-slate-500">Sort by</span>
                                    <button
                                        aria-label="Sort by first name"
                                        onClick={() => handleSort('firstName')}
                                        className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-colors ${sortConfig.key === 'firstName'
                                            ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                            : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                                            }`}
                                    >
                                        First<span className="hidden sm:inline"> Name</span> {sortConfig.key === 'firstName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                    </button>
                                    <button
                                        aria-label="Sort by last name"
                                        onClick={() => handleSort('lastName')}
                                        className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-colors ${sortConfig.key === 'lastName'
                                            ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                            : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                                            }`}
                                    >
                                        Last<span className="hidden sm:inline"> Name</span> {sortConfig.key === 'lastName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                    </button>
                                </div>

                                <div ref={listContainerRef}>
                                    {isLargeList ? (
                                        <div className="relative w-full" style={{ height: rowVirtualizer.getTotalSize() }}>
                                            {rowVirtualizer.getVirtualItems().map(row => renderGuest(sortedGuests[row.index], row))}
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 gap-4">
                                            {sortedGuests.map(guest => renderGuest(guest))}
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>

            {/* Service Status Overview (secondary glance info, below the search) */}
            <ServiceStatusOverview />

            {/* Daily Notes Section */}
            <DailyNotesSection />

            {duplicateCandidatePairs.length > 0 && (
                <div className="flex flex-col gap-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                        <div className="rounded-xl bg-amber-100 p-2.5 text-amber-700"><AlertTriangle size={22} /></div>
                        <div>
                            <p className="font-extrabold text-amber-950">{duplicateCandidatePairs.length} potential duplicate profile{duplicateCandidatePairs.length === 1 ? '' : 's'} need review</p>
                            <p className="mt-1 text-sm font-medium text-amber-800">Legacy migration records have matching names. Choose the profile to keep; all history will be consolidated before the duplicate is deleted.</p>
                        </div>
                    </div>
                    <button type="button" onClick={() => setDuplicatePairToResolve(duplicateCandidatePairs[0])} className="shrink-0 rounded-xl bg-amber-700 px-4 py-2.5 font-bold text-white hover:bg-amber-800">Review next duplicate</button>
                </div>
            )}

            {/* Modals */}
            {showCreateModal && (
                    <GuestCreateModal
                        onClose={() => setShowCreateModal(false)}
                        initialName={searchQuery}
                        defaultLocation={defaultLocation}
                        onCreated={handleGuestCreated}
                        onSelectExisting={handleSelectRecentGuest}
                    />
            )}

            {duplicatePairToResolve && (
                <DuplicateGuestResolutionModal
                    pair={duplicatePairToResolve}
                    onClose={() => setDuplicatePairToResolve(null)}
                    onMerge={handleMergeGuests}
                    onDismiss={handleDismissDuplicate}
                />
            )}

            {/* Hidden penalty-kick Easter egg */}
            {showPenaltyGame && (
                    <PenaltyKickGame onClose={() => setShowPenaltyGame(false)} />
            )}

            {/* Undo tray for the most recent action on this page */}
            <UndoTray />

            {/* November running-turkey Easter egg (season-gated, non-interactive) */}
            <RunningTurkey />
        </div>
    );
}
