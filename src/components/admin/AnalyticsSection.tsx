'use client';

import { useMemo, useState, useEffect, useCallback } from 'react';
import { useIsMobile } from '@/hooks/useIsMobile';
import { isHaircutCompletedForReports } from '@/lib/utils/haircutSlots';
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    AreaChart,
    Area,
    Legend
} from 'recharts';
import {
    Activity,
    Users,
    TrendingUp,
    BarChart3,
    Utensils,
    ShowerHead,
    WashingMachine,
    Bike,
    Scissors,
    Gift,
    Calendar,
    ArrowUp,
    ArrowDown,
    StickyNote,
    Filter,
    X,
    Check,
    MapPin,
    Home,
    UserCheck,
    DollarSign,
    CloudRain,
    Sun,
    Cloud,
    Newspaper
} from 'lucide-react';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { useHolidayStore } from '@/stores/useHolidayStore';
import { useDailyNotesStore, DailyNote } from '@/stores/useDailyNotesStore';
import { useWeatherStore } from '@/stores/useWeatherStore';
import { useHeadlinesStore } from '@/stores/useHeadlinesStore';
import { useModalStore } from '@/stores/useModalStore';
import { cn } from '@/lib/utils/cn';
import { useShallow } from 'zustand/react/shallow';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';
import { calculateDonationValue, deriveDonationDateKey, formatDonationCurrency } from '@/lib/utils/donationUtils';
import { PeakTimesHeatmap } from './PeakTimesHeatmap';
import { GuestRetentionChart } from './GuestRetentionChart';
import { DailyMealsWeatherTable } from './DailyMealsWeatherTable';
import {
    HOUSING_STATUSES,
    AGE_GROUPS,
    GENDERS,
} from '@/lib/constants/constants';

// Time range presets
const TIME_PRESETS = [
    { id: 'today', label: 'Today', days: 0 },
    { id: 'last7', label: 'Last 7 Days', days: 7 },
    { id: 'last14', label: 'Last 14 Days', days: 14 },
    { id: 'last30', label: 'Last 30 Days', days: 30 },
    { id: 'thisMonth', label: 'This Month', days: -1 },
    { id: 'last90', label: 'Last 90 Days', days: 90 },
    { id: 'custom', label: 'Custom', days: -2 },
];

// Program definitions
const PROGRAMS = [
    { id: 'meals', label: 'Meals', icon: Utensils, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'showers', label: 'Showers', icon: ShowerHead, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'laundry', label: 'Laundry', icon: WashingMachine, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'bicycles', label: 'Bicycles', icon: Bike, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'haircuts', label: 'Haircuts', icon: Scissors, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'holidays', label: 'Holidays', icon: Gift, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
    { id: 'donations', label: 'Donations', icon: DollarSign, color: 'emerald', bgColor: 'bg-emerald-50', textColor: 'text-emerald-800', borderColor: 'border-emerald-200' },
];

// Views
const VIEWS = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'trends', label: 'Trends', icon: TrendingUp },
    { id: 'demographics', label: 'Demographics', icon: Users },
];

// Meal type options for demographics filtering
const DEMO_MEAL_TYPE_OPTIONS = [
    { key: 'guest', label: 'Guest Meals', color: '#059669' },
    { key: 'extras', label: 'Extra Meals', color: '#d97706' },
    { key: 'rv', label: 'RV Meals', color: '#0f766e' },
    { key: 'dayWorker', label: 'Day Worker', color: '#334155' },
    { key: 'shelter', label: 'Shelter', color: '#64748b' },
    { key: 'unitedEffort', label: 'United Effort', color: '#047857' },
    { key: 'lunchBags', label: 'Lunch Bags', color: '#b45309' },
    { key: 'familyMeals', label: 'Family Meals', color: '#115e59' },
] as const;

type DemoMealTypeKey = typeof DEMO_MEAL_TYPE_OPTIONS[number]['key'];
type DemoMealRecord = {
    guestId?: string | null;
    primaryGuestId?: string | null;
    count?: number | null;
    date?: string | null;
    dateKey?: string | null;
    serviceDate?: string | null;
    service_date?: string | null;
};

const DEMO_MEAL_TYPE_DEFAULTS: Record<DemoMealTypeKey, boolean> = {
    guest: true, extras: true, rv: true, dayWorker: true,
    shelter: true, unitedEffort: true, lunchBags: true, familyMeals: true,
};

const matchesSelectedFilter = (selected: string[], value: string) =>
    selected.length === 0 || selected.includes(value);

const nextSelectedFilter = (selected: string[], value: string) =>
    value === 'all' ? [] : selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value];

