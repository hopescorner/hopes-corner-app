'use client';

import React, { memo, useDeferredValue, useEffect, useId, useMemo } from 'react';
import {
    Gift,
    Clock,
    Search,
    Download,
    Users,
    CheckCircle2,
    MapPin,
    Phone,
    Home,
    DollarSign,
    RotateCcw,
    Sparkles,
    Calendar,
    X,
    Filter,
    AlertTriangle,
} from 'lucide-react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    Legend,
} from 'recharts';
import { useShallow } from 'zustand/react/shallow';
import {
    useHolidayStore,
    selectHolidayMetrics,
    selectSlotCounts,
    selectFilteredHolidayRegistrations,
} from '@/stores/useHolidayStore';
import { csvCell } from '@/lib/utils/csv';
import { formatTimeInPacific } from '@/lib/utils/date';
import { holidayAllocationDate, holidayToyCount } from '@/lib/holiday/distribution';
import {
    HOLIDAY_CARD_BRAND_NAMES,
    HOLIDAY_CARD_OPTIONS,
    formatHolidayGiftCardLabel,
} from '@/lib/holiday/giftCardBrands';
import { HolidayCardBrandLogo } from '@/components/services/HolidayCardBrandPicker';
import { HolidayCardBrand, HolidayGiftCardSummary, HolidayRegistration } from '@/types/holiday';
import { HOLIDAY_TIME_SLOTS, MAX_PARENTS_PER_HOLIDAY_SLOT } from '@/lib/holiday/constants';
import {
    calculateRecommendedCards,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
} from '@/lib/holiday/ageGroups';
import {
    analyzeHolidayChildrenSuspicion,
    type HolidaySuspicionReport,
} from '@/lib/holiday/suspiciousEntries';
import { usePacificServiceDate } from '@/hooks/useServiceClock';
import toast from 'react-hot-toast';

interface ReportRowViewModel {
    registration: HolidayRegistration;
    isCheckedIn: boolean;
    displayTeenCards: number;
    checkedInTimeLabel: string;
    suspicion: HolidaySuspicionReport;
    childrenDisplay: Array<{ key: string; name: string; age: number; isFlagged: boolean }>;
    groceryCardLabels: string[];
    teenCardLabels: string[];
}

interface GiftCardFamilyRow {
    id: string;
    parentName: string;
    city: string;
    groceryCards: HolidayGiftCardSummary[];
    teenCards: HolidayGiftCardSummary[];
    unrecordedGroceryCount: number;
    unrecordedTeenCount: number;
    totalValue: number;
}

interface GiftCardStoreTotal {
    key: string;
    brand: HolidayCardBrand | null;
    label: string;
    count: number;
    totalAmount: number;
}

function summarizeRegistrationGiftCards(reg: HolidayRegistration) {
    const groceryCards: HolidayGiftCardSummary[] = [];
    const teenCards: HolidayGiftCardSummary[] = [];
    let recordedValue = 0;
    for (const card of reg.giftCards ?? []) {
        if (card.kind === 'grocery') groceryCards.push(card);
        else teenCards.push(card);
        recordedValue += card.amount;
    }
    const unrecordedGroceryCount = Math.max(0, (reg.groceryCards || 0) - groceryCards.length);
    const unrecordedTeenCount = Math.max(0, (reg.teenCards || 0) - teenCards.length);
    const totalValue = recordedValue
        + unrecordedGroceryCount * HOLIDAY_CARD_OPTIONS.grocery.amount
        + unrecordedTeenCount * HOLIDAY_CARD_OPTIONS.teen.amount;
    return {
        groceryCards,
        teenCards,
        unrecordedGroceryCount,
        unrecordedTeenCount,
        totalValue,
    };
}

function formatGiftCardStoreList(cards: HolidayGiftCardSummary[], unrecordedCount: number, defaultAmount: number): string {
    const parts = cards.map(formatHolidayGiftCardLabel);
    if (unrecordedCount > 0) parts.push(`${unrecordedCount} unrecorded ($${defaultAmount})`);
    return parts.join('; ');
}

const reportRowCache = new WeakMap<
    HolidayRegistration,
    { dateKey: string; vm: ReportRowViewModel }
>();

function getReportRowViewModel(reg: HolidayRegistration, todayIso: string): ReportRowViewModel {
    const cached = reportRowCache.get(reg);
    if (cached && cached.dateKey === todayIso) {
        return cached.vm;
    }

    const isCheckedIn = reg.status === 'checked_in';
    const isWaitlisted = reg.status === 'waitlisted';
    const children = reg.children || [];
    const allocationDate = holidayAllocationDate(reg, todayIso);
    const suspicion = analyzeHolidayChildrenSuspicion(children);
    const displayTeenCards = isWaitlisted
        ? 0
        : isCheckedIn
            ? reg.teenCards
            : Math.max(reg.teenCards || 0, calculateRecommendedCards(children, todayIso).teenCards);

    const checkedInTimeLabel = formatTimeInPacific(reg.checkedInAt);
    const groceryCardLabels: string[] = [];
    const teenCardLabels: string[] = [];
    if (isCheckedIn) {
        for (const card of reg.giftCards ?? []) {
            const label = formatHolidayGiftCardLabel(card);
            if (card.kind === 'grocery') groceryCardLabels.push(label);
            else teenCardLabels.push(label);
        }
    }

    const vm: ReportRowViewModel = {
        registration: reg,
        isCheckedIn,
        displayTeenCards,
        checkedInTimeLabel,
        suspicion,
        childrenDisplay: children.map((c, idx) => ({
            key: c.id || String(idx),
            name: c.name,
            age: resolveHolidayChildAge(c, allocationDate),
            isFlagged: suspicion.flaggedChildIndices.has(idx),
        })),
        groceryCardLabels,
        teenCardLabels,
    };

    reportRowCache.set(reg, { dateKey: todayIso, vm });
    return vm;
}

