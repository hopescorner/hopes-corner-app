'use client';

import { useState, useMemo, memo, useCallback, useRef, useEffect } from 'react';
import { AGE_GROUPS, MAX_EXTRA_MEALS_PER_DAY, MAX_TOTAL_MEALS_PER_DAY } from '@/lib/constants/constants';
import dynamic from 'next/dynamic';
import {
    ChevronDown,
    ChevronUp,
    Bell,
    History,
    AlertTriangle,
    UserCheck,
    X,
    Mars,
    Venus,
    CircleHelp,
    NonBinary,
    Plus,
    Link2,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { VibratingBellIcon } from '@/components/icons/VibratingBellIcon';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { findNextAvailableShowerSlot, findNextAvailableLaundrySlot, type NextAvailableShowerSlot, type NextAvailableLaundrySlot } from '@/lib/utils/nextAvailableSlot';
import { findNextAvailableHaircutSlot, isHaircutActiveStatus, type NextAvailableHaircutSlot } from '@/lib/utils/haircutSlots';
import { getEffectiveCapacity as effectiveCapacityFor } from '@/lib/utils/blockedSlots';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useModalStore } from '@/stores/useModalStore';
import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { useRemindersStore } from '@/stores/useRemindersStore';
import { useCheckInStore } from '@/stores/useCheckInStore';
import { executeOptimisticMeal } from '@/lib/checkin/clientCommands';
import type { CheckInGuestContext } from '@/types/checkin';
import type { 
    MealStatusMap, 
    ServiceStatusMap, 
    ActionStatusMap,
    RecentGuestsMap,
    LastVisitDateMap,
    TodayMealStatus,
    TodayServiceStatus,
    TodayGuestActions
} from '@/stores/selectors/todayStatusSelectors';
import {
    defaultMealStatus,
    defaultServiceStatus,
    defaultActionStatus
} from '@/stores/selectors/todayStatusSelectors';
import toast from 'react-hot-toast';
import { useShallow } from 'zustand/react/shallow';
import { getGuestBanDetails } from '@/lib/utils/banUtils';
import { GuestIdentity } from './GuestIdentity';
import { GuestMealActions, GuestExtraMealSection } from './GuestMealActions';
import { GuestQuickServiceSlots, GuestServiceSlots, GuestAdditionalServices } from './GuestServiceSlots';
import { GuestLinkedSection } from './GuestLinkedSection';
import { GuestWarningsPanel } from './GuestWarnings';
import { GuestMoreMenu } from './GuestMoreMenu';

const LinkedGuestsList = dynamic(() => import('./LinkedGuestsList'));
import { GuestBanNotice } from './GuestBanNotice';
const GuestEditModal = dynamic(() => import('@/components/modals/GuestEditModal').then((module) => module.GuestEditModal));
const BanManagementModal = dynamic(() => import('@/components/modals/BanManagementModal').then((module) => module.BanManagementModal));
const WarningManagementModal = dynamic(() => import('@/components/modals/WarningManagementModal').then((module) => module.WarningManagementModal));
const ReminderManagementModal = dynamic(() => import('@/components/modals/ReminderManagementModal').then((module) => module.ReminderManagementModal));
const GuestHistoryModal = dynamic(() => import('@/components/modals/GuestHistoryModal').then((module) => module.GuestHistoryModal));
const MobileServiceSheet = dynamic(() => import('@/components/checkin/MobileServiceSheet').then((module) => module.MobileServiceSheet));

interface GuestCardProps {
    guest: any;
    isSelected?: boolean;
    searchQuery?: string;
    pendingSync?: boolean;
    onSelect?: () => void;
    compact?: boolean;
    onClearSearch?: () => void;
    mealStatusMap?: MealStatusMap;
    serviceStatusMap?: ServiceStatusMap;
    actionStatusMap?: ActionStatusMap;
    recentGuestsMap?: RecentGuestsMap;
    lastVisitDateMap?: LastVisitDateMap;
    nextAvailableShowerSlot?: NextAvailableShowerSlot | null;
    nextAvailableLaundrySlot?: NextAvailableLaundrySlot | null;
    nextAvailableHaircutSlot?: NextAvailableHaircutSlot | null;
    laundryLimitReached?: boolean;
    disableLayoutAnimation?: boolean;
    warningsCount?: number;
    linkedGuestsCount?: number;
    activeRemindersCount?: number;
    onExpandedChange?: (guestId: string, expanded: boolean) => void;
    loadGuestContext?: () => Promise<void>;
    guestContext?: CheckInGuestContext | null;
}

type PureGuestCardProps = GuestCardProps & {
    mealRecords: any[];
    extraMealRecords: any[];
    showerRecords: any[];
    laundryRecords: any[];
    bicycleRecords: any[];
    haircutRecords: any[];
    holidayRecords: any[];

    addMealRecord: (guestId: string, count?: number, pickedUpByGuestId?: string | null, serviceDate?: string) => Promise<any>;
    addExtraMealRecord: (guestId: string, count?: number) => Promise<any>;
    addShowerRecord?: (guestId: string, slotTime: string) => Promise<any>;
    addShowerWaitlist?: (guestId: string) => Promise<any>;
    addLaundryRecord?: (guestId: string, type: 'onsite' | 'offsite', slotTime?: string, bagNumber?: string) => Promise<any>;
    addHaircutRecord: (guestId: string, options?: { serviceDate?: string; slotTime?: string; stylistName?: string }) => Promise<any>;
    addHolidayRecord: (guestId: string) => Promise<any>;
    isSlotBlocked?: (serviceType: 'shower' | 'laundry', slot: string, date: string) => boolean;
    getEffectiveCapacity?: (serviceType: 'shower' | 'laundry', slot: string, date: string) => number;

    setShowerPickerGuest: (guest: any) => void;
    setLaundryPickerGuest: (guest: any) => void;
    setBicyclePickerGuest: (guest: any) => void;
    setHaircutPickerGuest?: (guest: any, serviceDate?: string | null) => void;

    addAction: (type: any, data?: any) => void;
    undoAction: (actionId: string) => Promise<any>;
    getActionsForGuestToday: (guestId: string) => any[];
    actionHistory?: any[];
};

const EMPTY_ARRAY: any[] = [];

const normalizeGuestName = (value?: string | null) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || '';

const getGuestFullName = (guest: { name?: string; firstName?: string; lastName?: string }) =>
    guest.name?.trim() || `${guest.firstName || ''} ${guest.lastName || ''}`.trim();

const getGuestDisplayName = (guest: { preferredName?: string; name?: string; firstName?: string; lastName?: string }) =>
    guest.preferredName?.trim() || getGuestFullName(guest) || 'Unknown';

const getGuestAgeRange = (value: unknown) => {
    if (value === null || value === undefined) return '';

    const normalizedValue = String(value).trim();
    if (!/^\d+$/.test(normalizedValue)) return normalizedValue;

    const exactAge = Number(normalizedValue);
    if (exactAge <= 17) return AGE_GROUPS[2];
    if (exactAge <= 59) return AGE_GROUPS[0];
    return AGE_GROUPS[1];
};

const getGuestGenderPresentation = (value: unknown) => {
    const gender = String(value || '').trim();

    switch (gender.toLowerCase()) {
        case 'male':
            return { Icon: Mars, shortLabel: 'M' };
        case 'female':
            return { Icon: Venus, shortLabel: 'F' };
        case 'non-binary':
            return { Icon: NonBinary, shortLabel: 'NB' };
        case 'unknown':
            return { Icon: CircleHelp, shortLabel: 'Unknown' };
        default:
            return { Icon: CircleHelp, shortLabel: gender };
    }
};

const EMPTY_NAMES: string[] = [];

