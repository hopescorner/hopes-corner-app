'use client';

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowRight, ShowerHead, WashingMachine } from 'lucide-react';
import { UserRole } from '@/lib/auth/types';
import { useServicesStore } from '@/stores/useServicesStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useBlockedSlotsStore } from '@/stores/useBlockedSlotsStore';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { generateShowerSlots, generateLaundrySlots, formatSlotLabel } from '@/lib/utils/serviceSlots';
import { MAX_GUESTS_PER_SHOWER_SLOT, SHOWER_SLOT_OCCUPYING_STATUSES, LAUNDRY_SLOT_OCCUPYING_STATUSES } from '@/lib/constants/constants';
import { getEffectiveCapacity as effectiveCapacityFor, normalizeBlockedCount } from '@/lib/utils/blockedSlots';
import { hasSlotPassed } from '@/lib/utils/slotTiming';
import { useSlotClock } from '@/hooks/useServiceClock';
import { cn } from '@/lib/utils/cn';

// Subscribe to array lengths to ensure re-renders when records change
// This is a workaround for potential subscription issues with complex selectors
const useShowerRecordsLength = () => {
    return useSyncExternalStore(
        useServicesStore.subscribe,
        () => useServicesStore.getState().showerRecords.length,
        () => useServicesStore.getState().showerRecords.length
    );
};

const useLaundryRecordsLength = () => {
    return useSyncExternalStore(
        useServicesStore.subscribe,
        () => useServicesStore.getState().laundryRecords.length,
        () => useServicesStore.getState().laundryRecords.length
    );
};

interface ServiceStatusOverviewProps {
    onShowerClick?: () => void;
    onLaundryClick?: () => void;
}

// Extracted sub-components to avoid "Cannot create components during render"
interface CardContentProps {
    stats: any;
    nextSlotLabel: string;
    type: 'shower' | 'laundry';
    canNavigate: boolean;
}

const CardContent = ({ stats, nextSlotLabel, type, canNavigate }: CardContentProps) => {
    const isShower = type === 'shower';
    const Icon = isShower ? ShowerHead : WashingMachine;
    const label = isShower ? 'Showers' : 'Laundry';
    const available = isShower ? stats.available : stats.onsiteAvailable;
    const previous = useRef(available);
    const availability = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (available > previous.current && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            availability.current?.animate?.(
                [{ backgroundColor: '#a7f3d0' }, { backgroundColor: 'rgba(255,255,255,0.8)' }],
                { duration: 600, easing: 'ease-out' }
            );
        }
        previous.current = available;
    }, [available]);
    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-2">
                <Icon size={18} className="text-emerald-700" aria-hidden="true" />
                <span className="font-semibold text-slate-900">{label}</span>
                <span className={cn('text-xs font-semibold', stats.isOver ? 'text-slate-600' : stats.isFull ? 'text-amber-800' : 'text-emerald-700')}>
                    {stats.isOver ? 'CLOSED' : stats.isFull ? 'FULL' : 'OPEN'}
                </span>
            </div>
            <div ref={availability} className="ml-auto flex items-baseline gap-2 text-sm text-slate-600">
                <span>{isShower && !available ? 'Waitlist' : 'Available'}</span>
                <strong className="font-metric text-lg text-slate-900">{isShower && !available ? stats.waitlisted : available}</strong>
            </div>
            <div className="flex w-full justify-between text-sm text-slate-600">
                <span>{nextSlotLabel}</span>
                {canNavigate && !stats.isFull && (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        Book <ArrowRight size={15} aria-hidden="true" />
                    </span>
                )}
            </div>
        </div>
    );
};