const HolidayReportRow = memo(function HolidayReportRow({ vm }: { vm: ReportRowViewModel }) {
    const {
        registration: reg,
        isCheckedIn,
        displayTeenCards,
        checkedInTimeLabel,
        suspicion,
        childrenDisplay,
        groceryCardLabels,
        teenCardLabels,
    } = vm;

    return (
        <tr
            className={`flex flex-col gap-2.5 rounded-2xl border p-4 shadow-2xs transition-colors lg:table-row lg:rounded-none lg:border-0 lg:p-0 lg:shadow-none lg:align-top ${
                isCheckedIn
                    ? 'bg-emerald-50/40 border-emerald-200/80 lg:bg-emerald-50/20'
                    : suspicion.isSuspicious
                        ? 'bg-white border-amber-300 lg:hover:bg-slate-50/80'
                        : 'bg-white border-slate-200 lg:hover:bg-slate-50/80'
            }`}
        >
            <td className="block lg:table-cell lg:py-3 lg:px-4 min-w-0 space-y-1">
                <div className="font-bold text-slate-900 wrap-break-word">{reg.parentName}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 lg:block">
                    <div className="text-slate-700 wrap-break-word">{reg.city}</div>
                    <div className="text-slate-500 text-[11px]">{reg.phone}</div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md">
                    <Clock className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                    <span>{reg.timeSlot}</span>
                </span>
            </td>
            <td className="block lg:table-cell lg:py-3 lg:px-4 text-xs min-w-0">
                <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                        {childrenDisplay.map((c) => (
                            <span
                                key={c.key}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                    c.isFlagged
                                        ? 'bg-amber-50 text-amber-950 border-amber-300'
                                        : 'bg-purple-50 text-purple-900 border-purple-200'
                                }`}
                            >
                                {c.isFlagged && (
                                    <AlertTriangle
                                        className="w-3 h-3 text-amber-600 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                                <span>{c.name}</span>
                                <span
                                    className={`font-bold ${
                                        c.isFlagged ? 'text-amber-700' : 'text-purple-600'
                                    }`}
                                >
                                    ({c.age}y)
                                </span>
                            </span>
                        ))}
                    </div>
                    {suspicion.isSuspicious && (
                        <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2 py-1 text-[11px] leading-snug text-amber-950 space-y-0.5 wrap-break-word">
                            {suspicion.reasons.map((reason, rIdx) => (
                                <div key={rIdx} className="flex items-start gap-1">
                                    <AlertTriangle
                                        className="w-3 h-3 text-amber-600 shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <span>{reason.message}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    {reg.notes && (
                        <div className="rounded-md border border-slate-200/80 bg-slate-50 px-2 py-1 text-[11px] leading-snug text-slate-700 wrap-break-word">
                            <span className="font-semibold text-slate-500">Note: </span>
                            {reg.notes}
                        </div>
                    )}
                </div>
            </td>
            <td className="block lg:table-cell lg:py-3 lg:px-3 text-xs">
                <div className="flex flex-wrap lg:flex-col items-start gap-1">
                    {isCheckedIn && reg.groceryCards === 0 && displayTeenCards === 0 ? (
                        <span className="inline-block bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded text-[11px]">
                            No GC
                        </span>
                    ) : (
                        <>
                            {(reg.groceryCards > 0 || !isCheckedIn) && (
                                <span className="inline-block bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                    {reg.groceryCards} Grocery
                                </span>
                            )}
                            {groceryCardLabels.map((label, idx) => (
                                <span key={`g-${idx}`} className="inline-block bg-emerald-50 text-emerald-900 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px] font-medium">
                                    {label}
                                </span>
                            ))}
                            {displayTeenCards > 0 && (
                                <span className="inline-block bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                    {displayTeenCards} Teen
                                </span>
                            )}
                            {teenCardLabels.map((label, idx) => (
                                <span key={`t-${idx}`} className="inline-block bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.5 rounded text-[10px] font-medium">
                                    {label}
                                </span>
                            ))}
                        </>
                    )}
                </div>
            </td>
            <td className="block lg:table-cell lg:py-3 lg:px-4 text-xs pt-2 border-t border-slate-100 lg:pt-3 lg:border-0">
                <div className="flex items-center justify-between lg:flex-col lg:items-start gap-1">
                    {isCheckedIn ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold text-xs px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                            <span>Checked In</span>
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 font-semibold text-xs px-2.5 py-0.5 rounded-full">
                            Registered
                        </span>
                    )}
                    {checkedInTimeLabel && (
                        <div className="text-[11px] text-slate-500">
                            {checkedInTimeLabel}
                            <span className="text-[10px] text-slate-400">
                                {' '}by {reg.checkedInBy || 'Staff'}
                            </span>
                        </div>
                    )}
                </div>
            </td>
        </tr>
    );
});

const CITY_COLORS = [
    '#10B981', // Emerald
    '#3B82F6', // Blue
    '#8B5CF6', // Purple
    '#F59E0B', // Amber
    '#EC4899', // Pink
    '#06B6D4', // Cyan
    '#6B7280', // Gray
];

const HOUSING_LABELS: Record<string, string> = {
    house_apartment: 'House / Apartment',
    vehicle_rv_camper: 'Vehicle / RV / Camper',
    temp_shelter_motel: 'Temporary Shelter / Motel',
    outside: 'Outside / Unhoused',
};

const INCOME_LABELS: Record<string, string> = {
    '0_40k': '$0 – $40,000',
    '41_65k': '$41,000 – $65,000',
    '66_90k': '$66,000 – $90,000',
    'over_90k': 'Over $90,000',
};

export function HolidayReport() {
    const searchInputId = useId();
    const {
        registrations,
        isLoaded,
        loadFailed,
        ensureLoaded,
        loadFromSupabase,
        selectedSlotFilter,
        searchQuery,
        statusFilter,
        setSelectedSlotFilter,
        setSearchQuery,
        setStatusFilter,
    } = useHolidayStore(
        useShallow((s) => ({
            registrations: s.registrations,
            isLoaded: s.isLoaded,
            loadFailed: s.loadFailed,
            ensureLoaded: s.ensureLoaded,
            loadFromSupabase: s.loadFromSupabase,
            selectedSlotFilter: s.selectedSlotFilter,
            searchQuery: s.searchQuery,
            statusFilter: s.statusFilter,
            setSelectedSlotFilter: s.setSelectedSlotFilter,
            setSearchQuery: s.setSearchQuery,
            setStatusFilter: s.setStatusFilter,
        }))
    );

    const deferredSearchQuery = useDeferredValue(searchQuery);
    const todayIso = usePacificServiceDate();

    useEffect(() => {
        void ensureLoaded();
    }, [ensureLoaded]);

    const metrics = useMemo(() => selectHolidayMetrics(registrations, todayIso), [registrations, todayIso]);
    const slotCounts = useMemo(() => selectSlotCounts(registrations), [registrations]);
    const scheduledFamilies = HOLIDAY_TIME_SLOTS.reduce((total, slot) => total + (slotCounts[slot.id] || 0), 0);
    const filteredViewModels = useMemo(() => {
        const filtered = selectFilteredHolidayRegistrations(
            registrations,
            deferredSearchQuery,
            selectedSlotFilter,
            statusFilter
        );
        return filtered.map((reg) => getReportRowViewModel(reg, todayIso));
    }, [registrations, deferredSearchQuery, selectedSlotFilter, statusFilter, todayIso]);

    // Age Groups Chart Data
    const ageGroupData = useMemo(() => {
        return [
            { group: 'Infants (0-1)', count: metrics.infantsCount, checkedIn: metrics.checkedInInfantsCount ?? 0, fill: '#10B981' },
            { group: 'Toddlers (2-4)', count: metrics.toddlersCount, checkedIn: metrics.checkedInToddlersCount ?? 0, fill: '#059669' },
            { group: 'Children (5-12)', count: metrics.childrenCount, checkedIn: metrics.checkedInChildrenCount ?? 0, fill: '#3B82F6' },
            { group: 'Teen 13', count: metrics.teen13Count, checkedIn: metrics.checkedInTeen13Count ?? 0, fill: '#6366F1' },
            { group: 'Teen 14', count: metrics.teen14Count, checkedIn: metrics.checkedInTeen14Count ?? 0, fill: '#8B5CF6' },
            { group: 'Teen 15', count: metrics.teen15Count, checkedIn: metrics.checkedInTeen15Count ?? 0, fill: '#A855F7' },
            { group: 'Teens 16-18', count: metrics.teen16To18Count, checkedIn: metrics.checkedInTeen16To18Count ?? 0, fill: '#EC4899' },
        ];
    }, [metrics]);

    // City Breakdown Data
    const cityData = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const reg of registrations) {
            if (reg.status === 'cancelled' || reg.status === 'waitlisted') continue;
            const city = reg.city?.trim() || 'Other';
            counts[city] = (counts[city] || 0) + 1;
        }
        return Object.entries(counts)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value);
    }, [registrations]);

    // Housing Status Breakdown
    const housingData = useMemo(() => {
        const counts: Record<string, number> = {
            house_apartment: 0,
            vehicle_rv_camper: 0,
            temp_shelter_motel: 0,
            outside: 0,
        };
        for (const reg of registrations) {
            if (reg.status === 'cancelled' || reg.status === 'waitlisted') continue;
            const key = reg.housingStatus || 'house_apartment';
            counts[key] = (counts[key] || 0) + 1;
        }
        return counts;
    }, [registrations]);

    // Income Range Breakdown
    const incomeData = useMemo(() => {
        const counts: Record<string, number> = {
            '0_40k': 0,
            '41_65k': 0,
            '66_90k': 0,
            'over_90k': 0,
        };
        for (const reg of registrations) {
            if (reg.status === 'cancelled' || reg.status === 'waitlisted') continue;
            const key = reg.incomeRange || '0_40k';
            counts[key] = (counts[key] || 0) + 1;
        }
        return counts;
    }, [registrations]);

    const giftCardSummary = useMemo(() => {
        const families: GiftCardFamilyRow[] = [];
        const storeTotalsMap = new Map<string, GiftCardStoreTotal>();
        let totalCards = 0;
        let totalDollars = 0;

        for (const reg of registrations) {
            if (reg.status !== 'checked_in') continue;
            const summary = summarizeRegistrationGiftCards(reg);
            const cardCount = summary.groceryCards.length
                + summary.teenCards.length
                + summary.unrecordedGroceryCount
                + summary.unrecordedTeenCount;
            if (cardCount === 0) continue;

            totalCards += cardCount;
            totalDollars += summary.totalValue;

            for (const card of [...summary.groceryCards, ...summary.teenCards]) {
                const key = card.brand === 'custom'
                    ? `custom:${(card.brandName || 'other').trim().toLowerCase()}`
                    : (card.brand ?? 'unspecified');
                const label = card.brand === 'custom'
                    ? (card.brandName || HOLIDAY_CARD_BRAND_NAMES.custom)
                    : card.brand
                        ? HOLIDAY_CARD_BRAND_NAMES[card.brand]
                        : 'Store not specified';
                const existing = storeTotalsMap.get(key);
                if (existing) {
                    existing.count += 1;
                    existing.totalAmount += card.amount;
                } else {
                    storeTotalsMap.set(key, {
                        key,
                        brand: card.brand,
                        label,
                        count: 1,
                        totalAmount: card.amount,
                    });
                }
            }

            const unrecordedCount = summary.unrecordedGroceryCount + summary.unrecordedTeenCount;
            if (unrecordedCount > 0) {
                const unrecordedAmount = summary.unrecordedGroceryCount * HOLIDAY_CARD_OPTIONS.grocery.amount
                    + summary.unrecordedTeenCount * HOLIDAY_CARD_OPTIONS.teen.amount;
                const existing = storeTotalsMap.get('unrecorded');
                if (existing) {
                    existing.count += unrecordedCount;
                    existing.totalAmount += unrecordedAmount;
                } else {
                    storeTotalsMap.set('unrecorded', {
                        key: 'unrecorded',
                        brand: null,
                        label: 'Unrecorded',
                        count: unrecordedCount,
                        totalAmount: unrecordedAmount,
                    });
                }
            }

            families.push({
                id: reg.id,
                parentName: reg.parentName,
                city: reg.city,
                groceryCards: summary.groceryCards,
                teenCards: summary.teenCards,
                unrecordedGroceryCount: summary.unrecordedGroceryCount,
                unrecordedTeenCount: summary.unrecordedTeenCount,
                totalValue: summary.totalValue,
            });
        }

        families.sort((a, b) => a.parentName.localeCompare(b.parentName));
        const storeTotals = Array.from(storeTotalsMap.values()).sort(
            (a, b) => b.count - a.count || a.label.localeCompare(b.label)
        );
        return { families, storeTotals, totalCards, totalDollars };
    }, [registrations]);

    const checkInRate = useMemo(() => {
        if (metrics.totalRegistrations === 0) return 0;
        return Math.round((metrics.checkedInCount / metrics.totalRegistrations) * 100);
    }, [metrics]);

    const handleExportCSV = () => {
        if (registrations.length === 0) {
            toast.error('No registration records available to export');
            return;
        }

        const headers = [
            'Parent / Guardian Name',
            'Phone',
            'City of Residence',
            'Housing Status',
            'Annual Family Income',
            'Time Slot',
            'Infants (0-1)',
            'Toddlers (2-4)',
            'Children (5-12)',
            'Teen 13',
            'Teen 14',
            'Teen 15',
            'Teens 16-18',
            'Total Children',
            'Boy',
            'Girl',
            'Prefer Not to Say',
            'Grocery Cards',
            'Teen Gift Cards',
            'Status',
            'Checked-In Date & Time',
            'Checked-In Staff',
            'Notes',
            'Estimated Gifts (Toys + Teen Cards)',
            'Estimated Toys (All Ages)',
            'Teen Cards Handed Out',
            'Grocery Cards Handed Out',
            'Grocery Card Stores',
            'Teen Card Stores',
            'Gift Card Total ($)',
        ];

        const rows = registrations.map((r) => {
            const allocationDate = holidayAllocationDate(r, todayIso);
            const children = r.children || [];
            let infants = 0;
            let toddlers = 0;
            let childCount = 0;
            let t13 = 0;
            let t14 = 0;
            let t15 = 0;
            let t16_18 = 0;

            for (const c of children) {
                switch (resolveHolidayChildAgeGroup(c, allocationDate)) {
                    case 'infant': infants++; break;
                    case 'toddler': toddlers++; break;
                    case 'child': childCount++; break;
                    case 'teen_13': t13++; break;
                    case 'teen_14': t14++; break;
                    case 'teen_15': t15++; break;
                    case 'teen_16_18': t16_18++; break;
                }
            }

            const isCheckedIn = r.status === 'checked_in';
            const isWaitlisted = r.status === 'waitlisted';
            const effectiveGroceryCards = isWaitlisted ? 0 : r.groceryCards || 0;
            const effectiveTeenCards = isWaitlisted
                ? 0
                : isCheckedIn
                    ? r.teenCards || 0
                    : Math.max(r.teenCards || 0, calculateRecommendedCards(children, todayIso).teenCards);
            const toysHandedOut = isCheckedIn ? holidayToyCount(r, todayIso) : 0;
            const teenCardsHandedOut = isCheckedIn ? r.teenCards || 0 : 0;
            const groceryCardsHandedOut = isCheckedIn ? r.groceryCards || 0 : 0;
            const gcSummary = isCheckedIn ? summarizeRegistrationGiftCards(r) : null;
            const groceryCardStores = gcSummary
                ? formatGiftCardStoreList(
                    gcSummary.groceryCards,
                    gcSummary.unrecordedGroceryCount,
                    HOLIDAY_CARD_OPTIONS.grocery.amount
                )
                : '';
            const teenCardStores = gcSummary
                ? formatGiftCardStoreList(
                    gcSummary.teenCards,
                    gcSummary.unrecordedTeenCount,
                    HOLIDAY_CARD_OPTIONS.teen.amount
                )
                : '';
            const giftCardTotal = gcSummary ? gcSummary.totalValue : 0;
            let boyCount = 0;
            let girlCount = 0;
            let preferNotToSayCount = 0;

            for (const child of children) {
                const normalizedGender = (child.gender || '').trim().toLowerCase();
                if (normalizedGender === 'boy') boyCount++;
                else if (normalizedGender === 'girl') girlCount++;
                else if (normalizedGender === 'prefer_not_to_say') preferNotToSayCount++;
            }

            return [
                r.parentName,
                r.phone,
                r.city,
                HOUSING_LABELS[r.housingStatus] || r.housingStatus,
                INCOME_LABELS[r.incomeRange] || r.incomeRange,
                r.timeSlot,
                infants,
                toddlers,
                childCount,
                t13,
                t14,
                t15,
                t16_18,
                children.length,
                boyCount,
                girlCount,
                preferNotToSayCount,
                effectiveGroceryCards,
                effectiveTeenCards,
                r.status,
                formatTimeInPacific(r.checkedInAt, { dateStyle: 'short', timeStyle: 'medium' }),
                r.checkedInBy,
                r.notes,
                toysHandedOut + teenCardsHandedOut,
                toysHandedOut,
                teenCardsHandedOut,
                groceryCardsHandedOut,
                groceryCardStores,
                teenCardStores,
                giftCardTotal,
            ].map(csvCell).join(',');
        });

        const csvContent = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute(
            'download',
            `hopes_corner_holiday_toy_distribution_report_${todayIso}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Holiday distribution report CSV exported');
    };

    if (!isLoaded) {
        return loadFailed ? (
            <div role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-950">
                Could not load the holiday report. Check your staff access and connection.
                <button type="button" className="ml-3 underline" onClick={() => void loadFromSupabase()}>Retry</button>
            </div>
        ) : <p role="status">Loading holiday report…</p>;
    }

    return (
        <div data-testid="holiday-report-section" className="space-y-8">
            {loadFailed && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-950">
                Refresh failed. These totals may be out of date.
            </p>}
            {/* Header Hub */}
            <div className="bg-gradient-to-r from-pink-900 via-purple-900 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 bg-pink-500/20 text-pink-300 border border-pink-400/30 px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                        <Gift className="w-3.5 h-3.5" />
                        <span>Annual Holiday Toy &amp; Gift Distribution</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Holiday Program Executive Report</h2>
                    <p className="text-pink-200 text-xs sm:text-sm max-w-2xl leading-relaxed">
                        Comprehensive community distribution metrics, child age demographics, geographical breakdown, and family check-in attendance.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-2 bg-white text-slate-900 hover:bg-slate-100 text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl shadow-md transition-all active:scale-95"
                    >
                        <Download className="w-4 h-4 text-pink-600" />
                        <span>Export CSV Report</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => void loadFromSupabase()}
                        className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl transition-all"
                        title="Refresh data"
                    >
                        <RotateCcw className="w-4 h-4" />
                        <span className="hidden sm:inline">Refresh</span>
                    </button>
                </div>
            </div>

            {/* Event-Day Gifts Handed Out Summary */}
            {(() => {
                const giftsOut = metrics.giftsHandedOutCount ?? 0;
                const toysOut = metrics.toysHandedOutCount ?? 0;
                const teenCardsOut = metrics.checkedInTeenCardsCount ?? 0;
                const groceryCardsOut = metrics.checkedInGroceryCardsCount ?? 0;
                const giftFulfillmentRate =
                    metrics.totalGiftsCount > 0
                        ? Math.round((giftsOut / metrics.totalGiftsCount) * 100)
                        : 0;

                return (
                    <div
                        data-testid="report-gifts-handed-out-summary"
                        className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 shadow-sm space-y-4"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                    <Gift className="w-5 h-5" aria-hidden="true" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black uppercase tracking-wider text-emerald-950">
                                        Event-Day Gifts Handed Out
                                    </h3>
                                    <p className="text-xs text-emerald-800/90">
                                        Estimated from check-ins. Gifts include toys and teen cards. Grocery cards are separate.
                                    </p>
                                </div>
                            </div>
                            <div className="text-left sm:text-right">
                                <span className="text-2xl font-black text-emerald-950">
                                    {giftsOut}
                                </span>
                                <span className="text-sm font-bold text-emerald-700">
                                    {' '}/ {metrics.totalGiftsCount} ({giftFulfillmentRate}%)
                                </span>
                            </div>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-emerald-200/80 overflow-hidden">
                            <div
                                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                                style={{ width: `${giftFulfillmentRate}%` }}
                            />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="bg-white rounded-xl border border-emerald-200/80 p-3">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                    Total Gifts Handed Out
                                </span>
                                <span className="text-xl font-black text-emerald-950 mt-0.5 block">
                                    {giftsOut}
                                </span>
                                <span className="text-[11px] font-semibold text-emerald-700">
                                    Across {metrics.checkedInCount} checked-in families
                                </span>
                            </div>
                            <div className="bg-white rounded-xl border border-emerald-200/80 p-3">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                    Toys Handed Out (All Ages)
                                </span>
                                <span className="text-xl font-black text-purple-900 mt-0.5 block">
                                    {toysOut}
                                </span>
                                <span className="text-[11px] font-semibold text-purple-700">
                                    Based on shopper lists
                                </span>
                            </div>
                            <div className="bg-white rounded-xl border border-emerald-200/80 p-3">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                    Teen Gift Cards Handed Out
                                </span>
                                <span className="text-xl font-black text-amber-900 mt-0.5 block">
                                    {teenCardsOut}
                                </span>
                                <span className="text-[11px] font-semibold text-amber-700">
                                    Of {metrics.teenCardsCount} allocated (ages 14–18)
                                </span>
                            </div>
                            <div className="bg-white rounded-xl border border-emerald-200/80 p-3">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                    Grocery Cards Handed Out
                                </span>
                                <span className="text-xl font-black text-emerald-900 mt-0.5 block">
                                    {groceryCardsOut}
                                </span>
                                <span className="text-[11px] font-semibold text-emerald-700">
                                    Of {metrics.groceryCardsCount} allocated
                                </span>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Core Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Registered Families
                    </span>
                    <div className="text-2xl font-black text-slate-900 mt-1">
                        {metrics.totalRegistrations}
                    </div>
                    <span className="text-xs text-emerald-600 font-semibold">
                        {metrics.checkedInCount} Checked In ({metrics.pendingCount} Pending)
                    </span>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Total Children (0-18)
                    </span>
                    <div className="text-2xl font-black text-purple-900 mt-1">
                        {metrics.totalChildrenCount}
                    </div>
                    <span className="text-xs text-purple-600 font-semibold">
                        {metrics.teen14PlusCount} Teens (14–18)
                    </span>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Grocery Cards
                    </span>
                    <div className="text-2xl font-black text-emerald-900 mt-1">
                        {metrics.groceryCardsCount}
                    </div>
                    <span className="text-xs text-emerald-700 font-semibold">
                        {metrics.checkedInGroceryCardsCount ?? 0} Handed Out
                    </span>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Teen Gift Cards
                    </span>
                    <div className="text-2xl font-black text-amber-900 mt-1">
                        {metrics.teenCardsCount}
                    </div>
                    <span className="text-xs text-amber-700 font-semibold">
                        {metrics.checkedInTeenCardsCount ?? 0} Handed Out
                    </span>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Attendance Rate
                    </span>
                    <div className="text-2xl font-black text-blue-900 mt-1">
                        {checkInRate}%
                    </div>
                    <span className="text-xs text-blue-700 font-semibold">Check-in Fulfillment</span>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Slot Capacity
                    </span>
                    <div className="text-2xl font-black text-indigo-900 mt-1">
                        {scheduledFamilies} / {HOLIDAY_TIME_SLOTS.length * MAX_PARENTS_PER_HOLIDAY_SLOT}
                    </div>
                    <span className="text-xs text-indigo-700 font-semibold">Across 15 Time Windows</span>
                </div>
            </div>

            {/* Gift Card Distribution by Store & Family */}
            <div
                data-testid="holiday-report-gift-cards-section"
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-4 p-6"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Gift Card Distribution by Store &amp; Family</h3>
                        <p className="text-xs text-slate-500">
                            Checked-in families and the gift cards they received. Ticket numbers and card serials are omitted.
                        </p>
                    </div>
                    <div className="text-left sm:text-right">
                        <span className="text-lg font-black text-emerald-900">
                            ${giftCardSummary.totalDollars.toLocaleString()}
                        </span>
                        <span className="block text-[11px] font-semibold text-slate-500">
                            {giftCardSummary.totalCards} cards across {giftCardSummary.families.length} families
                        </span>
                    </div>
                </div>

                {giftCardSummary.storeTotals.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {giftCardSummary.storeTotals.map((store) => (
                            <div
                                key={store.key}
                                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                            >
                                {store.brand && <HolidayCardBrandLogo brand={store.brand} className="size-5 shrink-0" />}
                                <span className="font-bold text-slate-900">{store.label}</span>
                                <span className="text-slate-600">
                                    {store.count} · ${store.totalAmount.toLocaleString()}
                                </span>
                            </div>
                        ))}
                    </div>
                )}

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full lg:table-fixed text-left text-sm block lg:table">
                        <thead className="hidden lg:table-header-group bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                            <tr>
                                <th scope="col" className="py-3 px-4 w-56">Family</th>
                                <th scope="col" className="py-3 px-4">Grocery Cards</th>
                                <th scope="col" className="py-3 px-4">Teen Gift Cards</th>
                                <th scope="col" className="py-3 px-4 w-28 text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 block lg:table-row-group">
                            {giftCardSummary.families.length === 0 ? (
                                <tr className="block lg:table-row">
                                    <td colSpan={4} className="block lg:table-cell py-8 text-center text-slate-400 text-xs">
                                        No gift cards handed out yet.
                                    </td>
                                </tr>
                            ) : (
                                giftCardSummary.families.map((family) => (
                                    <tr key={family.id} className="flex flex-col gap-2 p-4 lg:table-row lg:p-0 lg:align-top">
                                        <td className="block lg:table-cell lg:py-3 lg:px-4 min-w-0">
                                            <div className="font-bold text-slate-900 wrap-break-word">{family.parentName}</div>
                                            <div className="text-xs text-slate-500">{family.city}</div>
                                        </td>
                                        <td className="block lg:table-cell lg:py-3 lg:px-4 text-xs">
                                            <div className="flex flex-wrap gap-1.5">
                                                {family.groceryCards.map((card, idx) => (
                                                    <span
                                                        key={`g-${idx}`}
                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-950"
                                                    >
                                                        {card.brand && <HolidayCardBrandLogo brand={card.brand} className="size-4 shrink-0" />}
                                                        <span>{formatHolidayGiftCardLabel(card)}</span>
                                                    </span>
                                                ))}
                                                {family.unrecordedGroceryCount > 0 && (
                                                    <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 font-medium text-slate-700">
                                                        {family.unrecordedGroceryCount} unrecorded (${HOLIDAY_CARD_OPTIONS.grocery.amount})
                                                    </span>
                                                )}
                                                {family.groceryCards.length === 0 && family.unrecordedGroceryCount === 0 && (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="block lg:table-cell lg:py-3 lg:px-4 text-xs">
                                            <div className="flex flex-wrap gap-1.5">
                                                {family.teenCards.map((card, idx) => (
                                                    <span
                                                        key={`t-${idx}`}
                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-amber-950"
                                                    >
                                                        {card.brand && <HolidayCardBrandLogo brand={card.brand} className="size-4 shrink-0" />}
                                                        <span>{formatHolidayGiftCardLabel(card)}</span>
                                                    </span>
                                                ))}
                                                {family.unrecordedTeenCount > 0 && (
                                                    <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 font-medium text-slate-700">
                                                        {family.unrecordedTeenCount} unrecorded (${HOLIDAY_CARD_OPTIONS.teen.amount})
                                                    </span>
                                                )}
                                                {family.teenCards.length === 0 && family.unrecordedTeenCount === 0 && (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="block lg:table-cell lg:py-3 lg:px-4 text-sm font-bold text-slate-900 lg:text-right">
                                            ${family.totalValue.toLocaleString()}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Charts & Analytics Section */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Age Group Breakdown */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Child Age Group Demographics</h3>
                        <p className="text-xs text-slate-500">Distribution of registered dependent children by gift tier</p>
                    </div>

                    <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={ageGroupData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis
                                    dataKey="group"
                                    tick={{ fontSize: 10, fill: '#64748B' }}
                                    interval={0}
                                    angle={-20}
                                    textAnchor="end"
                                />
                                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                                <Tooltip
                                    formatter={(value: any, name: any) => [
                                        `${value} Children`,
                                        name === 'checkedIn' ? 'Checked In' : 'Registered',
                                    ]}
                                    contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0' }}
                                />
                                <Legend
                                    formatter={(value) => (value === 'checkedIn' ? 'Checked In' : 'Registered')}
                                    wrapperStyle={{ fontSize: '11px' }}
                                />
                                <Bar dataKey="count" name="count" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                                <Bar dataKey="checkedIn" name="checkedIn" fill="#10B981" radius={[6, 6, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* City of Residence Breakdown */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Geographical Distribution</h3>
                        <p className="text-xs text-slate-500">Participating families by Bay Area city of residence</p>
                    </div>

                    {cityData.length === 0 ? (
                        <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
                            No geographic data available
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 h-64">
                            <div className="h-full w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={cityData}
                                            dataKey="value"
                                            nameKey="name"
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={45}
                                            outerRadius={75}
                                            paddingAngle={3}
                                        >
                                            {cityData.map((_, index) => (
                                                <Cell
                                                    key={`cell-${index}`}
                                                    fill={CITY_COLORS[index % CITY_COLORS.length]}
                                                />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            formatter={(value: any) => [`${value} Families`, 'Registered']}
                                            contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0' }}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>

                            <div className="space-y-1.5 overflow-y-auto max-h-56 pr-2 text-xs">
                                {cityData.map((c, i) => (
                                    <div key={c.name} className="flex items-center justify-between py-1 border-b border-slate-100">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="w-2.5 h-2.5 rounded-full"
                                                style={{ backgroundColor: CITY_COLORS[i % CITY_COLORS.length] }}
                                            />
                                            <span className="font-medium text-slate-700">{c.name}</span>
                                        </div>
                                        <span className="font-bold text-slate-900">{c.value}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Housing Status Breakdown */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Housing Status Overview</h3>
                        <p className="text-xs text-slate-500">Living situations of registered families</p>
                    </div>

                    <div className="space-y-3 pt-2">
                        {Object.entries(housingData).map(([key, count]) => {
                            const pct = metrics.totalRegistrations > 0
                                ? Math.round((count / metrics.totalRegistrations) * 100)
                                : 0;
                            return (
                                <div key={key} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-semibold text-slate-700">
                                            {HOUSING_LABELS[key] || key}
                                        </span>
                                        <span className="text-slate-500 font-bold">
                                            {count} ({pct}%)
                                        </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                            className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Income Range Breakdown */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Annual Family Income Levels</h3>
                        <p className="text-xs text-slate-500">Self-reported annual family income brackets</p>
                    </div>

                    <div className="space-y-3 pt-2">
                        {Object.entries(incomeData).map(([key, count]) => {
                            const pct = metrics.totalRegistrations > 0
                                ? Math.round((count / metrics.totalRegistrations) * 100)
                                : 0;
                            return (
                                <div key={key} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-semibold text-slate-700">
                                            {INCOME_LABELS[key] || key}
                                        </span>
                                        <span className="text-slate-500 font-bold">
                                            {count} ({pct}%)
                                        </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                            className="h-full bg-purple-600 rounded-full transition-all duration-500"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Time Slot Fulfillment */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Arrival Time Slot Capacities</h3>
                        <p className="text-xs text-slate-500">Booked capacity across 20-minute distribution windows</p>
                    </div>
                    {selectedSlotFilter && (
                        <button
                            type="button"
                            onClick={() => setSelectedSlotFilter(null)}
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                            Clear Slot Filter
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                    {HOLIDAY_TIME_SLOTS.map((s) => {
                        const count = slotCounts[s.id] || 0;
                        const isSelected = selectedSlotFilter === s.id;
                        const isFull = count >= MAX_PARENTS_PER_HOLIDAY_SLOT;

                        return (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => setSelectedSlotFilter(isSelected ? null : s.id)}
                                className={`p-3 rounded-xl border text-left transition-all ${isSelected
                                    ? 'border-emerald-600 bg-emerald-50/80 shadow-xs'
                                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                                    }`}
                            >
                                <div className="flex items-center justify-between text-xs mb-1.5">
                                    <span className="font-bold text-slate-800">{s.label}</span>
                                    <span
                                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${isFull
                                            ? 'bg-rose-100 text-rose-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                            }`}
                                    >
                                        {count}/{MAX_PARENTS_PER_HOLIDAY_SLOT}
                                    </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                        className={`h-full rounded-full ${isFull ? 'bg-rose-500' : 'bg-emerald-600'}`}
                                        style={{ width: `${Math.min(100, (count / MAX_PARENTS_PER_HOLIDAY_SLOT) * 100)}%` }}
                                    />
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Registered Families Roster Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-4 p-6">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Family Distribution Roster</h3>
                        <p className="text-xs text-slate-500">Detailed list of registered participants and status</p>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="relative flex-1 sm:w-72">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <label htmlFor={searchInputId} className="sr-only">
                                Search roster by parent, child, or city
                            </label>
                            <input
                                id={searchInputId}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by parent, child, city..."
                                className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                            {(['all', 'registered', 'checked_in'] as const).map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-all ${statusFilter === st
                                        ? 'bg-white text-slate-900 shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                >
                                    {st === 'all' ? 'All' : st === 'registered' ? 'Waiting' : 'Checked In'}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full lg:table-fixed text-left text-sm block lg:table">
                        <thead className="hidden lg:table-header-group sticky top-0 z-10 bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                            <tr>
                                <th scope="col" className="py-3 px-4 w-56">Family &amp; Contact</th>
                                <th scope="col" className="py-3 px-4">Registered Children &amp; Notes</th>
                                <th scope="col" className="py-3 px-3 w-40">Gift Cards</th>
                                <th scope="col" className="py-3 px-4 w-44">Status &amp; Check-In</th>
                            </tr>
                        </thead>
                        <tbody className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 bg-slate-50/60 lg:bg-white lg:p-0 lg:table-row-group lg:divide-y lg:divide-slate-100">
                            {filteredViewModels.length === 0 ? (
                                <tr className="col-span-full block lg:table-row">
                                    <td colSpan={4} className="block lg:table-cell py-12 text-center text-slate-400 text-xs">
                                        No registration records match your filter criteria.
                                    </td>
                                </tr>
                            ) : (
                                filteredViewModels.map((vm) => (
                                    <HolidayReportRow key={vm.registration.id} vm={vm} />
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