function PureGuestCard({
    guest,
    isSelected = false,
    searchQuery,
    pendingSync = false,
    onSelect,
    compact = false,
    onClearSearch,
    mealStatusMap,
    serviceStatusMap,
    actionStatusMap,
    recentGuestsMap,
    lastVisitDateMap,
    nextAvailableShowerSlot: propNextAvailableShowerSlot,
    nextAvailableLaundrySlot: propNextAvailableLaundrySlot,
    nextAvailableHaircutSlot: propNextAvailableHaircutSlot,
    laundryLimitReached = false,
    disableLayoutAnimation: _disableLayoutAnimation = false,
    warningsCount,
    linkedGuestsCount,
    activeRemindersCount,
    onExpandedChange,
    mealRecords,
    extraMealRecords,
    showerRecords,
    laundryRecords,
    bicycleRecords,
    haircutRecords,
    holidayRecords,
    addMealRecord,
    addExtraMealRecord,
    addShowerRecord,
    addShowerWaitlist,
    addLaundryRecord,
    addHaircutRecord,
    addHolidayRecord,
    isSlotBlocked,
    getEffectiveCapacity,
    setShowerPickerGuest,
    setLaundryPickerGuest,
    setBicyclePickerGuest,
    setHaircutPickerGuest,
    addAction,
    undoAction,
    getActionsForGuestToday,
    actionHistory,
    loadGuestContext,
    guestContext,
}: PureGuestCardProps) {
    const [isExpanded, setIsExpanded] = useState(false);
    const [isPending, setIsPending] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showBanModal, setShowBanModal] = useState(false);
    const [showWarningModal, setShowWarningModal] = useState(false);
    const [showReminderModal, setShowReminderModal] = useState(false);
    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [showMobileSheet, setShowMobileSheet] = useState(false);
    const [showLinkGuestPanel, setShowLinkGuestPanel] = useState(false);
    const [pulses, setPulses] = useState<Record<string, number>>({});
    const pulseTokenRef = useRef(0);

    const triggerSuccessPulse = useCallback((...targets: string[]) => {
        const token = ++pulseTokenRef.current;
        const next: Record<string, number> = {};
        targets.forEach((target, index) => {
            next[target] = index * 140;
        });
        setPulses(next);
        window.setTimeout(() => {
            if (pulseTokenRef.current === token) setPulses({});
        }, 700 + targets.length * 140);
    }, []);

    useEffect(() => () => {
        pulseTokenRef.current += 1;
    }, []);

    const warningBadgeCount = warningsCount ?? 0;
    const linkedBadgeCount = linkedGuestsCount ?? 0;
    const reminderBadgeCount = activeRemindersCount ?? 0;

    const linkedGuestIds = useGuestsStore(
        useShallow((s) => {
            const ids = new Set<string>();
            for (const p of s.guestProxies || []) {
                if (p.guestId === guest.id && p.proxyId && p.proxyId !== guest.id) {
                    ids.add(p.proxyId);
                } else if (p.proxyId === guest.id && p.guestId && p.guestId !== guest.id) {
                    ids.add(p.guestId);
                }
            }
            return Array.from(ids);
        })
    );

    const effectiveLinkedIds = useMemo(() => {
        if (guestContext?.linkedGuests) {
            return Array.from(new Set(guestContext.linkedGuests.map((g) => g.id)));
        }
        return linkedGuestIds;
    }, [guestContext, linkedGuestIds]);

    const totalLinkedCount = guestContext
        ? effectiveLinkedIds.length
        : Math.max(linkedBadgeCount, effectiveLinkedIds.length);

    const today = todayPacificDateString();
    const servedLinkedIds = useMemo(() => new Set(effectiveLinkedIds.filter((id) => (
        mealStatusMap
            ? mealStatusMap.get(id)?.hasMeal
            : mealRecords.some((record) => record.guestId === id && (record.dateKey || pacificDateStringFrom(record.date)) === today)
    ))), [mealStatusMap, effectiveLinkedIds, mealRecords, today]);
    const linkedServedCount = servedLinkedIds.size;
    const linkedNames = useGuestsStore(useShallow((state) => {
        if (effectiveLinkedIds.length === 0) return EMPTY_NAMES;
        const ids = new Set(effectiveLinkedIds);
        return (state.guests ?? [])
            .filter((linked) => ids.has(linked.id))
            .map(getGuestDisplayName);
    }));

    const [haircutDate, setHaircutDate] = useState(today);
    const displayName = getGuestDisplayName(guest);
    const fullName = getGuestFullName(guest);
    const showFullName = Boolean(fullName) && normalizeGuestName(displayName) !== normalizeGuestName(fullName);
    const ageRange = getGuestAgeRange(guest.age);
    const genderPresentation = getGuestGenderPresentation(guest.gender);

    const blockedSlotFn = useMemo(() => isSlotBlocked || (() => false), [isSlotBlocked]);
    const effectiveCapacityFn = useMemo(() => getEffectiveCapacity, [getEffectiveCapacity]);

    const computedNextAvailableShowerSlot = useMemo(() => {
        if (propNextAvailableShowerSlot !== undefined) return null;
        return findNextAvailableShowerSlot(showerRecords, blockedSlotFn, today, effectiveCapacityFn);
    }, [propNextAvailableShowerSlot, showerRecords, blockedSlotFn, effectiveCapacityFn, today]);

    const nextAvailableShowerSlot = propNextAvailableShowerSlot !== undefined
        ? propNextAvailableShowerSlot
        : computedNextAvailableShowerSlot;

    const computedNextAvailableLaundrySlot = useMemo(() => {
        if (propNextAvailableLaundrySlot !== undefined) return null;
        return findNextAvailableLaundrySlot(laundryRecords, blockedSlotFn, today, effectiveCapacityFn);
    }, [propNextAvailableLaundrySlot, laundryRecords, blockedSlotFn, effectiveCapacityFn, today]);

    const nextAvailableLaundrySlot = propNextAvailableLaundrySlot !== undefined
        ? propNextAvailableLaundrySlot
        : computedNextAvailableLaundrySlot;

    const computedNextAvailableHaircutSlot = useMemo(() => {
        if (propNextAvailableHaircutSlot !== undefined) return null;
        return findNextAvailableHaircutSlot(haircutRecords, today);
    }, [propNextAvailableHaircutSlot, haircutRecords, today]);

    const nextAvailableHaircutSlot = propNextAvailableHaircutSlot !== undefined
        ? propNextAvailableHaircutSlot
        : computedNextAvailableHaircutSlot;

    const localMealStatus = useMemo(() => {
        if (mealStatusMap) return defaultMealStatus;
        const todayRecord = mealRecords.find(
            (r) => r.guestId === guest.id && pacificDateStringFrom(r.date) === today
        );
        const todayExtras = (extraMealRecords || []).filter(
            (r) => r.guestId === guest.id && pacificDateStringFrom(r.date) === today
        );
        const extraCount = todayExtras.reduce((sum, r) => sum + (r.count || 1), 0);
        const baseCount = todayRecord?.count || 0;
        const total = baseCount + extraCount;
        return {
            hasMeal: !!todayRecord,
            mealRecord: todayRecord,
            mealCount: baseCount,
            extraMealCount: extraCount,
            totalMeals: total,
            hasReachedMealLimit: total >= MAX_TOTAL_MEALS_PER_DAY,
            hasReachedExtraMealLimit: extraCount >= MAX_EXTRA_MEALS_PER_DAY,
        };
    }, [mealRecords, extraMealRecords, guest.id, today]);

    const localServiceStatus = useMemo(() => {
        if (serviceStatusMap) return defaultServiceStatus;
        const shower = showerRecords.find(
            (r) =>
                r.guestId === guest.id &&
                pacificDateStringFrom(r.date) === today &&
                r.status !== 'cancelled' &&
                r.status !== 'no_show'
        );
        const laundry = laundryRecords.find(
            (r) =>
                r.guestId === guest.id &&
                pacificDateStringFrom(r.date) === today &&
                r.status !== 'cancelled' &&
                r.status !== 'no_show'
        );
        const bicycle = (bicycleRecords || []).find(
            (r) => r.guestId === guest.id && pacificDateStringFrom(r.date) === today
        );
        const haircut = (haircutRecords || []).find(
            (r) => r.guestId === guest.id && pacificDateStringFrom(r.date) === today && isHaircutActiveStatus(r.status)
        );
        const holiday = (holidayRecords || []).find(
            (r) => r.guestId === guest.id && pacificDateStringFrom(r.date) === today
        );
        return {
            hasShower: !!shower,
            hasLaundry: !!laundry,
            hasBicycle: !!bicycle,
            hasHaircut: !!haircut,
            hasHoliday: !!holiday,
            showerRecord: shower ? { id: shower.id, time: shower.time, status: shower.status } : undefined,
            laundryRecord: laundry ? { id: laundry.id, time: laundry.time, status: laundry.status } : undefined,
            bicycleRecord: bicycle ? { id: bicycle.id, status: bicycle.status } : undefined,
            haircutRecord: haircut
                ? {
                    id: haircut.id,
                    time: haircut.slotTime ?? null,
                    status: haircut.status || 'done',
                    stylistName: haircut.stylistName ?? null,
                }
                : undefined,
            holidayRecord: holiday ? { id: holiday.id } : undefined,
        };
    }, [showerRecords, laundryRecords, bicycleRecords, haircutRecords, holidayRecords, guest.id, today]);

    const localActionStatus = useMemo(() => {
        if (actionStatusMap) return defaultActionStatus;
        void actionHistory;
        const actions = getActionsForGuestToday(guest.id);
        return {
            mealActionId: actions.find(a => a.type === 'MEAL_ADDED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            extraMealActionId: actions.find(a => a.type === 'EXTRA_MEALS_ADDED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            showerActionId: actions.find(a => a.type === 'SHOWER_BOOKED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            laundryActionId: actions.find(a => a.type === 'LAUNDRY_BOOKED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            bicycleActionId: actions.find(a => a.type === 'BICYCLE_LOGGED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            haircutActionId: actions.find(a => a.type === 'HAIRCUT_LOGGED' && pacificDateStringFrom(a.timestamp) === today)?.id,
            holidayActionId: actions.find(a => a.type === 'HOLIDAY_LOGGED' && pacificDateStringFrom(a.timestamp) === today)?.id,
        };
    }, [actionStatusMap, actionHistory, getActionsForGuestToday, guest.id, today]);

    const mealStatus: TodayMealStatus = mealStatusMap 
        ? (mealStatusMap.get(guest.id) || defaultMealStatus)
        : localMealStatus;

    const serviceStatus: TodayServiceStatus = serviceStatusMap
        ? (serviceStatusMap.get(guest.id) || defaultServiceStatus)
        : localServiceStatus;

    const actionStatus: TodayGuestActions = actionStatusMap
        ? (actionStatusMap.get(guest.id) || defaultActionStatus)
        : localActionStatus;

    const todayMeal = mealStatus.mealRecord || (mealStatus.hasMeal ? { id: `meal-${guest.id}`, guestId: guest.id, count: mealStatus.mealCount, date: '' } as any : undefined);
    const baseMealCount = mealStatus.mealCount;
    const extraMealsCount = mealStatus.extraMealCount;
    const totalMeals = mealStatus.totalMeals;
    const hasReachedMealLimit = mealStatus.hasReachedMealLimit;
    const hasReachedExtraMealLimit = mealStatus.hasReachedExtraMealLimit;

    const todayShower = serviceStatus.hasShower;
    const todayLaundry = serviceStatus.hasLaundry;
    const todayBicycle = serviceStatus.hasBicycle;
    const todayHaircut = serviceStatus.hasHaircut;
    const todayHoliday = serviceStatus.hasHoliday;

    const hasHaircutForSelectedDate = useMemo(() => {
        if (haircutDate === today) return todayHaircut;
        return (haircutRecords || []).some(
            (r) =>
                r.guestId === guest.id &&
                isHaircutActiveStatus(r.status) &&
                (r.serviceDate || r.dateKey || pacificDateStringFrom(r.date)) === haircutDate
        );
    }, [haircutRecords, guest.id, haircutDate, today, todayHaircut]);

    const mealAction = actionStatus.mealActionId ? { id: actionStatus.mealActionId } : undefined;
    const extraMealAction = actionStatus.extraMealActionId ? { id: actionStatus.extraMealActionId } : undefined;
    const showerAction = actionStatus.showerActionId ? { id: actionStatus.showerActionId } : undefined;
    const laundryAction = actionStatus.laundryActionId ? { id: actionStatus.laundryActionId } : undefined;
    const bicycleAction = actionStatus.bicycleActionId ? { id: actionStatus.bicycleActionId } : undefined;
    const haircutAction = actionStatus.haircutActionId ? { id: actionStatus.haircutActionId } : undefined;
    const holidayAction = actionStatus.holidayActionId ? { id: actionStatus.holidayActionId } : undefined;

    const hasServiceToday = !!todayMeal || todayShower || todayLaundry || todayBicycle;
    const hasAnyActivityToday = hasServiceToday || todayHaircut || todayHoliday;
    const banDetails = useMemo(() => getGuestBanDetails(guest), [guest]);
    const isBanned = banDetails.isBanned;
    const isBannedFromAllServices = banDetails.isAllProgramsBanned;

    const isBannedFromMeals = banDetails.programs.find(p => p.key === 'meals')?.isBanned ?? false;
    const isBannedFromShower = banDetails.programs.find(p => p.key === 'shower')?.isBanned ?? false;
    const isBannedFromLaundry = banDetails.programs.find(p => p.key === 'laundry')?.isBanned ?? false;
    const isBannedFromBicycle = banDetails.programs.find(p => p.key === 'bicycle')?.isBanned ?? false;
    const isShelterGuest = Boolean((guest as any).shelterGuest || (guest as any).shelter_guest);

    const lastVisitDateStr = useMemo(() => {
        const precomputedDate = lastVisitDateMap?.get(guest.id);
        if (precomputedDate) return precomputedDate;

        const dateOf = (record: any): string =>
            record?.serviceDate || record?.dateKey || (record?.date ? pacificDateStringFrom(record.date) : '');
        const allRecords = [
            ...mealRecords.filter(record => record.guestId === guest.id),
            ...extraMealRecords.filter(record => record.guestId === guest.id),
            ...showerRecords.filter(record => record.guestId === guest.id),
            ...laundryRecords.filter(record => record.guestId === guest.id),
            ...bicycleRecords.filter(record => record.guestId === guest.id),
            ...haircutRecords.filter(record => record.guestId === guest.id),
            ...holidayRecords.filter(record => record.guestId === guest.id),
        ];

        return allRecords.reduce((latest, record) => {
            const date = dateOf(record);
            return date > latest ? date : latest;
        }, '') || null;
    }, [
        lastVisitDateMap,
        guest.id,
        mealRecords,
        extraMealRecords,
        showerRecords,
        laundryRecords,
        bicycleRecords,
        haircutRecords,
        holidayRecords,
    ]);

    const lastVisitLabel = useMemo(() => {
        if (!lastVisitDateStr) return null;

        const date = new Date(`${lastVisitDateStr}T12:00:00`);
        const todayDate = new Date(`${today}T12:00:00`);
        const diffDays = Math.round((todayDate.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

        if (diffDays === 0) return 'today';
        if (diffDays === 1) return 'yesterday';
        if (diffDays < 7) return `${diffDays}d ago`;
        return date.toLocaleDateString();
    }, [lastVisitDateStr, today]);

    const handleMealAdd = async (e: React.MouseEvent, count: number) => {
        e.stopPropagation();
        if (todayMeal || isPending || isBannedFromMeals) return;

        setIsPending(true);
        try {
            const record = await addMealRecord(guest.id, count);
            if (record.queued) return;
            addAction('MEAL_ADDED', { recordId: record.id, guestId: guest.id, count });
            toast.success(`${count} meal${count > 1 ? 's' : ''} logged for ${guest.preferredName || guest.firstName}`);
            triggerSuccessPulse('meal');
        } catch (error: any) {
            toast.error(error.message || 'Failed to log meals');
        } finally {
            setIsPending(false);
        }
    };

    const handleQuickShower = async (e?: React.MouseEvent | React.KeyboardEvent) => {
        e?.stopPropagation();
        if (todayShower || isPending || isBannedFromShower || isShelterGuest) return;

        if (nextAvailableShowerSlot && addShowerRecord) {
            setIsPending(true);
            try {
                const record = await addShowerRecord(guest.id, nextAvailableShowerSlot.slotTime);
                if (record && record.id) {
                    addAction('SHOWER_BOOKED', { recordId: record.id, guestId: guest.id });
                    toast.success(`Shower booked for ${nextAvailableShowerSlot.label}`);
                    triggerSuccessPulse('shower');
                }
            } catch (error: any) {
                toast.error(error.message || 'Failed to book shower');
            } finally {
                setIsPending(false);
            }
        } else if (addShowerWaitlist) {
            setIsPending(true);
            try {
                const record = await addShowerWaitlist(guest.id);
                if (record && record.id) {
                    addAction('SHOWER_BOOKED', { recordId: record.id, guestId: guest.id });
                    toast.success(`Added ${displayName} to shower waitlist`);
                    triggerSuccessPulse('shower');
                }
            } catch (error: any) {
                toast.error(error.message || 'Failed to join waitlist');
            } finally {
                setIsPending(false);
            }
        } else {
            setShowerPickerGuest(guest);
        }
    };

    const handleQuickLaundry = async (e?: React.MouseEvent | React.KeyboardEvent) => {
        e?.stopPropagation();
        if (todayLaundry || isPending || isBannedFromLaundry || isShelterGuest) return;

        if (nextAvailableLaundrySlot && addLaundryRecord) {
            setIsPending(true);
            try {
                const record = await addLaundryRecord(guest.id, 'onsite', nextAvailableLaundrySlot.slotLabel, '');
                if (record && record.id) {
                    addAction('LAUNDRY_BOOKED', { recordId: record.id, guestId: guest.id });
                    toast.success(`On-site laundry booked for ${nextAvailableLaundrySlot.label}`);
                    triggerSuccessPulse('laundry');
                }
            } catch (error: any) {
                toast.error(error.message || 'Failed to book laundry');
            } finally {
                setIsPending(false);
            }
        } else {
            setLaundryPickerGuest(guest);
        }
    };

    const handleCheckInAll = async (e: React.MouseEvent, count: number = 1) => {
        e.stopPropagation();
        if (isPending || (todayMeal && totalLinkedCount > 0 && linkedServedCount >= totalLinkedCount) || (!todayMeal && isBannedFromMeals)) return;

        setIsPending(true);
        try {
            let primarySuccess = false;
            if (!todayMeal) {
                const primaryRecord = await addMealRecord(guest.id, count);
                if (primaryRecord?.id && !primaryRecord.queued) {
                    addAction('MEAL_ADDED', { recordId: primaryRecord.id, guestId: guest.id, count });
                    primarySuccess = true;
                }
            }

            let linkedList = useGuestsStore.getState().getLinkedGuests(guest.id);
            if (linkedList.length === 0 && guestContext?.linkedGuests && guestContext.linkedGuests.length > 0) {
                linkedList = guestContext.linkedGuests as unknown as typeof linkedList;
            }
            if (linkedList.length === 0 && totalLinkedCount > 0 && loadGuestContext) {
                await loadGuestContext();
                linkedList = useGuestsStore.getState().getLinkedGuests(guest.id);
                if (linkedList.length === 0 && guestContext?.linkedGuests) {
                    linkedList = guestContext.linkedGuests as unknown as typeof linkedList;
                }
            }

            let proxySuccessCount = 0;
            for (const proxy of linkedList) {
                if (!servedLinkedIds.has(proxy.id)) {
                    try {
                        const proxyRecord = await addMealRecord(proxy.id, count, guest.id);
                        if (proxyRecord?.id && !proxyRecord.queued) {
                            addAction('MEAL_ADDED', { recordId: proxyRecord.id, guestId: proxy.id, count, pickerId: guest.id });
                            proxySuccessCount++;
                        }
                    } catch {
                        toast.error(`Could not record meals for ${getGuestDisplayName(proxy)}. Please try this guest individually.`);
                    }
                }
            }

            if (primarySuccess && proxySuccessCount > 0) {
                toast.success(`Checked in ${displayName} + ${proxySuccessCount} linked buddy${proxySuccessCount > 1 ? 'ies' : ''} (${count} meal${count > 1 ? 's' : ''} each)`);
            } else if (proxySuccessCount > 0) {
                toast.success(`Checked in ${proxySuccessCount} linked buddy${proxySuccessCount > 1 ? 'ies' : ''} (${count} meal${count > 1 ? 's' : ''} each)`);
            } else if (primarySuccess) {
                toast.success(`${count} meal${count > 1 ? 's' : ''} logged for ${displayName}`);
            }
            if (primarySuccess || proxySuccessCount > 0) triggerSuccessPulse('meal');
        } catch (error: any) {
            toast.error(error.message || 'Failed to check in');
        } finally {
            setIsPending(false);
        }
    };

    const handleExtraMealAdd = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isPending || isBannedFromMeals || hasReachedMealLimit || hasReachedExtraMealLimit) return;

        const confirmed = window.confirm(
            `Add an extra meal for ${guest.preferredName || guest.firstName}?\n\nThis is in addition to the ${baseMealCount} meal${baseMealCount !== 1 ? 's' : ''} already logged.`
        );
        if (!confirmed) return;

        setIsPending(true);
        try {
            const record = await addExtraMealRecord(guest.id, 1);
            if (record?.id && !record.queued) {
                addAction('EXTRA_MEALS_ADDED', { recordId: record.id, guestId: guest.id });
                toast.success(`Extra meal logged for ${guest.preferredName || guest.firstName}`);
                triggerSuccessPulse('meal');
            }
        } catch (error: any) {
            toast.error(error.message || 'Failed to log extra meal');
        } finally {
            setIsPending(false);
        }
    };

    const handleUndo = async (e: React.MouseEvent | undefined, actionId: string, label: string) => {
        if (e) e.stopPropagation();
        if (isPending) return;

        if (typeof window !== 'undefined' && window.navigator && window.navigator.vibrate) {
            window.navigator.vibrate(50);
        }

        setIsPending(true);
        try {
            const success = await undoAction(actionId);
            if (success) {
                toast.success(`${label} undone`);
            } else {
                toast.error(`Failed to undo ${label.toLowerCase()}`);
            }
        } catch {
            toast.error('Something went wrong');
        } finally {
            setIsPending(false);
        }
    };

    const toggleExpand = (e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (compact) return;
        const next = !isExpanded;
        setIsExpanded(next);
        if (next) void loadGuestContext?.();
        onExpandedChange?.(guest.id, next);
        if (onSelect) onSelect();
    };

    const expandAndScrollToWarnings = useCallback(() => {
        if (compact) return;
        if (!isExpanded) {
            setIsExpanded(true);
            void loadGuestContext?.();
            onExpandedChange?.(guest.id, true);
            if (onSelect) onSelect();
        }
        requestAnimationFrame(() => {
            setTimeout(() => {
                const el = document.getElementById(`warnings-${guest.id}`);
                if (el && typeof el.scrollIntoView === 'function') {
                    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }, 60);
        });
    }, [compact, isExpanded, loadGuestContext, onExpandedChange, onSelect, guest.id]);

    const handleHaircutAdd = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isPending || isBannedFromAllServices) return;

        const targetHaircutDate = haircutDate || today;

        setIsPending(true);
        try {
            const record = await addHaircutRecord(guest.id, { serviceDate: targetHaircutDate });
            if (record && record.id) {
                if (targetHaircutDate === today) {
                    addAction('HAIRCUT_LOGGED', { recordId: record.id, guestId: guest.id });
                }

                const displayDate = new Date(`${targetHaircutDate}T12:00:00`).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                });

                triggerSuccessPulse('haircut');
                toast.success(
                    targetHaircutDate === today
                        ? `Haircut logged for ${guest.preferredName || guest.firstName}`
                        : `Haircut logged for ${guest.preferredName || guest.firstName} on ${displayDate}`
                );
            }
        } catch (error: any) {
            toast.error(error.message || 'Failed to log haircut');
        } finally {
            setIsPending(false);
        }
    };

    const handleHolidayAdd = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isPending || isBannedFromAllServices) return;

        setIsPending(true);
        try {
            const record = await addHolidayRecord(guest.id);
            if (record && record.id) {
                addAction('HOLIDAY_LOGGED', { recordId: record.id, guestId: guest.id });
                triggerSuccessPulse('holiday');
                toast.success(`Holiday visit logged for ${guest.preferredName || guest.firstName}`);
            }
        } catch (error: any) {
            toast.error(error.message || 'Failed to log holiday visit');
        } finally {
            setIsPending(false);
        }
    };

    const handleCompleteCheckIn = (e: React.MouseEvent) => {
        e.stopPropagation();
        const servicesParts = [];
        if (totalMeals > 0) servicesParts.push(`${totalMeals} meal${totalMeals > 1 ? 's' : ''}`);
        if (todayShower) servicesParts.push('shower');
        if (todayLaundry) servicesParts.push('laundry');
        if (todayBicycle) servicesParts.push('bicycle');
        if (todayHaircut) servicesParts.push('haircut');
        if (todayHoliday) servicesParts.push('holiday');
        const servicesSummary = servicesParts.join(' + ');

        toast.success(`${servicesSummary} completed`);
        if (onClearSearch) {
            onClearSearch();
        }
    };

    const headerAction = !compact ? (
        pendingSync ? (
            <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-900">Pending sync</span>
        ) : hasAnyActivityToday ? (
            <button
                key="complete-checkin"
                type="button"
                disabled={isPending}
                onClick={handleCompleteCheckIn}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-transform hover:bg-emerald-800 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                title="Complete check-in and clear selection"
            >
                <UserCheck size={15} aria-hidden="true" />
                <span>Complete check-in</span>
            </button>
        ) : onClearSearch && searchQuery === undefined ? (
            <button
                key="clear-selection"
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onClearSearch();
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 shadow-xs transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-200"
                title="Clear selection and return to search"
                aria-label="Clear selection"
            >
                <X size={15} aria-hidden="true" />
                <span>Clear selection</span>
            </button>
        ) : null
    ) : null;

    return (
        <div
            className={cn(
                'group relative transition-[border-color,box-shadow,background-color] duration-200 border',
                compact ? 'rounded-lg' : 'rounded-2xl',
                isBanned
                    ? 'border-red-200 bg-red-50/40 dark:border-red-800 dark:bg-red-950/30'
                    : pendingSync ? 'border-amber-300 bg-amber-50/40'
                    : hasAnyActivityToday
                        ? 'border-emerald-200 bg-emerald-50/30 dark:border-emerald-700 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900',
                isSelected ? 'ring-2 ring-emerald-500/60 border-emerald-400 shadow-lg dark:border-emerald-500' : 'shadow-sm hover:border-emerald-200 hover:shadow-md dark:hover:border-emerald-700'
            )}
        >
            <span
                data-testid="service-rail"
                aria-hidden="true"
                className={cn(
                    'pointer-events-none absolute inset-y-0 left-0 w-1.5',
                    compact ? 'rounded-l-lg' : 'rounded-l-2xl',
                    isBanned ? 'bg-red-500' : pendingSync ? 'bg-amber-500' : hasAnyActivityToday ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                )}
            />
            <div
                className={cn(
                    'cursor-pointer',
                    compact && 'flex items-center justify-between gap-3 p-3'
                )}
                onClick={toggleExpand}
            >
                <GuestIdentity
                    guest={guest}
                    displayName={displayName}
                    fullName={fullName}
                    searchQuery={searchQuery}
                    showFullName={showFullName}
                    ageRange={ageRange}
                    genderPresentation={genderPresentation}
                    compact={compact}
                    isBanned={isBanned}
                    banDetails={banDetails}
                    isShelterGuest={isShelterGuest}
                    today={today}
                    warningBadgeCount={warningBadgeCount}
                    reminderBadgeCount={reminderBadgeCount}
                    totalLinkedCount={totalLinkedCount}
                    linkedServedCount={linkedServedCount}
                    totalMeals={pendingSync ? 0 : totalMeals}
                    todayShower={todayShower}
                    todayLaundry={todayLaundry}
                    todayBicycle={todayBicycle}
                    todayHaircut={todayHaircut}
                    todayHoliday={todayHoliday}
                    serviceStatus={serviceStatus}
                    mealStatus={mealStatus}
                    recentGuestsMap={recentGuestsMap}
                    pulses={pulses}
                    lastVisitLabel={lastVisitLabel}
                    lastVisitDateStr={lastVisitDateStr}
                    onExpandWarnings={expandAndScrollToWarnings}
                    onOpenReminders={() => setShowReminderModal(true)}
                    headerAction={headerAction}
                />

                {compact && (
                    <div className="flex h-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {isExpanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                    </div>
                )}
            </div>

            {!compact && (
                <div
                    role="group"
                    aria-label={`Quick check-in actions for ${displayName}`}
                    className="flex flex-wrap items-center gap-2 max-sm:[&>button]:flex-1 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                    <GuestMealActions
                        guest={guest}
                        pendingSync={pendingSync}
                        todayMeal={!!todayMeal}
                        baseMealCount={baseMealCount}
                        extraMealsCount={extraMealsCount}
                        totalMeals={totalMeals}
                        hasReachedMealLimit={hasReachedMealLimit}
                        hasReachedExtraMealLimit={hasReachedExtraMealLimit}
                        isBannedFromMeals={isBannedFromMeals}
                        isPending={isPending}
                        mealAction={mealAction}
                        extraMealAction={extraMealAction}
                        onMealAdd={handleMealAdd}
                        onExtraMealAdd={handleExtraMealAdd}
                        onUndo={handleUndo}
                    />

                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setShowMobileSheet(true);
                        }}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation md:hidden dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200"
                        title="Quick Add Services"
                        aria-label="Quick add services"
                    >
                        <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                        <span>Services</span>
                    </button>

                    <GuestQuickServiceSlots
                        guest={guest}
                        isPending={isPending}
                        todayShower={todayShower}
                        todayLaundry={todayLaundry}
                        todayHaircut={todayHaircut}
                        isBannedFromShower={isBannedFromShower}
                        isBannedFromLaundry={isBannedFromLaundry}
                        isBannedFromAllServices={isBannedFromAllServices}
                        isShelterGuest={isShelterGuest}
                        serviceStatus={serviceStatus}
                        showerAction={showerAction}
                        laundryAction={laundryAction}
                        haircutAction={haircutAction}
                        nextAvailableShowerSlot={nextAvailableShowerSlot}
                        nextAvailableLaundrySlot={nextAvailableLaundrySlot}
                        nextAvailableHaircutSlot={nextAvailableHaircutSlot}
                        laundryLimitReached={laundryLimitReached}
                        onQuickShower={handleQuickShower}
                        onQuickLaundry={handleQuickLaundry}
                        onOpenHaircutPicker={setHaircutPickerGuest ? () => setHaircutPickerGuest(guest, today) : undefined}
                        onUndo={handleUndo}
                    />

                    <button
                        type="button"
                        onClick={toggleExpand}
                        aria-expanded={isExpanded}
                        aria-controls={`guest-details-${guest.id}`}
                        className="ml-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-200"
                    >
                        <span>Details</span>
                        {isExpanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                    </button>
                </div>
            )}

            {isBanned && !isExpanded && !compact && (guest.banReason || guest.bannedUntil) && (
                <div
                    role="note"
                    className="border-t border-red-200 bg-red-50/80 px-4 py-2 text-xs font-medium text-red-900 sm:px-5 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                >
                    {guest.bannedUntil && (
                        <span className="font-bold">
                            Banned until {new Date(guest.bannedUntil).toLocaleDateString()}
                            {guest.banReason ? ' · ' : ''}
                        </span>
                    )}
                    {guest.banReason && <span>Reason: {guest.banReason}</span>}
                </div>
            )}

            {!compact && (
                <GuestLinkedSection
                    guestId={guest.id}
                    displayName={displayName}
                    totalLinkedCount={totalLinkedCount}
                    linkedServedCount={linkedServedCount}
                    linkedNames={linkedNames}
                    todayMeal={!!todayMeal}
                    isPending={isPending || pendingSync}
                    isBannedFromMeals={isBannedFromMeals}
                    mealStatusMap={mealStatusMap}
                    addMealRecord={addMealRecord}
                    loadGuestContext={loadGuestContext}
                    onCheckInAll={handleCheckInAll}
                    onHeightChange={() => onExpandedChange?.(guest.id, isExpanded)}
                />
            )}

            <GuestWarningsPanel guestId={guest.id} onManage={() => setShowWarningModal(true)} />

            {isExpanded && !compact && (
                <div
                    id={`guest-details-${guest.id}`}
                    className="border-t border-slate-200 bg-slate-50/50 motion-safe:animate-[fadeIn_160ms_ease-out] dark:border-slate-800 dark:bg-slate-900/60"
                >
                    <div className="p-4 sm:px-5 space-y-4">
                        {isBanned && (
                            <GuestBanNotice guest={guest} />
                        )}

                        {todayMeal && (
                            <GuestExtraMealSection
                                todayMeal={!!todayMeal}
                                extraMealAction={extraMealAction}
                                hasReachedMealLimit={hasReachedMealLimit}
                                hasReachedExtraMealLimit={hasReachedExtraMealLimit}
                                totalMeals={totalMeals}
                                extraMealsCount={extraMealsCount}
                                isPending={isPending || pendingSync}
                                isBannedFromMeals={isBannedFromMeals}
                                onExtraMealAdd={handleExtraMealAdd}
                                onUndo={handleUndo}
                            />
                        )}

                        <div className="space-y-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                More Services
                            </h4>
                            <div className="flex flex-wrap items-center gap-2">
                                <GuestServiceSlots
                                    guest={guest}
                                    todayShower={todayShower}
                                    todayLaundry={todayLaundry}
                                    todayBicycle={todayBicycle}
                                    isBannedFromShower={isBannedFromShower}
                                    isBannedFromLaundry={isBannedFromLaundry}
                                    isBannedFromBicycle={isBannedFromBicycle}
                                    isShelterGuest={isShelterGuest}
                                    serviceStatus={serviceStatus}
                                    showerAction={showerAction}
                                    laundryAction={laundryAction}
                                    bicycleAction={bicycleAction}
                                    nextAvailableShowerSlot={nextAvailableShowerSlot}
                                    nextAvailableLaundrySlot={nextAvailableLaundrySlot}
                                    onQuickShower={handleQuickShower}
                                    onQuickLaundry={handleQuickLaundry}
                                    onOpenShowerPicker={() => setShowerPickerGuest(guest)}
                                    onOpenLaundryPicker={() => setLaundryPickerGuest(guest)}
                                    onOpenBicyclePicker={() => setBicyclePickerGuest(guest)}
                                    onUndo={handleUndo}
                                />
                                <GuestAdditionalServices
                                    guestId={guest.id}
                                    todayHaircut={todayHaircut}
                                    todayHoliday={todayHoliday}
                                    isPending={isPending}
                                    isBannedFromAllServices={isBannedFromAllServices}
                                    hasHaircutForSelectedDate={hasHaircutForSelectedDate}
                                    haircutDate={haircutDate}
                                    today={today}
                                    serviceStatus={serviceStatus}
                                    haircutAction={haircutAction}
                                    holidayAction={holidayAction}
                                    onHaircutDateChange={setHaircutDate}
                                    onHaircutAdd={handleHaircutAdd}
                                    onOpenHaircutPicker={setHaircutPickerGuest ? () => setHaircutPickerGuest(guest, haircutDate) : undefined}
                                    onHolidayAdd={handleHolidayAdd}
                                    onUndo={handleUndo}
                                />
                            </div>
                        </div>

                        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                Guest Information
                            </h4>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setShowHistoryModal(true); }}
                                    title="View guest history"
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition-all hover:bg-slate-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                                >
                                    <History size={15} className="text-slate-600 dark:text-slate-300" aria-hidden="true" />
                                    <span>History</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setShowReminderModal(true); }}
                                    className={cn(
                                        'inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-xs transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation',
                                        reminderBadgeCount > 0
                                            ? 'border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60'
                                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                                    )}
                                >
                                    {reminderBadgeCount > 0 ? (
                                        <VibratingBellIcon size={18} />
                                    ) : (
                                        <Bell size={15} className="text-slate-600 dark:text-slate-300" aria-hidden="true" />
                                    )}
                                    <span>Reminders</span>
                                    {reminderBadgeCount > 0 && (
                                        <span className="px-1.5 py-0.5 bg-blue-200 text-blue-900 rounded-full text-[11px] font-extrabold dark:bg-blue-900 dark:text-blue-100">
                                            {reminderBadgeCount}
                                        </span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setShowWarningModal(true); }}
                                    className={cn(
                                        'inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-xs transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation',
                                        warningBadgeCount > 0
                                            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60'
                                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                                    )}
                                >
                                    <AlertTriangle size={15} className={warningBadgeCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'} aria-hidden="true" />
                                    <span>Warnings</span>
                                    {warningBadgeCount > 0 && (
                                        <span className="px-1.5 py-0.5 bg-amber-200 text-amber-900 rounded-full text-[11px] font-extrabold dark:bg-amber-900 dark:text-amber-100">
                                            {warningBadgeCount}
                                        </span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowLinkGuestPanel((prev) => !prev);
                                        onExpandedChange?.(guest.id, true);
                                    }}
                                    aria-expanded={showLinkGuestPanel}
                                    aria-controls={`guest-link-panel-${guest.id}`}
                                    className={cn(
                                        'inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-xs transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 touch-manipulation',
                                        showLinkGuestPanel
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                                    )}
                                >
                                    <Link2 size={15} className="text-slate-600 dark:text-slate-300" aria-hidden="true" />
                                    <span>Link Guest</span>
                                </button>

                                <GuestMoreMenu
                                    displayName={displayName}
                                    isBanned={isBanned}
                                    onEdit={() => setShowEditModal(true)}
                                    onBan={() => setShowBanModal(true)}
                                />
                            </div>

                            {showLinkGuestPanel && (
                                <div id={`guest-link-panel-${guest.id}`} className="pt-2">
                                    <LinkedGuestsList
                                        guestId={guest.id}
                                        mealStatusMap={mealStatusMap}
                                        addMealRecord={addMealRecord}
                                        initialLinking={true}
                                        onCancelLinking={() => {
                                            setShowLinkGuestPanel(false);
                                            onExpandedChange?.(guest.id, true);
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {showEditModal && <GuestEditModal guest={guest} onClose={() => setShowEditModal(false)} />}
            {showBanModal && <BanManagementModal guest={guest} onClose={() => setShowBanModal(false)} />}
            {showWarningModal && <WarningManagementModal guest={guest} onClose={() => setShowWarningModal(false)} />}
            {showReminderModal && <ReminderManagementModal guest={guest} onClose={() => setShowReminderModal(false)} />}
            {showHistoryModal && <GuestHistoryModal guest={guest} onClose={() => setShowHistoryModal(false)} />}

            <MobileServiceSheet
                isOpen={showMobileSheet}
                onClose={() => setShowMobileSheet(false)}
                guest={guest}
                onMealSelect={async (guestId, count) => {
                    if (isPending) return;
                    setIsPending(true);
                    try {
                        const record = await addMealRecord(guestId, count);
                        if (record.queued) return;
                        addAction('MEAL_ADDED', { recordId: record.id, guestId, count });
                        toast.success(`${count} meal${count > 1 ? 's' : ''} logged for ${guest.preferredName || guest.firstName}`);
                        triggerSuccessPulse('meal');
                    } catch (error: any) {
                        toast.error(error.message || 'Failed to log meals');
                    } finally {
                        setIsPending(false);
                    }
                }}
                hasMealToday={!!todayMeal}
                mealCount={totalMeals}
                isPendingMeal={isPending || pendingSync}
                isBannedFromMeals={isBannedFromMeals}
                onMealUndo={mealAction ? () => handleUndo(undefined, mealAction.id, 'Check-in') : undefined}
                onShowerSelect={(g) => setShowerPickerGuest(g)}
                onQuickShowerSelect={() => { void handleQuickShower(); }}
                hasShowerToday={!!todayShower}
                isBannedFromShower={isBannedFromShower}
                onShowerUndo={showerAction ? () => handleUndo(undefined, showerAction.id, 'Shower booking') : undefined}
                nextAvailableShowerSlot={nextAvailableShowerSlot}
                bookedShowerTime={serviceStatus.showerRecord?.time}
                bookedShowerStatus={serviceStatus.showerRecord?.status}
                isPendingShower={isPending}
                onLaundrySelect={(g) => setLaundryPickerGuest(g)}
                onQuickLaundrySelect={() => { void handleQuickLaundry(); }}
                hasLaundryToday={!!todayLaundry}
                isBannedFromLaundry={isBannedFromLaundry}
                onLaundryUndo={laundryAction ? () => handleUndo(undefined, laundryAction.id, 'Laundry booking') : undefined}
                nextAvailableLaundrySlot={nextAvailableLaundrySlot}
                laundryLimitReached={laundryLimitReached}
                bookedLaundryTime={serviceStatus.laundryRecord?.time}
                bookedLaundryStatus={serviceStatus.laundryRecord?.status}
                isPendingLaundry={isPending}
                onHaircutSelect={setHaircutPickerGuest ? (g) => setHaircutPickerGuest(g, today) : undefined}
                hasHaircutToday={todayHaircut}
                isBannedFromAllServices={isBannedFromAllServices}
                onHaircutUndo={haircutAction ? () => handleUndo(undefined, haircutAction.id, 'Haircut') : undefined}
                nextAvailableHaircutSlot={nextAvailableHaircutSlot}
                bookedHaircutTime={serviceStatus.haircutRecord?.time}
                bookedHaircutStatus={serviceStatus.haircutRecord?.status}
                bookedHaircutStylist={serviceStatus.haircutRecord?.stylistName}
                isPendingHaircut={isPending}
            />
        </div>
    );
}

function GuestCardImpl(props: GuestCardProps) {
    const {
        mealStatusMap,
        serviceStatusMap,
        actionStatusMap,
        recentGuestsMap,
        lastVisitDateMap,
        nextAvailableShowerSlot,
        nextAvailableLaundrySlot,
        nextAvailableHaircutSlot,
        guest
    } = props;

    const needsLastVisitRecords = !lastVisitDateMap;

    const needsMealRecords = !mealStatusMap || !recentGuestsMap;
    const mealRecords = useMealsStore((s) => (needsMealRecords || needsLastVisitRecords ? s.mealRecords : EMPTY_ARRAY));
    const extraMealRecords = useMealsStore((s) => (!mealStatusMap || needsLastVisitRecords ? s.extraMealRecords : EMPTY_ARRAY));

    const needsShowerRecords = !serviceStatusMap || needsLastVisitRecords || nextAvailableShowerSlot === undefined;
    const needsLaundryRecords = !serviceStatusMap || needsLastVisitRecords || nextAvailableLaundrySlot === undefined;
    const needsHaircutRecords = !serviceStatusMap || needsLastVisitRecords || nextAvailableHaircutSlot === undefined;
    const needsOtherServiceRecords = !serviceStatusMap || needsLastVisitRecords;

    const showerRecords = useServicesStore((s) => (needsShowerRecords ? s.showerRecords : EMPTY_ARRAY));
    const laundryRecords = useServicesStore((s) => (needsLaundryRecords ? s.laundryRecords : EMPTY_ARRAY));
    const bicycleRecords = useServicesStore((s) => (needsOtherServiceRecords ? (s.bicycleRecords || EMPTY_ARRAY) : EMPTY_ARRAY));
    const haircutRecords = useServicesStore((s) => (needsHaircutRecords ? (s.haircutRecords || EMPTY_ARRAY) : EMPTY_ARRAY));
    const holidayRecords = useServicesStore((s) => (needsOtherServiceRecords ? (s.holidayRecords || EMPTY_ARRAY) : EMPTY_ARRAY));

    const { addMealRecord, addExtraMealRecord } = useMealsStore(
        useShallow((s) => ({ addMealRecord: s.addMealRecord, addExtraMealRecord: s.addExtraMealRecord }))
    );
    const snapshotReady = useCheckInStore((s) => s.isReady);
    const optimisticMeal = useCheckInStore((s) => s.optimisticMeal);
    const replaceMealCounts = useCheckInStore((s) => s.replaceMealCounts);
    const acknowledgeMealRecord = useCheckInStore((s) => s.acknowledgeMealRecord);
    const applySnapshotUndo = useCheckInStore((s) => s.applyUndo);
    const executeSnapshotMeal = useCallback((guestId: string, count = 1, extra = false, pickedUpByGuestId?: string | null) => {
        const idempotencyKey = globalThis.crypto?.randomUUID?.() ?? `${guestId}-${Date.now()}-${Math.random()}`;
        return executeOptimisticMeal({
            guestId,
            quantity: count,
            extra,
            pickedUpByGuestId: pickedUpByGuestId ?? undefined,
            optimisticMeal,
            replaceMealCounts,
            acknowledgeMealRecord,
            request: fetch,
            idempotencyKey,
        });
    }, [optimisticMeal, replaceMealCounts, acknowledgeMealRecord]);
    const effectiveAddMealRecord = useCallback((guestId: string, count = 1, pickedUpByGuestId?: string | null, serviceDate?: string) => (
        snapshotReady
            ? executeSnapshotMeal(guestId, count, false, pickedUpByGuestId)
            : pickedUpByGuestId !== undefined
                ? addMealRecord(guestId, count, pickedUpByGuestId, serviceDate)
                : addMealRecord(guestId, count)
    ), [snapshotReady, executeSnapshotMeal, addMealRecord]);
    const effectiveAddExtraMealRecord = useCallback((guestId: string, count = 1) => (
        snapshotReady ? executeSnapshotMeal(guestId, count, true) : addExtraMealRecord(guestId, count)
    ), [snapshotReady, executeSnapshotMeal, addExtraMealRecord]);
    const [guestContext, setGuestContext] = useState<CheckInGuestContext | null>(null);
    const [contextPromise, setContextPromise] = useState<Promise<void> | null>(null);
    const loadGuestContext = useCallback(() => {
        if (!snapshotReady || guestContext) return Promise.resolve();
        if (contextPromise) return contextPromise;
        const pending = fetch(`/api/check-in/guests/${guest.id}/context`)
            .then(async (response) => {
                const body = await response.json() as CheckInGuestContext & { error?: string };
                if (!response.ok) throw new Error(body.error || 'Unable to load guest details');
                setGuestContext(body);
                const guestState = useGuestsStore.getState();
                const otherGuests = guestState.guests.filter((item) => item.id !== guest.id && !body.linkedGuests.some((linked) => linked.id === item.id));
                const linkedGuests = body.linkedGuests.map((linked) => ({
                    ...linked,
                    notes: '',
                    bicycleDescription: '',
                    docId: linked.id,
                }));
                useGuestsStore.setState({
                    guests: [...otherGuests, body.guest, ...linkedGuests],
                    warnings: [
                        ...guestState.warnings.filter((warning) => warning.guestId !== guest.id),
                        ...(body.warnings as typeof guestState.warnings),
                    ],
                    guestProxies: [
                        ...guestState.guestProxies.filter((proxy) => proxy.guestId !== guest.id && proxy.proxyId !== guest.id),
                        ...body.linkedGuests.map((linked) => ({
                            id: `context-${guest.id}-${linked.id}`,
                            guestId: guest.id,
                            proxyId: linked.id,
                            createdAt: new Date().toISOString(),
                        })),
                    ],
                });
                const reminderState = useRemindersStore.getState();
                useRemindersStore.setState({
                    reminders: [
                        ...reminderState.reminders.filter((reminder) => reminder.guestId !== guest.id),
                        ...(body.reminders as typeof reminderState.reminders),
                    ],
                });
            })
            .catch((error) => {
                toast.error(error instanceof Error ? error.message : 'Unable to load guest details');
            })
            .finally(() => setContextPromise(null));
        setContextPromise(pending);
        return pending;
    }, [snapshotReady, guestContext, contextPromise, guest.id]);
    const { addShowerRecord, addShowerWaitlist, addLaundryRecord, addHaircutRecord, addHolidayRecord } = useServicesStore(
        useShallow((s) => ({
            addShowerRecord: s.addShowerRecord,
            addShowerWaitlist: s.addShowerWaitlist,
            addLaundryRecord: s.addLaundryRecord,
            addHaircutRecord: s.addHaircutRecord,
            addHolidayRecord: s.addHolidayRecord,
        }))
    );
    const needsBlockedSlots = nextAvailableShowerSlot === undefined || nextAvailableLaundrySlot === undefined;
    const isSlotBlocked = useBlockedSlotsStore((s) => s.isSlotBlocked);
    const blockedSlots = useBlockedSlotsStore((s) => (needsBlockedSlots ? s.blockedSlots : EMPTY_ARRAY));
    const effectiveIsSlotBlocked = useCallback(
        (serviceType: 'shower' | 'laundry', slot: string, date: string) => {
            void blockedSlots;
            return typeof isSlotBlocked === 'function' ? isSlotBlocked(serviceType, slot, date) : false;
        },
        [isSlotBlocked, blockedSlots]
    );
    const effectiveGetEffectiveCapacity = useCallback(
        (serviceType: 'shower' | 'laundry', slot: string, date: string) => {
            if (Array.isArray(blockedSlots)) {
                return effectiveCapacityFor(blockedSlots as any, serviceType, slot, date);
            }
            const full = serviceType === 'shower' ? 2 : 1;
            return typeof isSlotBlocked === 'function' && isSlotBlocked(serviceType, slot, date) ? 0 : full;
        },
        [isSlotBlocked, blockedSlots]
    );
    const { setShowerPickerGuest, setLaundryPickerGuest, setBicyclePickerGuest, setHaircutPickerGuest } = useModalStore(
        useShallow((s) => ({
            setShowerPickerGuest: s.setShowerPickerGuest,
            setLaundryPickerGuest: s.setLaundryPickerGuest,
            setBicyclePickerGuest: s.setBicyclePickerGuest,
            setHaircutPickerGuest: s.setHaircutPickerGuest,
        }))
    );
    const actionHistory = useActionHistoryStore((s) => (!props.actionStatusMap ? s.actionHistory : EMPTY_ARRAY));
    const { addAction, undoAction, getActionsForGuestToday } = useActionHistoryStore(
        useShallow((s) => ({
            addAction: s.addAction,
            undoAction: s.undoAction,
            getActionsForGuestToday: s.getActionsForGuestToday,
        }))
    );
    const effectiveUndoAction = useCallback(async (actionId: string) => {
        const storeState = typeof (useActionHistoryStore as unknown as { getState?: unknown }).getState === 'function'
            ? useActionHistoryStore.getState()
            : undefined;
        const action = snapshotReady
            ? (getActionsForGuestToday(guest.id).find((entry) => entry.id === actionId)
                ?? storeState?.actionHistory.find((entry) => entry.id === actionId))
            : undefined;
        const success = await undoAction(actionId);
        if (success && action) {
            applySnapshotUndo({
                type: action.type,
                guestId: action.data.guestId,
                recordId: action.data.recordId,
                quantity: action.data.quantity ?? action.data.count ?? 1,
            });
        }
        return success;
    }, [snapshotReady, getActionsForGuestToday, guest.id, undoAction, applySnapshotUndo]);

    const warningsCount = useGuestsStore((s) => {
        if (props.warningsCount != null) return props.warningsCount;
        return (s.warnings || []).filter((w: any) => w.guestId === guest.id && w.active).length;
    });

    const linkedGuestsCount = useGuestsStore((s) => {
        if (props.linkedGuestsCount != null) return props.linkedGuestsCount;
        const linkedIds = new Set<string>();
        for (const p of s.guestProxies || []) {
            if (p.guestId === guest.id) linkedIds.add(p.proxyId);
            if (p.proxyId === guest.id) linkedIds.add(p.guestId);
        }
        return linkedIds.size;
    });

    const activeRemindersCount = useRemindersStore((s) => {
        if (props.activeRemindersCount != null) return props.activeRemindersCount;
        return (s.reminders || []).filter((r: any) => r.guestId === guest.id && !r.dismissedAt).length;
    });

    return (
        <PureGuestCard
            {...props}
            guest={guestContext?.guest ?? guest}
            guestContext={guestContext}
            mealRecords={mealRecords}
            extraMealRecords={extraMealRecords}
            showerRecords={showerRecords}
            laundryRecords={laundryRecords}
            bicycleRecords={bicycleRecords}
            haircutRecords={haircutRecords}
            holidayRecords={holidayRecords}
            addMealRecord={effectiveAddMealRecord}
            addExtraMealRecord={effectiveAddExtraMealRecord}
            addShowerRecord={addShowerRecord}
            addShowerWaitlist={addShowerWaitlist}
            addLaundryRecord={addLaundryRecord}
            addHaircutRecord={addHaircutRecord}
            addHolidayRecord={addHolidayRecord}
            isSlotBlocked={effectiveIsSlotBlocked}
            getEffectiveCapacity={effectiveGetEffectiveCapacity}
            setShowerPickerGuest={setShowerPickerGuest}
            setLaundryPickerGuest={setLaundryPickerGuest}
            setBicyclePickerGuest={setBicyclePickerGuest}
            setHaircutPickerGuest={setHaircutPickerGuest}
            addAction={addAction}
            undoAction={effectiveUndoAction}
            getActionsForGuestToday={getActionsForGuestToday}
            actionHistory={actionHistory}
            loadGuestContext={props.loadGuestContext || loadGuestContext}
            warningsCount={warningsCount}
            linkedGuestsCount={linkedGuestsCount}
            activeRemindersCount={activeRemindersCount}
        />
    );
}

const mealSnapshot = (props: GuestCardProps) => {
    const id = props.guest?.id;
    if (!id) return '';
    const s = props.mealStatusMap?.get(id) || defaultMealStatus;
    return `${s.hasMeal}-${s.mealCount}-${s.extraMealCount}-${s.totalMeals}-${s.hasReachedMealLimit}-${s.hasReachedExtraMealLimit}`;
};

const serviceSnapshot = (props: GuestCardProps) => {
    const id = props.guest?.id;
    if (!id) return '';
    const s = props.serviceStatusMap?.get(id) || defaultServiceStatus;
    return [
        s.hasShower,
        s.hasLaundry,
        s.hasBicycle,
        s.hasHaircut,
        s.hasHoliday,
        s.showerRecord?.id || '',
        s.showerRecord?.status || '',
        s.showerRecord?.time || '',
        s.laundryRecord?.id || '',
        s.laundryRecord?.status || '',
        s.laundryRecord?.time || '',
        s.bicycleRecord?.id || '',
        s.bicycleRecord?.status || '',
        s.haircutRecord?.id || '',
        s.haircutRecord?.status || '',
        s.haircutRecord?.time || '',
    ].join('|');
};

const actionSnapshot = (props: GuestCardProps) => {
    const id = props.guest?.id;
    if (!id) return '';
    const s = props.actionStatusMap?.get(id) || defaultActionStatus;
    return [
        s.mealActionId || '',
        s.extraMealActionId || '',
        s.showerActionId || '',
        s.laundryActionId || '',
        s.bicycleActionId || '',
        s.haircutActionId || '',
        s.holidayActionId || '',
    ].join('|');
};

const recentSnapshot = (props: GuestCardProps) => {
    const id = props.guest?.id;
    if (!id) return '0';
    return props.recentGuestsMap?.has(id) ? '1' : '0';
};

const lastVisitSnapshot = (props: GuestCardProps) => {
    const id = props.guest?.id;
    if (!id) return '';
    return props.lastVisitDateMap?.get(id) || '';
};

export const GuestCard = memo(GuestCardImpl, (prev, next) => {
    const prevId = prev.guest?.id;
    const nextId = next.guest?.id;
    if (!prevId || !nextId || prevId !== nextId) return false;

    const guestFieldsEqual =
        getGuestDisplayName(prev.guest || {}) === getGuestDisplayName(next.guest || {}) &&
        getGuestFullName(prev.guest || {}) === getGuestFullName(next.guest || {}) &&
        prev.guest?.housingStatus === next.guest?.housingStatus &&
        prev.guest?.location === next.guest?.location &&
        prev.guest?.gender === next.guest?.gender &&
        prev.guest?.age === next.guest?.age &&
        prev.guest?.isBanned === next.guest?.isBanned &&
        prev.guest?.banReason === next.guest?.banReason &&
        prev.guest?.bannedUntil === next.guest?.bannedUntil &&
        Boolean(prev.guest?.bannedFromMeals) === Boolean(next.guest?.bannedFromMeals) &&
        Boolean(prev.guest?.bannedFromShower) === Boolean(next.guest?.bannedFromShower) &&
        Boolean(prev.guest?.bannedFromLaundry) === Boolean(next.guest?.bannedFromLaundry) &&
        Boolean(prev.guest?.bannedFromBicycle) === Boolean(next.guest?.bannedFromBicycle) &&
        Boolean(prev.guest?.shelterGuest ?? (prev.guest as any)?.shelter_guest) ===
            Boolean(next.guest?.shelterGuest ?? (next.guest as any)?.shelter_guest);

    const showerSlotEqual =
        (prev.nextAvailableShowerSlot === undefined) === (next.nextAvailableShowerSlot === undefined) &&
        (prev.nextAvailableShowerSlot?.slotTime ?? null) === (next.nextAvailableShowerSlot?.slotTime ?? null);

    const laundrySlotEqual =
        (prev.nextAvailableLaundrySlot === undefined) === (next.nextAvailableLaundrySlot === undefined) &&
        (prev.nextAvailableLaundrySlot?.slotLabel ?? null) === (next.nextAvailableLaundrySlot?.slotLabel ?? null);

    const haircutSlotEqual =
        (prev.nextAvailableHaircutSlot === undefined) === (next.nextAvailableHaircutSlot === undefined) &&
        (prev.nextAvailableHaircutSlot?.slotTime ?? null) === (next.nextAvailableHaircutSlot?.slotTime ?? null) &&
        (prev.nextAvailableHaircutSlot?.stylistName ?? null) === (next.nextAvailableHaircutSlot?.stylistName ?? null);

    return (
        guestFieldsEqual &&
        showerSlotEqual &&
        laundrySlotEqual &&
        haircutSlotEqual &&
        prev.pendingSync === next.pendingSync &&
        prev.searchQuery === next.searchQuery &&
        prev.isSelected === next.isSelected &&
        prev.compact === next.compact &&
        Boolean(prev.laundryLimitReached) === Boolean(next.laundryLimitReached) &&
        Boolean(prev.onClearSearch) === Boolean(next.onClearSearch) &&
        prev.disableLayoutAnimation === next.disableLayoutAnimation &&
        (prev.warningsCount || 0) === (next.warningsCount || 0) &&
        (prev.linkedGuestsCount || 0) === (next.linkedGuestsCount || 0) &&
        (prev.activeRemindersCount || 0) === (next.activeRemindersCount || 0) &&
        mealSnapshot(prev) === mealSnapshot(next) &&
        serviceSnapshot(prev) === serviceSnapshot(next) &&
        actionSnapshot(prev) === actionSnapshot(next) &&
        recentSnapshot(prev) === recentSnapshot(next) &&
        lastVisitSnapshot(prev) === lastVisitSnapshot(next)
    );
});