export function ServiceStatusOverview({ onShowerClick, onLaundryClick }: ServiceStatusOverviewProps) {
    const { showerRecords, laundryRecords } = useServicesStore();
    const { targets } = useSettingsStore();
    const todayString = todayPacificDateString();
    const now = useSlotClock();
    const getRecordDate = (record: { date?: string | null; scheduledFor?: string | null }) =>
        record.date || record.scheduledFor || null;

    // Force re-render when record counts change (ensures reactivity)
    const showerRecordsLength = useShowerRecordsLength();
    const laundryRecordsLength = useLaundryRecordsLength();

    const allShowerSlots = useMemo(() => generateShowerSlots(new Date(`${todayString}T12:00:00`)), [todayString]);
    const allLaundrySlots = useMemo(() => generateLaundrySlots(new Date(`${todayString}T12:00:00`)), [todayString]);
    const { isSlotBlocked, blockedSlots, fetchBlockedSlots } = useBlockedSlotsStore();

    useEffect(() => {
        fetchBlockedSlots();
    }, [fetchBlockedSlots]);

    // Blocked shower spots for today (a half-blocked slot counts 1, not 2)
    const blockedShowerCapacity = useMemo(() => {
        if (!Array.isArray(blockedSlots)) return 0;
        return blockedSlots
            .filter((slot) => slot.serviceType === 'shower' && slot.date === todayString)
            .reduce((acc, slot) => acc + normalizeBlockedCount('shower', (slot as any).blockedCount), 0);
    }, [blockedSlots, todayString]);

    // Count blocked laundry slots for today
    const blockedLaundrySlotsCount = useMemo(() => {
        return blockedSlots.filter(
            (slot) => slot.serviceType === 'laundry' && slot.date === todayString
        ).length;
    }, [blockedSlots, todayString]);

    // Calculate shower statistics
    const showerStats = useMemo(() => {
        const todaysRecords = (showerRecords || []).filter(
            (record: any) =>
                pacificDateStringFrom(getRecordDate(record) || new Date()) === todayString &&
                SHOWER_SLOT_OCCUPYING_STATUSES.has(record.status)
        );

        const totalSlots = allShowerSlots?.length || 0;
        const totalCapacity = Math.max(0, (totalSlots * MAX_GUESTS_PER_SHOWER_SLOT) - blockedShowerCapacity);
        const booked = todaysRecords.length;
        const remainingSlots = allShowerSlots.filter((slot) => !hasSlotPassed(slot, todayString, now));
        const available = remainingSlots.reduce((count, slot) => {
            const occupied = todaysRecords.filter(record => record.time === slot).length;
            const capacity = effectiveCapacityFor(blockedSlots, 'shower', slot, todayString);
            return count + Math.max(capacity - occupied, 0);
        }, 0);
        const waitlisted = (showerRecords || []).filter(
            (record: any) =>
                record.status === 'waitlisted' &&
                pacificDateStringFrom(getRecordDate(record) || new Date()) === todayString
        ).length;

        return {
            totalCapacity,
            booked,
            available,
            waitlisted,
            isFull: available === 0,
            isOver: allShowerSlots.length > 0 && remainingSlots.length === 0,
            isNearlyFull: available <= 2 && available > 0,
        };
    }, [showerRecords, allShowerSlots, todayString, blockedShowerCapacity, blockedSlots, showerRecordsLength, now]);

    // Calculate laundry statistics
    const laundryStats = useMemo(() => {
        const maxSlots = targets?.maxOnsiteLaundrySlots ?? 5;
        const todaysRecords = (laundryRecords || []).filter(
            (record: any) => pacificDateStringFrom(getRecordDate(record) || new Date()) === todayString
        );
        const onsiteSlotsTaken = todaysRecords.filter(
            (record: any) => record.laundryType !== 'offsite' && LAUNDRY_SLOT_OCCUPYING_STATUSES.has(record.status)
        ).length;
        const bookingsInBlockedSlots = todaysRecords.filter(
            record => record.laundryType !== 'offsite' && LAUNDRY_SLOT_OCCUPYING_STATUSES.has(record.status)
                && isSlotBlocked('laundry', record.time || '', todayString)
        ).length;
        const effectiveMaxSlots = Math.max(maxSlots - blockedLaundrySlotsCount, 0);
        const passedSlots = allLaundrySlots.filter((slot) => hasSlotPassed(slot, todayString, now));
        const isOver = allLaundrySlots.length > 0 && passedSlots.length === allLaundrySlots.length;
        // Open slots nobody booked before their time passed are no longer available.
        const unusedPassedSlots = passedSlots.filter((slot) =>
            !isSlotBlocked('laundry', slot, todayString) &&
            !todaysRecords.some((record: any) =>
                record.time === slot && record.laundryType !== 'offsite' && LAUNDRY_SLOT_OCCUPYING_STATUSES.has(record.status))
        ).length;
        const onsiteAvailable = isOver
            ? 0
            : Math.max(effectiveMaxSlots - onsiteSlotsTaken + bookingsInBlockedSlots - unusedPassedSlots, 0);

        return {
            totalCapacity: effectiveMaxSlots,
            onsiteBooked: onsiteSlotsTaken,
            onsiteAvailable,
            totalToday: todaysRecords.length,
            isFull: onsiteAvailable === 0,
            isOver,
            isNearlyFull: onsiteAvailable === 1,
        };
    }, [laundryRecords, allLaundrySlots, now, todayString, targets, blockedLaundrySlotsCount, blockedSlots, isSlotBlocked, laundryRecordsLength]);

    // Find next available shower slot (any unbooked slot that has not passed)
    const nextAvailableShowerSlot = useMemo(() => {
        if (!allShowerSlots?.length || showerStats.available === 0) return null;
        const todayOccupyingRecords = (showerRecords || []).filter(
            (record: any) =>
                pacificDateStringFrom(getRecordDate(record) || new Date()) === todayString &&
                SHOWER_SLOT_OCCUPYING_STATUSES.has(record.status)
        );
        const slotCounts: Record<string, number> = {};
        todayOccupyingRecords.forEach((record: any) => {
            const time = record.scheduledTime || record.time;
            if (time) slotCounts[time] = (slotCounts[time] || 0) + 1;
        });
        for (const slot of allShowerSlots) {
            if (!slot || hasSlotPassed(slot, todayString, now)) continue;
            const hasRows = Array.isArray(blockedSlots);
            const effective = hasRows
                ? effectiveCapacityFor(blockedSlots as any, 'shower', slot, todayString)
                : isSlotBlocked('shower', slot, todayString) ? 0 : MAX_GUESTS_PER_SHOWER_SLOT;
            if ((slotCounts[slot] || 0) < effective) return slot;
        }
        return null;
    }, [allShowerSlots, showerRecords, todayString, showerStats.available, isSlotBlocked, blockedSlots, showerRecordsLength, now]);

    // Find next available laundry slot (any unbooked slot that has not passed)
    const nextAvailableLaundrySlot = useMemo(() => {
        if (!allLaundrySlots?.length || laundryStats.onsiteAvailable === 0) return null;
        const todayLaundryRecords = (laundryRecords || []).filter(
            (record: any) =>
                pacificDateStringFrom(getRecordDate(record) || new Date()) === todayString &&
                record.laundryType === 'onsite' &&
                LAUNDRY_SLOT_OCCUPYING_STATUSES.has(record.status)
        );
        const bookedLaundrySlots = new Set(
            todayLaundryRecords.map((record: any) => record.slotLabel || record.time).filter(Boolean)
        );
        for (const slot of allLaundrySlots) {
            if (!slot || hasSlotPassed(slot, todayString, now) || isSlotBlocked('laundry', slot, todayString)) continue;
            if (!bookedLaundrySlots.has(slot)) return slot;
        }
        return null;
    }, [allLaundrySlots, laundryRecords, todayString, laundryStats.onsiteAvailable, isSlotBlocked, blockedSlots, laundryRecordsLength, now]);

    const nextShowerSlotLabel = nextAvailableShowerSlot
        ? `Next: ${formatSlotLabel(nextAvailableShowerSlot)}`
        : showerStats.isOver ? 'No more times today' : 'Waitlist only';

    const nextLaundrySlotLabel = nextAvailableLaundrySlot
        ? `Next: ${formatSlotLabel(nextAvailableLaundrySlot)}`
        : laundryStats.isOver ? 'No more times today' : 'No more onsite slots';

    const { data: session } = useSession();
    const role = session?.user?.role as UserRole;
    const canNavigate = role === 'admin' || role === 'staff';

    const services = [
        { type: 'shower', stats: showerStats, nextSlotLabel: nextShowerSlotLabel, href: '/services?tab=showers' },
        { type: 'laundry', stats: laundryStats, nextSlotLabel: nextLaundrySlotLabel, href: '/services?tab=laundry' },
    ] as const;

    return (
        <div className="staff-panel grid divide-y divide-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {services.map(({ href, ...props }) => canNavigate ? (
                <Link key={href} href={href} prefetch={false} className="focus-visible:-outline-offset-2 px-4 py-3 transition-colors hover:bg-emerald-50">
                    <CardContent {...props} canNavigate />
                </Link>
            ) : (
                <div key={href} className="px-4 py-3">
                    <CardContent {...props} canNavigate={false} />
                </div>
            ))}
        </div>
    );
}
