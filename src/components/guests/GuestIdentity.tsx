'use client';

import React from 'react';
import {
    Home,
    MapPin,
    Clock,
    Sparkles,
    Link2,
    Check,
    Ban,
    ShowerHead,
    WashingMachine,
    Scissors,
    Bike,
    Gift,
    CircleHelp,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { HOUSING_STATUS_ICONS, normalizeHousingStatusLabel } from '@/components/ui/housingStatus';
import { getGuestInitials, getGuestAvatarColor } from '@/lib/utils/guestAvatar';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { formatSlotStartTime } from '@/lib/utils/serviceSlots';
import { displayHaircutSlotTime } from '@/lib/utils/haircutSlots';
import { GuestWarningBadge } from './GuestWarnings';
import { VibratingBellIcon } from '@/components/icons/VibratingBellIcon';
import type { RecentGuestsMap, TodayMealStatus, TodayServiceStatus } from '@/stores/selectors/todayStatusSelectors';

// Keep the original spelling and whitespace, including when matching initials.
function highlightedName(name: string, query?: string) {
    if (!query?.trim()) return name;
    const terms = query.trim().toLowerCase().split(/\s+/);
    const words = name.split(/(\s+)/);
    const compact = terms.join('');
    const initials = words.map(word => word.trim()[0]).join('').toLowerCase();
    const initialMatch = compact.length >= 2 && initials.startsWith(compact);
    const fullMatch = name.toLowerCase().replace(/\s+/g, '') === compact;

    return words.map((word, index) => {
        if (!word.trim()) return word;
        const lower = word.toLowerCase();
        const term = fullMatch ? lower : initialMatch
            ? (index / 2 < compact.length ? lower[0] : undefined)
            : terms.find(t => lower.startsWith(t)) ?? terms.find(t => t.length >= 3 && lower.includes(t));
        if (!term) return word;
        const start = lower.indexOf(term);
        return (
            <React.Fragment key={index}>
                {word.slice(0, start)}
                <mark className="rounded bg-emerald-100 text-emerald-950 dark:bg-emerald-800 dark:text-white">{word.slice(start, start + term.length)}</mark>
                {word.slice(start + term.length)}
            </React.Fragment>
        );
    });
}

export interface GuestIdentityProps {
    searchQuery?: string;
    guest: any;
    displayName: string;
    fullName: string;
    showFullName: boolean;
    ageRange: string;
    genderPresentation: { Icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>; shortLabel: string };
    compact?: boolean;
    isBanned: boolean;
    banDetails: any;
    isShelterGuest?: boolean;
    today: string;
    warningBadgeCount: number;
    reminderBadgeCount: number;
    totalLinkedCount: number;
    linkedServedCount: number;
    totalMeals: number;
    todayShower: boolean;
    todayLaundry: boolean;
    todayBicycle?: boolean;
    todayHaircut: boolean;
    todayHoliday?: boolean;
    serviceStatus: TodayServiceStatus;
    mealStatus: TodayMealStatus;
    recentGuestsMap?: RecentGuestsMap;
    pulses: Record<string, number>;
    lastVisitLabel: string | null;
    lastVisitDateStr: string | null;
    onExpandWarnings: () => void;
    onOpenReminders: () => void;
    headerAction?: React.ReactNode;
}

export function GuestIdentity({
    guest,
    displayName,
    searchQuery,
    fullName,
    showFullName,
    ageRange,
    genderPresentation,
    compact = false,
    isBanned,
    banDetails,
    isShelterGuest,
    today,
    warningBadgeCount,
    reminderBadgeCount,
    totalLinkedCount,
    linkedServedCount,
    totalMeals,
    todayShower,
    todayLaundry,
    todayBicycle = false,
    todayHaircut,
    todayHoliday = false,
    serviceStatus,
    mealStatus,
    recentGuestsMap,
    pulses,
    lastVisitLabel,
    lastVisitDateStr,
    onExpandWarnings,
    onOpenReminders,
    headerAction,
}: GuestIdentityProps) {
    const avatarColor = getGuestAvatarColor(guest?.id || displayName);
    const initials = getGuestInitials(guest);
    const HousingIcon = HOUSING_STATUS_ICONS[normalizeHousingStatusLabel(guest?.housingStatus)] ?? CircleHelp;
    const isNewGuest = guest.createdAt && pacificDateStringFrom(guest.createdAt) === today;
    const isRecent = recentGuestsMap ? recentGuestsMap.has(guest.id) : false;

    const showerTime = formatSlotStartTime(serviceStatus.showerRecord?.time);
    const showerStatus = serviceStatus.showerRecord?.status;
    const showerBadgeText =
        showerStatus === 'done'
            ? 'Shower done'
            : showerStatus === 'waitlisted'
              ? 'Shower waitlist'
              : showerTime
                ? `Shower · ${showerTime}`
                : 'Shower booked';

    const laundryTime = formatSlotStartTime(serviceStatus.laundryRecord?.time);
    const laundryStatus = serviceStatus.laundryRecord?.status;
    const laundryBadgeText =
        laundryStatus === 'done' || laundryStatus === 'picked_up' || laundryStatus === 'offsite_picked_up'
            ? 'Laundry done'
            : laundryStatus === 'waitlisted'
              ? 'Laundry waitlist'
              : laundryTime
                ? `Laundry · ${laundryTime}`
                : 'Laundry booked';

    const bicycleStatus = serviceStatus.bicycleRecord?.status;
    const bicycleBadgeText =
        bicycleStatus === 'done'
            ? 'Bicycle done'
            : bicycleStatus === 'in_progress'
              ? 'Bicycle in progress'
              : 'Bicycle';

    const haircutStatus = serviceStatus.haircutRecord?.status;
    const haircutTime = displayHaircutSlotTime(serviceStatus.haircutRecord?.time);
    const haircutBadgeText =
        haircutStatus === 'done'
            ? 'Haircut done'
            : haircutStatus === 'waiting'
              ? haircutTime
                ? `Haircut · ${haircutTime} (Waiting)`
                : 'Haircut · Waiting'
              : haircutTime
                ? `Haircut · ${haircutTime}`
                : 'Haircut booked';

    const demographicItems: Array<{ key: string; node: React.ReactNode }> = [];
    if (guest.housingStatus) {
        demographicItems.push({
            key: 'housing',
            node: (
                <span className="inline-flex items-center gap-1">
                    <HousingIcon size={13} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{guest.housingStatus}</span>
                </span>
            ),
        });
    }
    if (guest.location) {
        demographicItems.push({
            key: 'location',
            node: (
                <span className="inline-flex items-center gap-1">
                    <MapPin size={13} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{guest.location}</span>
                </span>
            ),
        });
    }
    if (guest.gender) {
        demographicItems.push({
            key: 'gender',
            node: (
                <span aria-label={`Gender: ${guest.gender}`} className="inline-flex items-center gap-1">
                    <genderPresentation.Icon size={13} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{genderPresentation.shortLabel}</span>
                </span>
            ),
        });
    }
    if (ageRange) {
        demographicItems.push({
            key: 'age',
            node: <span>{ageRange}</span>,
        });
    }

    return (
        <div
            role={compact ? undefined : 'group'}
            aria-label={compact ? undefined : 'Guest identity'}
            className={cn(
                'flex flex-1 min-w-0',
                compact
                    ? 'items-center gap-3'
                    : 'w-full items-start gap-3 px-4 py-3.5 sm:px-5 sm:py-4'
            )}
        >
            <div
                className={cn(
                    'relative flex items-center justify-center rounded-xl border shrink-0 transition-transform group-hover:scale-105 font-extrabold select-none',
                    compact ? 'w-10 h-10 text-xs' : 'w-11 h-11 sm:w-12 sm:h-12 text-sm',
                    isBanned
                        ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950 dark:border-red-800 dark:text-red-200'
                        : cn(avatarColor.bg, avatarColor.border, avatarColor.text)
                )}
            >
                {isBanned ? <Ban size={compact ? 18 : 22} aria-hidden="true" /> : initials}
                {Object.keys(pulses).length > 0 && (
                    <span role="img" aria-label={`Saved for ${displayName}`} className="absolute -bottom-1 -right-1 rounded-full bg-emerald-100 text-emerald-800 ring-2 ring-white">
                        <Check size={20} strokeWidth={3} className="checkin-confirm" aria-hidden="true" />
                    </span>
                )}
            </div>

            <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 basis-36">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <div className="min-w-0">
                                <h3
                                    aria-label={displayName}
                                    className={cn(
                                        'font-bold text-slate-900 dark:text-slate-50',
                                        compact
                                            ? 'truncate text-sm'
                                            : 'break-words text-base sm:text-lg leading-snug'
                                    )}
                                >
                                    {highlightedName(displayName, searchQuery)}
                                </h3>
                                {showFullName && (
                                    <p
                                        className={cn(
                                            'text-slate-600 dark:text-slate-300 truncate font-medium',
                                            compact ? 'text-[11px]' : 'text-xs'
                                        )}
                                    >
                                        Full name: {highlightedName(fullName, searchQuery)}
                                    </p>
                                )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                                {isRecent && !mealStatus.hasMeal && (
                                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800">
                                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
                                        Recent meal
                                    </span>
                                )}
                                {isNewGuest && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800">
                                        <Sparkles size={11} aria-hidden="true" />
                                        NEW
                                    </span>
                                )}
                                {isShelterGuest && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-900 border border-cyan-200 text-[11px] font-bold whitespace-nowrap shrink-0 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800">
                                        <Home size={11} aria-hidden="true" />
                                        Shelter Guest
                                    </span>
                                )}
                                <GuestWarningBadge
                                    guestId={guest.id}
                                    fallbackCount={warningBadgeCount}
                                    onExpand={onExpandWarnings}
                                />
                                {reminderBadgeCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenReminders();
                                        }}
                                        aria-label={`${reminderBadgeCount} active reminder${reminderBadgeCount === 1 ? '' : 's'}. Manage reminders.`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 transition-colors dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800 dark:hover:bg-blue-900/60"
                                    >
                                        <VibratingBellIcon size={15} />
                                        <span>{reminderBadgeCount}</span>
                                    </button>
                                )}
                                {totalLinkedCount > 0 && (
                                    <span
                                        className={cn(
                                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border',
                                            linkedServedCount > 0 && linkedServedCount >= totalLinkedCount
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800'
                                                : linkedServedCount > 0
                                                    ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                                                    : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800'
                                        )}
                                        title={
                                            linkedServedCount > 0
                                                ? `${linkedServedCount} of ${totalLinkedCount} linked ${totalLinkedCount === 1 ? 'buddy' : 'buddies'} served`
                                                : `${totalLinkedCount} linked ${totalLinkedCount === 1 ? 'buddy' : 'buddies'}`
                                        }
                                    >
                                        {linkedServedCount > 0 && linkedServedCount >= totalLinkedCount ? (
                                            <Check size={11} aria-hidden="true" />
                                        ) : (
                                            <Link2 size={11} aria-hidden="true" />
                                        )}
                                        <span>
                                            {linkedServedCount > 0
                                                ? `${linkedServedCount}/${totalLinkedCount} served`
                                                : totalLinkedCount}
                                        </span>
                                    </span>
                                )}
                                {isBanned && (
                                    <span
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-300 text-[11px] font-bold dark:bg-red-950 dark:text-red-200 dark:border-red-800"
                                        title={banDetails.isAllProgramsBanned ? 'Banned from all programs' : `Banned from: ${banDetails.bannedSummary}`}
                                    >
                                        <Ban size={11} aria-hidden="true" />
                                        <span>BANNED</span>
                                        {!banDetails.isAllProgramsBanned && (
                                            <span className="font-semibold text-red-800 dark:text-red-200">({banDetails.bannedSummary})</span>
                                        )}
                                    </span>
                                )}

                                {totalMeals > 0 && (
                                    <span
                                        className={cn(
                                            compact ? 'inline-flex' : 'inline-flex md:hidden',
                                            'items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
                                            pulses.meal !== undefined && 'animate-success-pulse'
                                        )}
                                        style={pulses.meal !== undefined ? { animationDelay: `${pulses.meal}ms` } : undefined}
                                    >
                                        <Check size={11} aria-hidden="true" />
                                        {totalMeals} meal{totalMeals > 1 ? 's' : ''}
                                    </span>
                                )}
                                {todayShower && (
                                    <span
                                        className={cn(
                                            compact ? 'inline-flex' : 'inline-flex md:hidden',
                                            'items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold',
                                            showerStatus === 'waitlisted'
                                                ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                                                : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
                                            pulses.shower !== undefined && 'animate-success-pulse'
                                        )}
                                        style={pulses.shower !== undefined ? { animationDelay: `${pulses.shower}ms` } : undefined}
                                    >
                                        <ShowerHead size={11} aria-hidden="true" />
                                        {showerBadgeText}
                                    </span>
                                )}
                                {todayLaundry && (
                                    <span
                                        className={cn(
                                            compact ? 'inline-flex' : 'inline-flex md:hidden',
                                            'items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold',
                                            laundryStatus === 'waitlisted'
                                                ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                                                : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
                                            pulses.laundry !== undefined && 'animate-success-pulse'
                                        )}
                                        style={pulses.laundry !== undefined ? { animationDelay: `${pulses.laundry}ms` } : undefined}
                                    >
                                        <WashingMachine size={11} aria-hidden="true" />
                                        {laundryBadgeText}
                                    </span>
                                )}
                                {todayBicycle && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800">
                                        <Bike size={11} aria-hidden="true" />
                                        {bicycleBadgeText}
                                    </span>
                                )}
                                {todayHaircut && (
                                    <span
                                        className={cn(
                                            compact ? 'inline-flex' : 'inline-flex md:hidden',
                                            'items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold',
                                            haircutStatus === 'waiting'
                                                ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                                                : haircutStatus === 'done'
                                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800'
                                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
                                            pulses.haircut !== undefined && 'animate-success-pulse'
                                        )}
                                        style={pulses.haircut !== undefined ? { animationDelay: `${pulses.haircut}ms` } : undefined}
                                    >
                                        <Scissors size={11} aria-hidden="true" />
                                        {haircutBadgeText}
                                    </span>
                                )}
                                {todayHoliday && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800">
                                        <Gift size={11} aria-hidden="true" />
                                        Holiday
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {headerAction && (
                        <div className="shrink-0">
                            {headerAction}
                        </div>
                    )}
                </div>

                {demographicItems.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-[13px] font-medium text-slate-700 dark:text-slate-200">
                        {demographicItems.map((item, idx) => (
                            <React.Fragment key={item.key}>
                                {idx > 0 && <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">·</span>}
                                {item.node}
                            </React.Fragment>
                        ))}
                    </div>
                )}

                {lastVisitLabel && (
                    <div
                        className="mt-1 flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300"
                        title={`Last visit: ${lastVisitDateStr}`}
                    >
                        <Clock size={12} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                        <span>Last visit {lastVisitLabel}</span>
                    </div>
                )}
            </div>
        </div>
    );
}