export function AnalyticsSection() {
    const {
        mealRecords,
        rvMealRecords,
        extraMealRecords,
        holidayRecords,
        dayWorkerMealRecords,
        shelterMealRecords,
        unitedEffortMealRecords,
        lunchBagRecords,
        familyMealRecords,
    } = useMealsStore(
        useShallow((s) => ({
            mealRecords: s.mealRecords,
            rvMealRecords: s.rvMealRecords,
            extraMealRecords: s.extraMealRecords,
            holidayRecords: s.holidayRecords,
            dayWorkerMealRecords: s.dayWorkerMealRecords,
            shelterMealRecords: s.shelterMealRecords,
            unitedEffortMealRecords: s.unitedEffortMealRecords,
            lunchBagRecords: s.lunchBagRecords,
            familyMealRecords: s.familyMealRecords || [],
        }))
    );

    const { showerRecords, laundryRecords, bicycleRecords, haircutRecords } = useServicesStore(
        useShallow((s) => ({
            showerRecords: s.showerRecords,
            laundryRecords: s.laundryRecords,
            bicycleRecords: s.bicycleRecords,
            haircutRecords: s.haircutRecords,
        }))
    );

    const guests = useGuestsStore((s) => s.guests);
    const { donationRecords = [] } = useDonationsStore() as { donationRecords?: any[] };
    const holidayRegistrations = useHolidayStore((s) => s?.registrations) ?? [];

    const { notes, getNotesForDateRange, loadFromSupabase: loadDailyNotes } = useDailyNotesStore(
        useShallow((s) => ({
            notes: s.notes,
            getNotesForDateRange: s.getNotesForDateRange,
            loadFromSupabase: s.loadFromSupabase,
        }))
    );

    const { getWeatherForDate, ensureLoaded: loadDailyWeather } = useWeatherStore(
        useShallow((s) => ({
            getWeatherForDate: s.getWeatherForDate,
            ensureLoaded: s.ensureLoaded,
        }))
    );

    const { getHeadlinesForDate, ensureLoaded: loadDailyHeadlines } = useHeadlinesStore(
        useShallow((s) => ({
            getHeadlinesForDate: s.getHeadlinesForDate,
            ensureLoaded: s.ensureLoaded,
        }))
    );

    const openNoteModal = useModalStore((s) => s.openNoteModal);

    const [isMounted, setIsMounted] = useState(false);
    const mobile = useIsMobile();
    const [activeView, setActiveView] = useState('overview');
    const [selectedPreset, setSelectedPreset] = useState('thisMonth');
    const [selectedPrograms, setSelectedPrograms] = useState(['meals', 'showers', 'laundry', 'bicycles', 'haircuts', 'holidays', 'donations']);
    const [showComparison, setShowComparison] = useState(true);

    // Demographic filter state
    const [filterLocation, setFilterLocation] = useState<string[]>([]);
    const [filterAgeGroup, setFilterAgeGroup] = useState<string[]>([]);
    const [filterGender, setFilterGender] = useState<string[]>([]);
    const [filterHousing, setFilterHousing] = useState<string[]>([]);
    const [demoMealTypeFilters, setDemoMealTypeFilters] = useState(DEMO_MEAL_TYPE_DEFAULTS);

    // Custom date range state
    const today = new Date();
    const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const [customStartDate, setCustomStartDate] = useState(pacificDateStringFrom(firstOfMonth));
    const [customEndDate, setCustomEndDate] = useState(todayPacificDateString());

    useEffect(() => {
        if (process.env.NODE_ENV === 'test') {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setIsMounted(true);
            return;
        }
        let cancelled = false;
        let rafId = 0;
        let timer = 0;

        // Defer chart mounting until *after* hydration + a stable layout frame.
        // The previous fixed 500ms setTimeout could fire mid-layout-shift when
        // the board role lands directly on this dashboard via a full-page
        // (server-redirect) load, which let recharts' ResponsiveContainer
        // observe a container width that was still settling and trigger the
        // infinite-render loop (React error #185).
        const mountOnceStable = () => {
            if (cancelled) return;
            // Double requestAnimationFrame waits for two paint frames so the
            // container has a committed, non-fluctuating width before recharts
            // attaches its ResizeObserver.
            rafId = requestAnimationFrame(() => {
                if (cancelled) return;
                rafId = requestAnimationFrame(() => {
                    if (cancelled) return;
                    setIsMounted(true);
                });
            });
        };

        // Prefer waiting for fonts (a major source of late layout shifts) when
        // the browser exposes the Font Loading API; otherwise fall back to the
        // double-rAF gate alone.
        const fontsReady = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
        if (fontsReady && typeof fontsReady.then === 'function') {
            fontsReady.then(mountOnceStable).catch(() => {
                if (!cancelled) setIsMounted(true);
            });
        } else {
            mountOnceStable();
        }

        // Safety net: never let charts stay unmounted longer than ~1s even if a
        // browser delays rAF/fonts indefinitely (e.g. background tabs).
        timer = window.setTimeout(() => {
            if (!cancelled) setIsMounted(true);
        }, 1000);

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            clearTimeout(timer);
        };
    }, []);

    // Load daily notes on mount
    useEffect(() => {
        loadDailyNotes();
    }, [loadDailyNotes]);

    // Calculate date range based on preset or custom dates
    const dateRange = useMemo(() => {
        const todayDate = new Date();
        const todayStr = todayPacificDateString();
        const preset = TIME_PRESETS.find(p => p.id === selectedPreset);
        let startStr: string;
        let endStr: string = todayStr;

        if (preset?.id === 'custom') {
            // Custom dates are already YYYY-MM-DD strings from the date inputs
            startStr = customStartDate;
            endStr = customEndDate;
        } else if (preset?.id === 'thisMonth') {
            startStr = pacificDateStringFrom(new Date(todayDate.getFullYear(), todayDate.getMonth(), 1));
        } else if (preset?.id === 'today') {
            startStr = todayStr;
        } else {
            const startDate = new Date(todayDate);
            startDate.setDate(startDate.getDate() - (preset?.days || 30));
            startStr = pacificDateStringFrom(startDate);
        }

        // Calculate day count from the YYYY-MM-DD strings
        const s = new Date(startStr + 'T12:00:00');
        const e = new Date(endStr + 'T12:00:00');
        const dayCount = Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;

        return { start: startStr, end: endStr, days: dayCount };
    }, [selectedPreset, customStartDate, customEndDate]);

    useEffect(() => {
        loadDailyWeather({ startDate: dateRange.start, endDate: dateRange.end });
        loadDailyHeadlines({ startDate: dateRange.start, endDate: dateRange.end });
    }, [dateRange.start, dateRange.end, loadDailyWeather, loadDailyHeadlines]);

    // Helper to check if date is in range
    const isInRange = useCallback((dateStr: string, start: string, end: string) => {
        if (!dateStr) return false;
        const d = dateStr.split('T')[0];
        return d >= start && d <= end;
    }, []);

    /** Count total individual repair services in a bicycle record (matches monthly summary logic). */
    const countBicycleServices = useCallback((record: any): number => {
        const types: string[] = record.repairTypes || (record.repairType ? [record.repairType] : []);
        return types.length || 1; // at least 1 service per visit
    }, []);

    const dateKeyOf = useCallback((record: any) => {
        if (record?.dateKey) return record.dateKey;
        if (record?.serviceDate) return record.serviceDate;
        if (record?.service_date) return record.service_date;
        return typeof record?.date === 'string' ? record.date.split('T')[0] : '';
    }, []);

    const mealGuestIdOf = useCallback((record: any) => record?.primaryGuestId || record?.guestId, []);

    // Set of guest IDs matching demographic filters (null = no filtering active)
    const demographicFilteredGuestIds = useMemo(() => {
        if (filterLocation.length === 0 && filterAgeGroup.length === 0 && filterGender.length === 0 && filterHousing.length === 0) return null;
        const filtered = new Set<string>();
        guests.forEach(g => {
            if (!matchesSelectedFilter(filterLocation, g.location || 'Unknown')) return;
            if (!matchesSelectedFilter(filterAgeGroup, g.age || 'Unknown')) return;
            if (!matchesSelectedFilter(filterGender, g.gender || 'Unknown')) return;
            if (!matchesSelectedFilter(filterHousing, g.housingStatus || 'Unknown')) return;
            filtered.add(g.id);
        });
        return filtered;
    }, [guests, filterLocation, filterAgeGroup, filterGender, filterHousing]);

    // Check if a record's guest passes demographic filter
    const isGuestIncluded = useCallback((guestId?: string | null) => {
        if (!demographicFilteredGuestIds) return true;
        return guestId ? demographicFilteredGuestIds.has(guestId) : false;
    }, [demographicFilteredGuestIds]);

    const dailyCountMaps = useMemo(() => {
        const mealsByDay = new Map<string, number>();
        const lunchBagsByDay = new Map<string, number>();
        const showersDoneByDay = new Map<string, number>();
        const laundryDoneByDay = new Map<string, number>();
        const haircutsByDay = new Map<string, number>();
        const bicyclesDoneByDay = new Map<string, number>();

        const addToMap = (map: Map<string, number>, day: string, delta: number) => {
            if (!day) return;
            map.set(day, (map.get(day) || 0) + delta);
        };

        const mealArraysForMap: [DemoMealTypeKey, DemoMealRecord[]][] = [
            ['guest', mealRecords],
            ['rv', rvMealRecords],
            ['extras', extraMealRecords],
            ['dayWorker', dayWorkerMealRecords],
            ['shelter', shelterMealRecords],
            ['unitedEffort', unitedEffortMealRecords],
            ['lunchBags', lunchBagRecords],
            ['familyMeals', familyMealRecords],
        ];
        for (const [key, records] of mealArraysForMap) {
            if (!demoMealTypeFilters[key]) continue;
            for (const r of records) {
                if (!isGuestIncluded(mealGuestIdOf(r))) continue;
                addToMap(mealsByDay, dateKeyOf(r), Number(r.count) || 0);
            }
        }
        for (const r of lunchBagRecords) {
            if (!isGuestIncluded(mealGuestIdOf(r))) continue;
            addToMap(lunchBagsByDay, dateKeyOf(r), Number(r.count) || 0);
        }
        for (const r of showerRecords) {
            if (r.status === 'done' && isGuestIncluded(r.guestId)) addToMap(showersDoneByDay, dateKeyOf(r), 1);
        }
        for (const r of laundryRecords) {
            if (['done', 'picked_up', 'returned', 'offsite_picked_up'].includes(r.status) && isGuestIncluded(r.guestId)) {
                addToMap(laundryDoneByDay, dateKeyOf(r), 1);
            }
        }
        for (const r of haircutRecords || []) {
            if (isHaircutCompletedForReports((r as any).status) && isGuestIncluded((r as any).guestId)) {
                addToMap(haircutsByDay, dateKeyOf(r), 1);
            }
        }
        for (const r of bicycleRecords) {
            if (r.status === 'done' && isGuestIncluded(r.guestId)) addToMap(bicyclesDoneByDay, dateKeyOf(r), countBicycleServices(r));
        }

        return { mealsByDay, lunchBagsByDay, showersDoneByDay, laundryDoneByDay, bicyclesDoneByDay, haircutsByDay };
    }, [mealRecords, rvMealRecords, extraMealRecords, dayWorkerMealRecords, shelterMealRecords, unitedEffortMealRecords, lunchBagRecords, familyMealRecords, showerRecords, laundryRecords, bicycleRecords, haircutRecords, dateKeyOf, mealGuestIdOf, countBicycleServices, demoMealTypeFilters, isGuestIncluded]);

    // Calculate metrics for the selected range
    const metrics = useMemo(() => {
        const { start, end } = dateRange;
        const isRecordInRange = (record: { date?: string | null; dateKey?: string | null }) => isInRange(dateKeyOf(record), start, end);

        const mealArraysByType: [DemoMealTypeKey, DemoMealRecord[]][] = [
            ['guest', mealRecords],
            ['rv', rvMealRecords],
            ['extras', extraMealRecords],
            ['dayWorker', dayWorkerMealRecords],
            ['shelter', shelterMealRecords],
            ['unitedEffort', unitedEffortMealRecords],
            ['lunchBags', lunchBagRecords],
            ['familyMeals', familyMealRecords],
        ];
        const meals = mealArraysByType
            .filter(([key]) => demoMealTypeFilters[key])
            .flatMap(([, records]) => records)
            .filter(r => isRecordInRange(r) && isGuestIncluded(mealGuestIdOf(r)))
            .reduce((sum, r) => sum + (r.count || 0), 0);

        const showers = showerRecords
            .filter(r => isRecordInRange(r) && r.status === 'done' && isGuestIncluded(r.guestId))
            .length;

        const laundry = laundryRecords
            .filter(r => isRecordInRange(r) && ['done', 'picked_up', 'returned', 'offsite_picked_up'].includes(r.status) && isGuestIncluded(r.guestId))
            .length;

        const doneBicycles = bicycleRecords
            .filter(r => isRecordInRange(r) && r.status === 'done' && isGuestIncluded(r.guestId));
        const bicycles = doneBicycles.length;
        const bicycleServices = doneBicycles.reduce((sum, r) => sum + countBicycleServices(r), 0);

        const haircuts = (haircutRecords || [])
            .filter((r: { date: string; dateKey?: string; guestId?: string; status?: string }) =>
                isRecordInRange(r) && isHaircutCompletedForReports(r.status) && isGuestIncluded(r.guestId)
            )
            .length;

        const holidayVisits = (holidayRecords || [])
            .filter((r: { date: string; dateKey?: string; guestId?: string }) => isRecordInRange(r) && isGuestIncluded((r as any).guestId))
            .length;
        const checkedInHolidayRegs = !demographicFilteredGuestIds
            ? holidayRegistrations.filter((r) => {
                if (r.status !== 'checked_in') return false;
                const ts = r.checkedInAt || r.updatedAt || r.createdAt;
                if (!ts) return false;
                const parsed = new Date(ts);
                return !Number.isNaN(parsed.getTime()) && isInRange(pacificDateStringFrom(parsed), start, end);
            })
            : [];
        const holidayFamilies = checkedInHolidayRegs.length;
        const holidayChildren = checkedInHolidayRegs.reduce((sum, r) => sum + (r.children?.length || 0), 0);
        const holidays = holidayVisits + holidayFamilies;

        const donationValue = calculateDonationValue(
            (donationRecords as any[]).filter((record) => {
                const dateKey = deriveDonationDateKey(record);
                return dateKey ? isInRange(dateKey, start, end) : false;
            })
        );

        // Get unique guest IDs from selected programs
        const guestIds = new Set<string>();
        const addGuestIds = (records: Array<{ guestId?: string | null; primaryGuestId?: string | null; date?: string; dateKey?: string }>) => {
            records
                .filter(r => isRecordInRange(r) && isGuestIncluded(mealGuestIdOf(r)))
                .forEach((record) => {
                    const guestId = mealGuestIdOf(record);
                    if (guestId) guestIds.add(guestId);
                });
        };

        if (selectedPrograms.includes('meals')) {
            if (demoMealTypeFilters.guest) addGuestIds(mealRecords);
            if (demoMealTypeFilters.rv) addGuestIds(rvMealRecords);
            if (demoMealTypeFilters.extras) addGuestIds(extraMealRecords);
            if (demoMealTypeFilters.dayWorker) addGuestIds(dayWorkerMealRecords);
            if (demoMealTypeFilters.shelter) addGuestIds(shelterMealRecords);
            if (demoMealTypeFilters.unitedEffort) addGuestIds(unitedEffortMealRecords);
            if (demoMealTypeFilters.lunchBags) addGuestIds(lunchBagRecords);
            if (demoMealTypeFilters.familyMeals) addGuestIds(familyMealRecords);
        }

        if (selectedPrograms.includes('showers')) {
            showerRecords
                .filter(r => isRecordInRange(r) && r.status === 'done' && isGuestIncluded(r.guestId))
                .forEach(r => guestIds.add(r.guestId));
        }

        if (selectedPrograms.includes('laundry')) {
            laundryRecords
                .filter(r => isRecordInRange(r) && isGuestIncluded(r.guestId))
                .forEach(r => guestIds.add(r.guestId));
        }

        if (selectedPrograms.includes('bicycles')) {
            bicycleRecords
                .filter(r => isRecordInRange(r) && r.status !== 'cancelled' && isGuestIncluded(r.guestId))
                .forEach(r => r.guestId && guestIds.add(r.guestId));
        }

        if (selectedPrograms.includes('haircuts')) {
            (haircutRecords || [])
                .filter((r: { date?: string; dateKey?: string; guestId?: string; status?: string }) =>
                    isRecordInRange(r) && isHaircutCompletedForReports(r.status) && isGuestIncluded(r.guestId)
                )
                .forEach((r: { guestId?: string }) => r.guestId && guestIds.add(r.guestId));
        }

        if (selectedPrograms.includes('holidays')) {
            (holidayRecords || [])
                .filter((r: { date?: string; dateKey?: string; guestId?: string }) => isRecordInRange(r) && isGuestIncluded((r as any).guestId))
                .forEach((r: { guestId?: string }) => r.guestId && guestIds.add(r.guestId));
        }

        return { meals, showers, laundry, bicycles, bicycleServices, haircuts, holidays, holidayFamilies, holidayChildren, donationValue, uniqueGuests: guestIds.size };
    }, [dateRange, mealRecords, rvMealRecords, extraMealRecords, dayWorkerMealRecords, shelterMealRecords, unitedEffortMealRecords, lunchBagRecords, familyMealRecords, showerRecords, laundryRecords, bicycleRecords, haircutRecords, holidayRecords, holidayRegistrations, donationRecords, isInRange, dateKeyOf, mealGuestIdOf, countBicycleServices, selectedPrograms, demoMealTypeFilters, isGuestIncluded, demographicFilteredGuestIds]);

    // Calculate comparison metrics (previous period)
    const prevPeriod = useMemo(() => {
        const { start, days } = dateRange;
        const prevEnd = new Date(start + 'T12:00:00');
        prevEnd.setDate(prevEnd.getDate() - 1);
        const prevStart = new Date(prevEnd);
        prevStart.setDate(prevStart.getDate() - days + 1);
        return {
            start: pacificDateStringFrom(prevStart),
            end: pacificDateStringFrom(prevEnd),
        };
    }, [dateRange]);

    const comparison = useMemo(() => {
        if (!showComparison) return null;

        const { start: pStart, end: pEnd } = prevPeriod;
        const isRecordInPreviousRange = (record: { date?: string | null; dateKey?: string | null }) => isInRange(dateKeyOf(record), pStart, pEnd);

        const prevMealArraysByType: [DemoMealTypeKey, DemoMealRecord[]][] = [
            ['guest', mealRecords],
            ['rv', rvMealRecords],
            ['extras', extraMealRecords],
            ['dayWorker', dayWorkerMealRecords],
            ['shelter', shelterMealRecords],
            ['unitedEffort', unitedEffortMealRecords],
            ['lunchBags', lunchBagRecords],
            ['familyMeals', familyMealRecords],
        ];
        const prevMeals = prevMealArraysByType
            .filter(([key]) => demoMealTypeFilters[key])
            .flatMap(([, records]) => records)
            .filter(r => isRecordInPreviousRange(r) && isGuestIncluded(mealGuestIdOf(r)))
            .reduce((sum, r) => sum + (r.count || 0), 0);

        const prevShowers = showerRecords
            .filter(r => isRecordInPreviousRange(r) && r.status === 'done' && isGuestIncluded(r.guestId)).length;

        const prevLaundry = laundryRecords
            .filter(r => isRecordInPreviousRange(r) && ['done', 'picked_up', 'returned', 'offsite_picked_up'].includes(r.status) && isGuestIncluded(r.guestId)).length;

        const prevDoneBicycles = bicycleRecords
            .filter(r => isRecordInPreviousRange(r) && r.status === 'done' && isGuestIncluded(r.guestId));
        const prevBicycles = prevDoneBicycles.length;
        const prevBicycleServices = prevDoneBicycles.reduce((sum, r) => sum + countBicycleServices(r), 0);
        const prevHolidayVisits = (holidayRecords || [])
            .filter((r: { date: string; dateKey?: string; guestId?: string }) => isRecordInPreviousRange(r) && isGuestIncluded((r as any).guestId)).length;
        const prevHolidayFamilies = !demographicFilteredGuestIds
            ? holidayRegistrations.filter((r) => {
                if (r.status !== 'checked_in') return false;
                const ts = r.checkedInAt || r.updatedAt || r.createdAt;
                if (!ts) return false;
                const parsed = new Date(ts);
                return !Number.isNaN(parsed.getTime()) && isInRange(pacificDateStringFrom(parsed), pStart, pEnd);
            }).length
            : 0;
        const prevHolidays = prevHolidayVisits + prevHolidayFamilies;
        const prevDonationValue = calculateDonationValue(
            (donationRecords as any[]).filter((record) => {
                const dateKey = deriveDonationDateKey(record);
                return dateKey ? isInRange(dateKey, pStart, pEnd) : false;
            })
        );

        return {
            meals: metrics.meals - prevMeals,
            showers: metrics.showers - prevShowers,
            laundry: metrics.laundry - prevLaundry,
            bicycles: metrics.bicycles - prevBicycles,
            bicycleServices: metrics.bicycleServices - prevBicycleServices,
            holidays: metrics.holidays - prevHolidays,
            donationValue: metrics.donationValue - prevDonationValue,
        };
    }, [dateRange, showComparison, metrics, prevPeriod, mealRecords, rvMealRecords, extraMealRecords, dayWorkerMealRecords, shelterMealRecords, unitedEffortMealRecords, lunchBagRecords, familyMealRecords, showerRecords, laundryRecords, bicycleRecords, holidayRecords, holidayRegistrations, donationRecords, isInRange, dateKeyOf, mealGuestIdOf, countBicycleServices, demoMealTypeFilters, isGuestIncluded, demographicFilteredGuestIds]);

    // Daily breakdown for trends
    const dailyData = useMemo(() => {
        const days: { date: string, fullDate: string, meals: number, showers: number, laundry: number, bicycles: number, haircuts: number, hasNote: boolean }[] = [];
        // Use T12:00:00 so the Date stays on the correct calendar day in Pacific time
        const start = new Date(dateRange.start + 'T12:00:00');
        const end = new Date(dateRange.end + 'T12:00:00');
        const tz = 'America/Los_Angeles';
        const noteDates = new Set(
            (notes || [])
                .filter((n) => n.noteDate >= dateRange.start && n.noteDate <= dateRange.end)
                .map((n) => n.noteDate)
        );

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = pacificDateStringFrom(d);

            const dayMeals = dailyCountMaps.mealsByDay.get(dateStr) || 0;
            const dayShowers = dailyCountMaps.showersDoneByDay.get(dateStr) || 0;
            const dayLaundry = dailyCountMaps.laundryDoneByDay.get(dateStr) || 0;
            const dayBicycles = dailyCountMaps.bicyclesDoneByDay.get(dateStr) || 0;
            const dayHaircuts = dailyCountMaps.haircutsByDay.get(dateStr) || 0;

            days.push({
                date: `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz })} (${d.toLocaleDateString('en-US', { weekday: 'short', timeZone: tz })})`,
                fullDate: dateStr,
                meals: dayMeals,
                showers: dayShowers,
                laundry: dayLaundry,
                bicycles: dayBicycles,
                haircuts: dayHaircuts,
                hasNote: noteDates.has(dateStr)
            });
        }
        return days;
    }, [dateRange, notes, dailyCountMaps]);

    // Notes summary for the selected date range
    const notesInRange = useMemo(() => {
        return getNotesForDateRange(dateRange.start, dateRange.end);
    }, [dateRange.start, dateRange.end, getNotesForDateRange]);

    // Demographics
    const demographics = useMemo(() => {
        const activeGuestIds = new Set<string>();

        // Collect guest IDs based on selected programs and meal type filters
        const addMealGuestIds = (records: Array<{ date?: string; dateKey?: string; guestId?: string | null; primaryGuestId?: string | null }> = []) => {
            records
                .filter((r) => isInRange(dateKeyOf(r), dateRange.start, dateRange.end))
                .forEach((r) => {
                    const guestId = mealGuestIdOf(r);
                    if (guestId) activeGuestIds.add(guestId);
                });
        };

        // Include meal guests only when Meals program is selected
        if (selectedPrograms.includes('meals')) {
            if (demoMealTypeFilters.guest) addMealGuestIds(mealRecords);
            if (demoMealTypeFilters.rv) addMealGuestIds(rvMealRecords);
            if (demoMealTypeFilters.extras) addMealGuestIds(extraMealRecords);
            if (demoMealTypeFilters.dayWorker) addMealGuestIds(dayWorkerMealRecords);
            if (demoMealTypeFilters.shelter) addMealGuestIds(shelterMealRecords);
            if (demoMealTypeFilters.unitedEffort) addMealGuestIds(unitedEffortMealRecords);
            if (demoMealTypeFilters.lunchBags) addMealGuestIds(lunchBagRecords);
            if (demoMealTypeFilters.familyMeals) addMealGuestIds(familyMealRecords);
        }

        // Include service guests based on their respective program selections
        if (selectedPrograms.includes('showers')) {
            showerRecords.filter(r => isInRange(r.date, dateRange.start, dateRange.end) && r.status === 'done')
                .forEach(r => activeGuestIds.add(r.guestId));
        }
        if (selectedPrograms.includes('laundry')) {
            laundryRecords.filter(r => isInRange(r.date, dateRange.start, dateRange.end))
                .forEach(r => activeGuestIds.add(r.guestId));
        }
        if (selectedPrograms.includes('bicycles')) {
            bicycleRecords.filter(r => isInRange(dateKeyOf(r), dateRange.start, dateRange.end) && r.status !== 'cancelled')
                .forEach(r => r.guestId && activeGuestIds.add(r.guestId));
        }
        if (selectedPrograms.includes('haircuts')) {
            (haircutRecords || []).filter((r: { date: string; dateKey?: string; guestId?: string; status?: string }) =>
                isInRange(dateKeyOf(r), dateRange.start, dateRange.end) && isHaircutCompletedForReports(r.status)
            )
                .forEach((r: { guestId?: string }) => r.guestId && activeGuestIds.add(r.guestId));
        }
        if (selectedPrograms.includes('holidays')) {
            (holidayRecords || []).filter((r: { date: string; dateKey?: string; guestId?: string }) => isInRange(dateKeyOf(r), dateRange.start, dateRange.end))
                .forEach((r: { guestId?: string }) => r.guestId && activeGuestIds.add(r.guestId));
        }

        // Apply demographic filters to active guests
        const activeGuests = guests.filter(g => {
            if (!activeGuestIds.has(g.id)) return false;
            if (!matchesSelectedFilter(filterLocation, g.location || 'Unknown')) return false;
            if (!matchesSelectedFilter(filterAgeGroup, g.age || 'Unknown')) return false;
            if (!matchesSelectedFilter(filterGender, g.gender || 'Unknown')) return false;
            if (!matchesSelectedFilter(filterHousing, g.housingStatus || 'Unknown')) return false;
            return true;
        });

        const housingCounts: Record<string, number> = {};
        const ageCounts: Record<string, number> = {};
        const genderCounts: Record<string, number> = {};
        const locationCounts: Record<string, number> = {};

        activeGuests.forEach(g => {
            const housing = g.housingStatus || 'Unknown';
            const age = g.age || 'Unknown';
            const gender = g.gender || 'Unknown';
            const location = g.location || 'Unknown';

            housingCounts[housing] = (housingCounts[housing] || 0) + 1;
            ageCounts[age] = (ageCounts[age] || 0) + 1;
            genderCounts[gender] = (genderCounts[gender] || 0) + 1;
            locationCounts[location] = (locationCounts[location] || 0) + 1;
        });

        return {
            housingCounts,
            ageCounts,
            genderCounts,
            locationCounts,
            total: activeGuests.length
        };
    }, [dateRange, mealRecords, rvMealRecords, extraMealRecords, dayWorkerMealRecords, shelterMealRecords,
        unitedEffortMealRecords, lunchBagRecords, familyMealRecords, showerRecords, laundryRecords, bicycleRecords,
        haircutRecords, holidayRecords, guests, isInRange, dateKeyOf, mealGuestIdOf, selectedPrograms,
        demoMealTypeFilters, filterLocation, filterAgeGroup, filterGender, filterHousing]);

    // Unique locations from all guests for the filter dropdown
    const locationOptions = useMemo(() => {
        const locs = new Set<string>();
        guests.forEach(g => {
            if (g.location) locs.add(g.location);
        });
        return Array.from(locs).sort();
    }, [guests]);

    const toggleProgram = (id: string) => {
        setSelectedPrograms(prev =>
            prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
        );
    };

    const toggleDemoMealType = useCallback((key: DemoMealTypeKey) => {
        setDemoMealTypeFilters(prev => ({ ...prev, [key]: !prev[key] }));
    }, []);

    const selectAllDemoMealTypes = useCallback(() => {
        setDemoMealTypeFilters(DEMO_MEAL_TYPE_DEFAULTS);
    }, []);

    const clearDemoMealTypes = useCallback(() => {
        setDemoMealTypeFilters(Object.fromEntries(
            DEMO_MEAL_TYPE_OPTIONS.map(o => [o.key, false])
        ) as Record<DemoMealTypeKey, boolean>);
    }, []);

    const clearDemographicFilters = useCallback(() => {
        setFilterLocation([]);
        setFilterAgeGroup([]);
        setFilterGender([]);
        setFilterHousing([]);
    }, []);

    const hasActiveDemoFilters = filterLocation.length > 0 || filterAgeGroup.length > 0 || filterGender.length > 0 || filterHousing.length > 0;
    const hasActiveMealTypeFilters = Object.values(demoMealTypeFilters).some(v => !v);

    const COLORS = ['#059669', '#0f766e', '#334155', '#d97706', '#64748b', '#047857'];

    // Render Overview
    const renderOverview = () => (
        <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4">
                {selectedPrograms.includes('meals') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <Utensils size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Meals</span>
                        </div>
                        <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.meals.toLocaleString()}</p>
                        {comparison && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.meals >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.meals >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {Math.abs(comparison.meals)} vs prev
                            </div>
                        )}
                    </div>
                )}

                {selectedPrograms.includes('showers') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <ShowerHead size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Showers</span>
                        </div>
                        <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.showers.toLocaleString()}</p>
                        {comparison && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.showers >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.showers >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {Math.abs(comparison.showers)} vs prev
                            </div>
                        )}
                    </div>
                )}

                {selectedPrograms.includes('laundry') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <WashingMachine size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Laundry</span>
                        </div>
                        <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.laundry.toLocaleString()}</p>
                        {comparison && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.laundry >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.laundry >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {Math.abs(comparison.laundry)} vs prev
                            </div>
                        )}
                    </div>
                )}

                {selectedPrograms.includes('bicycles') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <Bike size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Bicycles</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                            <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.bicycleServices.toLocaleString()}</p>
                            <span className="text-xs font-bold text-slate-500">services</span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">{metrics.bicycles.toLocaleString()} {metrics.bicycles === 1 ? 'visit' : 'visits'}</p>
                        {comparison && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.bicycleServices >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.bicycleServices >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {Math.abs(comparison.bicycleServices)} vs prev
                            </div>
                        )}
                    </div>
                )}

                {selectedPrograms.includes('haircuts') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <Scissors size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Haircuts</span>
                        </div>
                        <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.haircuts.toLocaleString()}</p>
                    </div>
                )}

                {selectedPrograms.includes('holidays') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <Gift size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Holidays</span>
                        </div>
                        <p className="text-3xl font-extrabold text-slate-900 font-metric">{metrics.holidays.toLocaleString()}</p>
                        {metrics.holidayFamilies > 0 && (
                            <p className="text-xs text-slate-500 font-medium mt-0.5">
                                {metrics.holidayFamilies.toLocaleString()} {metrics.holidayFamilies === 1 ? 'family' : 'families'} · {metrics.holidayChildren.toLocaleString()} {metrics.holidayChildren === 1 ? 'child' : 'children'}
                            </p>
                        )}
                        {comparison && (metrics.holidays > 0 || comparison.holidays !== 0) && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.holidays >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.holidays >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {Math.abs(comparison.holidays)} vs prev
                            </div>
                        )}
                    </div>
                )}

                {selectedPrograms.includes('donations') && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                        <div className="flex items-center gap-2 text-slate-600 mb-2">
                            <DollarSign size={16} className="text-emerald-700" />
                            <span className="font-bold text-xs uppercase tracking-wider">Donations</span>
                        </div>
                        <p className="text-2xl xl:text-3xl font-extrabold text-slate-900 font-metric">{formatDonationCurrency(metrics.donationValue)}</p>
                        {comparison && (
                            <div className={cn("flex items-center gap-1 mt-2 text-xs font-bold", comparison.donationValue >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                {comparison.donationValue >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                {formatDonationCurrency(Math.abs(comparison.donationValue))} vs prev
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Unique Guests Card */}
            <div className="bg-gradient-to-br from-emerald-800 to-emerald-900 rounded-2xl p-6 text-white shadow-sm">
                <div className="flex items-center gap-3">
                    <Users size={24} className="text-emerald-200" />
                    <div>
                        <p className="text-emerald-200 text-sm font-bold uppercase tracking-wider">Unique Guests Served</p>
                        <p className="text-4xl font-extrabold font-metric">{metrics.uniqueGuests.toLocaleString()}</p>
                    </div>
                </div>
                <p className="text-emerald-100/80 text-sm mt-2">
                    {dateRange.days} day{dateRange.days !== 1 ? 's' : ''} from {new Date(dateRange.start + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })} to {new Date(dateRange.end + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })}
                </p>
            </div>

            {/* Peak Times Heatmap */}
            <PeakTimesHeatmap startDate={dateRange.start} endDate={dateRange.end} />

            {/* Guest Retention Chart */}
            <GuestRetentionChart isMounted={isMounted} />

            {/* Daily Notes Summary */}
            {notesInRange.length > 0 && (
                <div className="bg-amber-50 rounded-2xl p-6 border border-amber-200">
                    <div className="flex items-center gap-3 mb-4">
                        <StickyNote size={20} className="text-amber-600" />
                        <h3 className="text-sm font-extrabold text-amber-800 uppercase tracking-wider">
                            Operational Notes ({notesInRange.length})
                        </h3>
                    </div>
                    <div className="space-y-3 max-h-48 overflow-y-auto">
                        {notesInRange.map((note: DailyNote) => (
                            <button
                                key={note.id}
                                onClick={() => openNoteModal(note.noteDate, note.serviceType)}
                                className="w-full text-left p-3 bg-white rounded-xl border border-amber-100 hover:border-amber-300 transition-colors"
                            >
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-xs font-bold text-amber-600">
                                        {new Date(note.noteDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' })}
                                    </span>
                                    <span className={cn(
                                        "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                                        note.serviceType === 'meals' && "bg-emerald-100 text-emerald-800",
                                        note.serviceType === 'showers' && "bg-slate-100 text-slate-700",
                                        note.serviceType === 'laundry' && "bg-amber-100 text-amber-800",
                                        note.serviceType === 'general' && "bg-slate-100 text-slate-700"
                                    )}>
                                        {note.serviceType}
                                    </span>
                                </div>
                                <p className="text-sm text-slate-700 line-clamp-2">{note.noteText}</p>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );

    // Custom tooltip for trends chart that shows notes and weather
    const CustomChartTooltip = ({ active, payload, label }: {
        active?: boolean;
        payload?: Array<{ name: string; value: number; color: string; dataKey: string }>;
        label?: string;
    }) => {
        if (!active || !payload || payload.length === 0) return null;

        // Find the full date from the payload
        const dataPoint = dailyData.find(d => d.date === label);
        const fullDate = dataPoint?.fullDate;
        const dayNotes = fullDate ? getNotesForDateRange(fullDate, fullDate) : [];
        const dayWeather = fullDate ? getWeatherForDate(fullDate) : null;
        const dayHeadlines = fullDate ? getHeadlinesForDate(fullDate) : [];

        return (
            <div className="bg-white p-4 border border-slate-200 shadow-xl rounded-xl z-50 text-sm min-w-[180px]">
                <p className="font-bold text-slate-800 mb-2 flex items-center gap-2">
                    {label}
                    {dataPoint?.hasNote && <StickyNote size={12} className="text-amber-500" />}
                </p>
                {dayWeather && (
                    <div className="flex items-center gap-1.5 text-xs text-sky-800 bg-sky-50 border border-sky-100 px-2.5 py-1.5 rounded-lg mb-2">
                        {dayWeather.conditionCategory === 'rain' ? (
                            <CloudRain size={13} className="text-sky-500 flex-shrink-0" />
                        ) : dayWeather.conditionCategory === 'cloudy' ? (
                            <Cloud size={13} className="text-sky-500 flex-shrink-0" />
                        ) : (
                            <Sun size={13} className="text-amber-500 flex-shrink-0" />
                        )}
                        <span className="font-semibold">{dayWeather.condition}</span>
                        <span className="font-medium text-sky-600">
                            {Math.round(dayWeather.tempHigh)}° / {Math.round(dayWeather.tempLow)}°F
                        </span>
                        {dayWeather.hasRain && dayWeather.precipitationSum > 0 && (
                            <span className="text-blue-600 font-semibold">({dayWeather.precipitationSum}&quot; rain)</span>
                        )}
                    </div>
                )}
                {dayHeadlines.length > 0 && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg mb-2">
                        <Newspaper size={13} className="text-slate-500 flex-shrink-0 mt-0.5" />
                        <ol className="flex flex-col gap-0.5">
                            {dayHeadlines
                                .filter(
                                    (item, index, arr) =>
                                        arr.findIndex((other) => other.rank === item.rank) === index
                                )
                                .map((item) => (
                                    <li key={item.id ?? item.rank} className="line-clamp-2">
                                    <span className="font-bold text-slate-600">{item.rank}. </span>
                                    <span className="font-semibold">{item.headline}</span>
                                    <span className="text-slate-600"> — {item.source}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
                {payload.map((entry) => (
                    <div key={entry.name} className="flex items-center gap-2 mb-1">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: entry.color }} />
                        <span className="text-slate-600 capitalize">{entry.name}:</span>
                        <span className="font-semibold">{entry.value}</span>
                    </div>
                ))}
                {dayNotes.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                        <p className="text-xs font-bold text-amber-600 uppercase tracking-wider mb-2">📝 Notes</p>
                        {dayNotes.map((note: DailyNote) => (
                            <div key={note.id} className="text-xs text-slate-600 mb-1">
                                <span className="font-medium text-slate-700 capitalize">{note.serviceType}:</span>{' '}
                                <span className="line-clamp-2">{note.noteText}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    };

    const weatherImpact = useMemo(() => {
        const stats: Record<'sunny' | 'cloudy' | 'rain', { totalMeals: number; serviceDays: number; dates: string[] }> = {
            sunny: { totalMeals: 0, serviceDays: 0, dates: [] },
            cloudy: { totalMeals: 0, serviceDays: 0, dates: [] },
            rain: { totalMeals: 0, serviceDays: 0, dates: [] },
        };

        for (const day of dailyData) {
            if (!day.fullDate || day.meals === 0) continue;
            const w = getWeatherForDate(day.fullDate);
            if (!w) continue;
            const category = w.conditionCategory === 'sunny' ? 'sunny' : w.conditionCategory === 'cloudy' ? 'cloudy' : w.conditionCategory === 'rain' ? 'rain' : null;
            if (category) {
                stats[category].totalMeals += day.meals;
                stats[category].serviceDays += 1;
                stats[category].dates.push(day.fullDate);
            }
        }

        const sunnyAvg = stats.sunny.serviceDays > 0 ? Math.round(stats.sunny.totalMeals / stats.sunny.serviceDays) : null;
        const cloudyAvg = stats.cloudy.serviceDays > 0 ? Math.round(stats.cloudy.totalMeals / stats.cloudy.serviceDays) : null;
        const rainAvg = stats.rain.serviceDays > 0 ? Math.round(stats.rain.totalMeals / stats.rain.serviceDays) : null;

        const hasAnyWeatherData = stats.sunny.serviceDays > 0 || stats.cloudy.serviceDays > 0 || stats.rain.serviceDays > 0;

        return {
            stats,
            sunnyAvg,
            cloudyAvg,
            rainAvg,
            hasAnyWeatherData,
        };
    }, [dailyData, getWeatherForDate]);

    const dailyMealsWeatherRows = useMemo(() => {
        // The Daily Meals & Weather table counts every meal type except lunch
        // bags, even when the lunch-bag filter is on for the charts and
        // totals above. When the filter is off, the day totals already
        // exclude bags, so there is nothing further to subtract.
        const subtractBags = demoMealTypeFilters.lunchBags;
        return dailyData
            .map((day) => ({
                fullDate: day.fullDate,
                dateLabel: day.date,
                meals: subtractBags
                    ? Math.max(0, day.meals - (dailyCountMaps.lunchBagsByDay.get(day.fullDate) || 0))
                    : day.meals,
            }))
            .filter((day) => day.meals > 0);
    }, [dailyData, dailyCountMaps, demoMealTypeFilters]);

    // Render Trends
    const renderTrends = () => (
        <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
                <h3 className="text-sm font-extrabold text-slate-600 uppercase tracking-widest mb-6 flex items-center gap-2">
                    <TrendingUp size={16} /> Service Trends
                    {dailyData.some(d => d.hasNote) && (
                        <span className="text-amber-700 flex items-center gap-1 text-[10px] font-bold bg-amber-50 px-2 py-0.5 rounded-full">
                            <StickyNote size={10} />
                            {dailyData.filter(d => d.hasNote).length} days with notes
                        </span>
                    )}
                </h3>
                <div className="h-[300px] md:h-[400px] w-full">
                    {isMounted && dailyData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                            <AreaChart data={dailyData}>
                                <defs>
                                    <linearGradient id="colorMeals" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="colorShowers" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.2} />
                                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="colorLaundry" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2} />
                                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="colorBicycles" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="colorHaircuts" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2} />
                                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: mobile ? 8 : 10, fontWeight: 600, fill: '#9ca3af' }} interval={mobile ? 'equidistantPreserveStart' : 'preserveStartEnd'} angle={-45} textAnchor="end" height={mobile ? 45 : 60} dy={10} />
                                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: mobile ? 8 : 10, fontWeight: 600, fill: '#9ca3af' }} width={mobile ? 25 : 40} />
                                <Tooltip content={<CustomChartTooltip />} wrapperStyle={{ zIndex: 50 }} />
                                {!mobile && <Legend />}
                                {selectedPrograms.includes('meals') && (
                                    <Area type="monotone" dataKey="meals" stroke="#3b82f6" strokeWidth={2} fillOpacity={1} fill="url(#colorMeals)" />
                                )}
                                {selectedPrograms.includes('showers') && (
                                    <Area type="monotone" dataKey="showers" stroke="#0ea5e9" strokeWidth={2} fillOpacity={1} fill="url(#colorShowers)" />
                                )}
                                {selectedPrograms.includes('laundry') && (
                                    <Area type="monotone" dataKey="laundry" stroke="#8b5cf6" strokeWidth={2} fillOpacity={1} fill="url(#colorLaundry)" />
                                )}
                                {selectedPrograms.includes('bicycles') && (
                                    <Area type="monotone" dataKey="bicycles" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorBicycles)" />
                                )}
                                {selectedPrograms.includes('haircuts') && (
                                    <Area type="monotone" dataKey="haircuts" stroke="#f59e0b" strokeWidth={2} fillOpacity={1} fill="url(#colorHaircuts)" />
                                )}
                            </AreaChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="h-full flex items-center justify-center bg-slate-50 rounded-xl animate-pulse">
                            <span className="text-slate-600">Loading chart...</span>
                        </div>
                    )}
                </div>
            </div>

            {weatherImpact.hasAnyWeatherData && (
                <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
                    <h3 className="text-sm font-extrabold text-slate-600 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <CloudRain size={16} className="text-sky-500" /> Weather &amp; Guest Attendance Impact
                    </h3>
                    <p className="text-xs text-slate-500 mb-4">
                        Average meal attendance in Mountain View, CA by weather condition during this period:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="p-4 rounded-xl border border-amber-100 bg-amber-50/50 flex flex-col justify-between">
                            <div className="flex items-center gap-2 mb-2 text-amber-700">
                                <Sun size={18} />
                                <span className="font-bold text-sm">Sunny / Clear Days</span>
                            </div>
                            <div>
                                <div className="text-2xl font-extrabold text-amber-900">
                                    {weatherImpact.sunnyAvg !== null ? `${weatherImpact.sunnyAvg} meals` : '—'}
                                </div>
                                <div className="text-xs text-amber-600 mt-1">
                                    {weatherImpact.stats.sunny.serviceDays} service days recorded
                                </div>
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 flex flex-col justify-between">
                            <div className="flex items-center gap-2 mb-2 text-slate-700">
                                <Cloud size={18} />
                                <span className="font-bold text-sm">Cloudy Days</span>
                            </div>
                            <div>
                                <div className="text-2xl font-extrabold text-slate-900">
                                    {weatherImpact.cloudyAvg !== null ? `${weatherImpact.cloudyAvg} meals` : '—'}
                                </div>
                                <div className="text-xs text-slate-600 mt-1">
                                    {weatherImpact.stats.cloudy.serviceDays} service days recorded
                                </div>
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/50 flex flex-col justify-between">
                            <div className="flex items-center gap-2 mb-2 text-blue-700">
                                <CloudRain size={18} />
                                <span className="font-bold text-sm">Rainy Days</span>
                            </div>
                            <div>
                                <div className="text-2xl font-extrabold text-blue-900">
                                    {weatherImpact.rainAvg !== null ? `${weatherImpact.rainAvg} meals` : '—'}
                                </div>
                                <div className="text-xs text-blue-600 mt-1">
                                    {weatherImpact.stats.rain.serviceDays} service days recorded
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <DailyMealsWeatherTable
                rows={dailyMealsWeatherRows}
                title="Daily Meals & Weather"
                subtitle="Meals served per service day (excluding lunch bags) with Mountain View conditions"
            />
        </div>
    );

    // Render Demographics
    const renderDemographics = () => (
        <div className="space-y-6">
            {/* Demographics Results */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-4 sm:mb-6">
                    <div className="flex items-center gap-2">
                        <Users size={20} className="text-emerald-700" />
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Guest Demographics</h3>
                    </div>
                    <span className="self-start px-3 py-1 text-sm font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-full">
                        {demographics.total} active guests
                    </span>
                </div>

                {demographics.total === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                        <Users size={48} className="mx-auto mb-4 text-slate-300" />
                        <p className="font-medium">No guests found for the selected filters.</p>
                        <p className="text-sm mt-1">Try expanding the date range or adjusting filters.</p>
                        {hasActiveDemoFilters && (
                            <button
                                onClick={clearDemographicFilters}
                                className="mt-4 px-4 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                            >
                                Clear Demographic Filters
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                        {[
                            { title: 'Housing Status', data: demographics.housingCounts },
                            { title: 'Age Groups', data: demographics.ageCounts },
                            { title: 'Gender', data: demographics.genderCounts },
                            { title: 'Location', data: demographics.locationCounts },
                        ].map(({ title, data }) => {
                            const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
                            const total = entries.reduce((sum, [, count]) => sum + count, 0);
                            const maxCount = entries.length > 0 ? entries[0][1] : 1;
                            return (
                                <div key={title} className="bg-slate-50 rounded-xl p-3 sm:p-4 border border-slate-100">
                                    <h4 className="font-extrabold text-slate-900 mb-3 sm:mb-4 text-xs sm:text-sm uppercase tracking-wider">{title}</h4>
                                    <div className="space-y-2.5">
                                        {entries.slice(0, 5).map(([label, count], idx) => (
                                            <div key={label}>
                                                <div className="flex items-center justify-between mb-1">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                                                        <span className="text-sm text-slate-700 truncate">{label}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                                                        <span className="text-sm font-bold text-slate-900">{count}</span>
                                                        <span className="text-xs text-slate-500">({total > 0 ? ((count / total) * 100).toFixed(0) : 0}%)</span>
                                                    </div>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full transition-all"
                                                        style={{ width: `${maxCount > 0 ? (count / maxCount) * 100 : 0}%`, backgroundColor: COLORS[idx % COLORS.length] }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                        {entries.length > 5 && (
                                            <p className="text-xs text-slate-600 pt-1">+{entries.length - 5} more</p>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-3">
                        <Activity className="text-emerald-700" /> Analytics & Reports
                    </h2>
                    <p className="text-sm text-slate-500 font-medium mt-1">Comprehensive insights and time-based visualizations</p>
                </div>
            </div>

            {/* Time Range Selector */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                    <Calendar size={16} className="text-slate-400" />
                    {TIME_PRESETS.map(preset => (
                        <button
                            key={preset.id}
                            onClick={() => setSelectedPreset(preset.id)}
                            className={cn(
                                "px-4 py-2 rounded-xl text-sm font-bold transition-all",
                                selectedPreset === preset.id
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>

                {/* Custom Date Range Inputs */}
                {selectedPreset === 'custom' && (
                    <div className="flex flex-wrap items-center gap-4 mt-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center gap-2">
                            <label className="text-sm font-medium text-slate-600">From:</label>
                            <input
                                type="date"
                                value={customStartDate}
                                onChange={(e) => setCustomStartDate(e.target.value)}
                                max={customEndDate}
                                className="px-3 py-2 rounded-lg border border-slate-200 text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <label className="text-sm font-medium text-slate-600">To:</label>
                            <input
                                type="date"
                                value={customEndDate}
                                onChange={(e) => setCustomEndDate(e.target.value)}
                                min={customStartDate}
                                max={todayPacificDateString()}
                                className="px-3 py-2 rounded-lg border border-slate-200 text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        </div>
                        <span className="text-sm text-slate-500">
                            ({dateRange.days} day{dateRange.days !== 1 ? 's' : ''} selected)
                        </span>
                    </div>
                )}

                {/* Compare to previous period toggle */}
                <div className="flex items-center gap-4 mt-4 pt-4 border-t border-slate-100">
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-600">
                        <input
                            type="checkbox"
                            checked={showComparison}
                            onChange={(e) => setShowComparison(e.target.checked)}
                            className="h-5 w-5 rounded"
                        />
                        Compare to previous period
                    </label>
                    {showComparison && (
                        <span className="text-xs text-slate-600">
                            {new Date(prevPeriod.start + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })} — {new Date(prevPeriod.end + 'T12:00:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })}
                        </span>
                    )}
                </div>
            </div>

            {/* Program Selector */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
                <p className="text-xs font-extrabold text-slate-600 uppercase tracking-widest mb-3">Select Programs</p>
                <div className="flex flex-wrap gap-2">
                    {PROGRAMS.map(program => {
                        const Icon = program.icon;
                        const isSelected = selectedPrograms.includes(program.id);
                        return (
                            <button
                                key={program.id}
                                onClick={() => toggleProgram(program.id)}
                                className={cn(
                                    "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all border-2",
                                    isSelected
                                        ? `${program.bgColor} ${program.textColor} ${program.borderColor}`
                                        : "bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-300"
                                )}
                            >
                                <Icon size={16} />
                                {program.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Meal Type Filters — visible when Meals program is selected */}
            {selectedPrograms.includes('meals') && <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                        <Utensils size={16} className="text-slate-400" />
                        <p className="text-xs font-extrabold text-slate-600 uppercase tracking-widest">Meal Types</p>
                    </div>
                    <div className="flex gap-3">
                        <button onClick={selectAllDemoMealTypes} className="min-h-10 text-xs text-emerald-700 hover:underline flex items-center gap-1 px-2 py-1 rounded-md font-medium hover:bg-emerald-50">
                            <Check size={12} /> All
                        </button>
                        <button onClick={clearDemoMealTypes} className="min-h-10 text-xs text-slate-600 hover:underline flex items-center gap-1 px-2 py-1 rounded-md font-medium hover:bg-slate-100">
                            <X size={12} /> Clear
                        </button>
                    </div>
                </div>
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    {DEMO_MEAL_TYPE_OPTIONS.map(type => {
                        const isSelected = demoMealTypeFilters[type.key];
                        return (
                            <button
                                key={type.key}
                                onClick={() => toggleDemoMealType(type.key)}
                                className={cn(
                                    "min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all",
                                    isSelected
                                        ? "text-white border-transparent"
                                        : "bg-white text-slate-400 border-slate-200"
                                )}
                                style={isSelected ? { backgroundColor: type.color } : {}}
                            >
                                {type.label}
                            </button>
                        );
                    })}
                </div>
            </div>}

            {/* Demographic Filters */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                        <Filter size={16} className="text-slate-400" />
                        <p className="text-xs font-extrabold text-slate-600 uppercase tracking-widest">Demographic Filters</p>
                    </div>
                    {hasActiveDemoFilters && (
                        <button
                            onClick={clearDemographicFilters}
                            className="min-h-10 text-xs text-red-500 hover:underline flex items-center gap-1 px-2 py-1 rounded-md font-medium hover:bg-red-50"
                        >
                            <X size={12} /> Clear Filters
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Location Filter */}
                    <div>
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            <MapPin size={12} /> Location
                        </label>
                        <select
                            value={filterLocation[0] || 'all'}
                            onChange={e => setFilterLocation(prev => nextSelectedFilter(prev, e.target.value))}
                            className={cn(
                                "w-full px-3 py-2 rounded-lg border text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors",
                                filterLocation.length > 0
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-slate-200 bg-white text-slate-700"
                            )}
                        >
                            <option value="all">All Locations</option>
                            {locationOptions.map(loc => (
                                <option key={loc} value={loc}>{loc}</option>
                            ))}
                            <option value="Unknown">Unknown</option>
                        </select>
                    </div>

                    {/* Age Group Filter */}
                    <div>
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            <Users size={12} /> Age Group
                        </label>
                        <select
                            value={filterAgeGroup[0] || 'all'}
                            onChange={e => setFilterAgeGroup(prev => nextSelectedFilter(prev, e.target.value))}
                            className={cn(
                                "w-full px-3 py-2 rounded-lg border text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors",
                                filterAgeGroup.length > 0
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-slate-200 bg-white text-slate-700"
                            )}
                        >
                            <option value="all">All Age Groups</option>
                            {AGE_GROUPS.map(ag => (
                                <option key={ag} value={ag}>{ag}</option>
                            ))}
                            <option value="Unknown">Unknown</option>
                        </select>
                    </div>

                    {/* Gender Filter */}
                    <div>
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            <UserCheck size={12} /> Gender
                        </label>
                        <select
                            value={filterGender[0] || 'all'}
                            onChange={e => setFilterGender(prev => nextSelectedFilter(prev, e.target.value))}
                            className={cn(
                                "w-full px-3 py-2 rounded-lg border text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors",
                                filterGender.length > 0
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-slate-200 bg-white text-slate-700"
                            )}
                        >
                            <option value="all">All Genders</option>
                            {GENDERS.map(g => (
                                <option key={g} value={g}>{g}</option>
                            ))}
                        </select>
                    </div>

                    {/* Housing Status Filter */}
                    <div>
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            <Home size={12} /> Housing Status
                        </label>
                        <select
                            value={filterHousing[0] || 'all'}
                            onChange={e => setFilterHousing(prev => nextSelectedFilter(prev, e.target.value))}
                            className={cn(
                                "w-full px-3 py-2 rounded-lg border text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors",
                                filterHousing.length > 0
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-slate-200 bg-white text-slate-700"
                            )}
                        >
                            <option value="all">All Statuses</option>
                            {HOUSING_STATUSES.map(hs => (
                                <option key={hs} value={hs}>{hs}</option>
                            ))}
                            <option value="Unknown">Unknown</option>
                        </select>
                    </div>
                </div>
                {(hasActiveDemoFilters || hasActiveMealTypeFilters) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {filterLocation.map(location => (
                            <span key={`location-${location}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <MapPin size={10} /> {location}
                                <button onClick={() => setFilterLocation(prev => prev.filter(v => v !== location))} className="ml-0.5 hover:text-emerald-950"><X size={10} /></button>
                            </span>
                        ))}
                        {filterAgeGroup.map(ageGroup => (
                            <span key={`age-${ageGroup}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <Users size={10} /> {ageGroup}
                                <button onClick={() => setFilterAgeGroup(prev => prev.filter(v => v !== ageGroup))} className="ml-0.5 hover:text-emerald-950"><X size={10} /></button>
                            </span>
                        ))}
                        {filterGender.map(gender => (
                            <span key={`gender-${gender}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <UserCheck size={10} /> {gender}
                                <button onClick={() => setFilterGender(prev => prev.filter(v => v !== gender))} className="ml-0.5 hover:text-emerald-950"><X size={10} /></button>
                            </span>
                        ))}
                        {filterHousing.map(housing => (
                            <span key={`housing-${housing}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <Home size={10} /> {housing}
                                <button onClick={() => setFilterHousing(prev => prev.filter(v => v !== housing))} className="ml-0.5 hover:text-emerald-950"><X size={10} /></button>
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* View Tabs */}
            <div className="bg-white rounded-2xl border border-slate-100 p-1.5 sm:p-2 shadow-sm">
                <nav className="grid grid-cols-3 gap-1">
                    {VIEWS.map(view => {
                        const Icon = view.icon;
                        return (
                            <button
                                key={view.id}
                                onClick={() => setActiveView(view.id)}
                                className={cn(
                                    "flex min-w-0 items-center justify-center gap-1 sm:gap-2 px-2 sm:px-6 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-all",
                                    activeView === view.id
                                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                        : "text-slate-500 hover:bg-slate-100"
                                )}
                            >
                                <Icon size={16} />
                                <span className="truncate">{view.label}</span>
                            </button>
                        );
                    })}
                </nav>
            </div>

            {/* Content */}
            <div>
                {activeView === 'overview' && renderOverview()}
                {activeView === 'trends' && renderTrends()}
                {activeView === 'demographics' && renderDemographics()}
            </div>
        </div>
    );
}
