'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
    Bike,
    Download,
    Filter,
    Info,
    Lightbulb,
    ShowerHead,
} from 'lucide-react';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { getMonthlySummaryDatasets, type MonthlySummaryRow } from '@/lib/utils/dashboardReportCache';
import { formatDonationCurrency } from '@/lib/utils/donationUtils';
import { csvCell } from '@/lib/utils/csv';
import { useShallow } from 'zustand/react/shallow';

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

interface MealColumnDefinition {
    key: string;
    label: string;
    description: string | null;
    align: 'left' | 'right';
    headerBg: string;
    cellBg: string;
    totalCellBg: string;
    bodyClass?: string;
    totalBodyClass?: string;
    isNumeric: boolean;
    isCurrency?: boolean;
}

const MEAL_COLUMN_DEFINITIONS: MealColumnDefinition[] = [
    {
        key: 'month',
        label: 'Month',
        description: null,
        align: 'left',
        headerBg: 'bg-slate-50',
        cellBg: 'bg-white',
        totalCellBg: 'bg-slate-100',
        bodyClass: 'font-medium text-slate-900',
        totalBodyClass: 'font-bold text-slate-900',
        isNumeric: false,
    },
    {
        key: 'mondayMeals',
        label: 'Monday',
        description: 'Hot guest meals served during the Monday dining service.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'wednesdayMeals',
        label: 'Wednesday',
        description: 'Hot guest meals served during the Wednesday meal service.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'saturdayMeals',
        label: 'Saturday',
        description: 'Saturday hot meals for in-person buffet service.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'fridayMeals',
        label: 'Friday',
        description: 'Friday coffee and breakfast meals served to guests.',
        align: 'right',
        headerBg: 'bg-blue-50',
        cellBg: 'bg-blue-50/50',
        totalCellBg: 'bg-blue-50',
        isNumeric: true,
    },
    {
        key: 'uniqueGuests',
        label: 'Unique Guests',
        description: 'Number of unique guests who received meals this month.',
        align: 'right',
        headerBg: 'bg-emerald-50',
        cellBg: 'bg-emerald-50/50',
        totalCellBg: 'bg-emerald-50',
        isNumeric: true,
    },
    {
        key: 'newGuests',
        label: 'New Guests',
        description: 'Number of guests who received their first meal ever this month.',
        align: 'right',
        headerBg: 'bg-sky-50',
        cellBg: 'bg-sky-50/50',
        totalCellBg: 'bg-sky-50',
        isNumeric: true,
    },
    {
        key: 'proxyPickups',
        label: 'Proxy Pickups',
        description: 'Meals picked up by a different guest on behalf of the intended guest.',
        align: 'right',
        headerBg: 'bg-amber-50',
        cellBg: 'bg-amber-50/50',
        totalCellBg: 'bg-amber-50',
        isNumeric: true,
    },
    {
        key: 'onsiteHotMeals',
        label: 'Onsite Hot Meals',
        description: 'Guest meals served onsite (Mon/Wed/Fri/Sat) plus extra meals.',
        align: 'right',
        headerBg: 'bg-white',
        cellBg: 'bg-white',
        totalCellBg: 'bg-slate-50',
        totalBodyClass: 'font-bold text-slate-900',
        isNumeric: true,
    },
    {
        key: 'dayWorkerMeals',
        label: 'Day Worker',
        description: 'Meals prepared for the Day Worker Center.',
        align: 'right',
        headerBg: 'bg-orange-50',
        cellBg: 'bg-orange-50/30',
        totalCellBg: 'bg-orange-50',
        isNumeric: true,
    },
    {
        key: 'rvWedSat',
        label: 'RV Sat',
        description: 'Meals delivered to RV community on Sat.',
        align: 'right',
        headerBg: 'bg-orange-50',
        cellBg: 'bg-orange-50/30',
        totalCellBg: 'bg-orange-50',
        isNumeric: true,
    },
    {
        key: 'rvMonThu',
        label: 'RV Mon+Thu',
        description: 'Meals delivered to RV community on Mon/Thu.',
        align: 'right',
        headerBg: 'bg-orange-50',
        cellBg: 'bg-orange-50/30',
        totalCellBg: 'bg-orange-50',
        isNumeric: true,
    },
    {
        key: 'rvOther',
        label: 'RV Other',
        description: 'Meals delivered to RV community on days other than Mon/Thu/Sat.',
        align: 'right',
        headerBg: 'bg-orange-50',
        cellBg: 'bg-orange-50/30',
        totalCellBg: 'bg-orange-50',
        isNumeric: true,
    },
    {
        key: 'shelter',
        label: 'Shelter',
        description: 'Support meals sent to shelter guests.',
        align: 'right',
        headerBg: 'bg-orange-50',
        cellBg: 'bg-orange-50/30',
        totalCellBg: 'bg-orange-50',
        isNumeric: true,
    },
    {
        key: 'extraMeals',
        label: 'Extra Meals',
        description: 'Additional hot meals plated beyond scheduled count (volunteers, seconds).',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50/40',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'lunchBags',
        label: 'Lunch Bags',
        description: 'Take-away lunch bags distributed.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50/40',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'familyMeals',
        label: 'Family Meals',
        description: 'Meals distributed through the family meal program.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-slate-50/40',
        totalCellBg: 'bg-slate-100',
        isNumeric: true,
    },
    {
        key: 'totalHotMeals',
        label: 'TOTAL HOT MEALS',
        description: 'All hot meals served across all programs.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-white',
        totalCellBg: 'bg-slate-200',
        bodyClass: 'font-bold text-slate-900',
        totalBodyClass: 'font-extrabold text-slate-900',
        isNumeric: true,
    },
    {
        key: 'totalWithLunchBags',
        label: 'Total w/ Lunch Bags',
        description: 'TOTAL HOT MEALS plus lunch bags.',
        align: 'right',
        headerBg: 'bg-slate-100',
        cellBg: 'bg-white',
        totalCellBg: 'bg-slate-200',
        bodyClass: 'font-bold text-slate-900',
        totalBodyClass: 'font-extrabold text-slate-900',
        isNumeric: true,
    },
    {
        key: 'donationValue',
        label: 'Donation Value',
        description: 'Estimated food donation value at $1.97 per pound; records with no positive weight are ignored.',
        align: 'right',
        headerBg: 'bg-emerald-50',
        cellBg: 'bg-emerald-50/30',
        totalCellBg: 'bg-emerald-50',
        bodyClass: 'font-bold text-slate-900',
        totalBodyClass: 'font-extrabold text-slate-900',
        isNumeric: true,
        isCurrency: true,
    },
];

const MEAL_TABLE_GROUPS = [
    {
        key: 'onsite',
        title: 'Onsite Operations',
        headerClass: 'bg-slate-100 text-slate-900',
        columns: ['mondayMeals', 'wednesdayMeals', 'fridayMeals', 'saturdayMeals', 'uniqueGuests', 'newGuests', 'proxyPickups', 'onsiteHotMeals']
    },
    {
        key: 'outreach',
        title: 'Outreach & Partners',
        headerClass: 'bg-orange-50 text-orange-900',
        columns: ['dayWorkerMeals', 'rvWedSat', 'rvMonThu', 'rvOther', 'shelter']
    },
    {
        key: 'production',
        title: 'Production Extras',
        headerClass: 'bg-slate-100 text-slate-900',
        columns: ['extraMeals', 'familyMeals', 'lunchBags']
    },
    {
        key: 'totals',
        title: 'Grand Totals',
        headerClass: 'bg-slate-100 text-slate-900',
        columns: ['totalHotMeals', 'totalWithLunchBags']
    },
    {
        key: 'donations',
        title: 'Donations',
        headerClass: 'bg-emerald-50 text-emerald-900',
        columns: ['donationValue']
    }
];

const formatNumber = (value: number | string | undefined) => {
    if (value == null) return '0';
    const num = Number(value);
    return isNaN(num) ? String(value) : num.toLocaleString();
};

const getMealSummaryCellValue = (row: MonthlySummaryRow, columnKey: string): string | number | undefined => {
    const value = row[columnKey as keyof MonthlySummaryRow];
    if (value === null || value === undefined) return undefined;
    return typeof value === 'string' || typeof value === 'number' ? value : String(value);
};

const getMealSummaryMetricValue = (value: unknown): string | number | undefined => {
    if (value === null || value === undefined) return undefined;
    return typeof value === 'string' || typeof value === 'number' ? value : String(value);
};

export const getMealSummaryTotalValue = (
    rows: MonthlySummaryRow[],
    columnKey: string,
    isRangeActive: boolean,
    totals: Partial<MonthlySummaryRow> | undefined,
) => {
    if (!isRangeActive) {
        const totalValue = getMealSummaryMetricValue(totals?.[columnKey as keyof Partial<MonthlySummaryRow>]);
        return totalValue == null ? 0 : totalValue;
    }

    if (columnKey === 'uniqueGuests') {
        const guestIds = new Set<string>();
        rows.forEach((row) => {
            (row.uniqueGuestIds ?? []).forEach((guestId) => guestIds.add(guestId));
        });
        return guestIds.size;
    }

    return rows.reduce((acc, row) => acc + (Number(getMealSummaryCellValue(row, columnKey)) || 0), 0);
};

const ColumnTooltip = ({ label, description }: { label: string, description: string }) => (
    <div className="group relative inline-flex items-center text-slate-400 hover:text-slate-600 cursor-help">
        <Info size={14} />
        <div className="invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-opacity duration-200
            absolute z-[99999] w-64 p-3 bg-slate-900 text-white text-xs rounded-lg 
            top-full left-1/2 -translate-x-1/2 mt-2"
            style={{
                filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.4))',
            }}>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
            <p className="font-bold mb-1">{label}</p>
            <p className="font-normal text-slate-300 leading-relaxed">{description}</p>
        </div>
    </div>
);

export default function MonthlySummaryReport() {
    const meals = useMealsStore(useShallow((state) => ({
        mealRecords: state.mealRecords,
        extraMealRecords: state.extraMealRecords,
        rvMealRecords: state.rvMealRecords,
        unitedEffortMealRecords: state.unitedEffortMealRecords,
        dayWorkerMealRecords: state.dayWorkerMealRecords,
        lunchBagRecords: state.lunchBagRecords,
        familyMealRecords: state.familyMealRecords,
        shelterMealRecords: state.shelterMealRecords,
    })));
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [rangeStart, setRangeStart] = useState<number | null>(null);
    const [rangeEnd, setRangeEnd] = useState<number | null>(null);
    const { donationRecords = [] } = useDonationsStore() as { donationRecords?: any[] };
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    const availableYears = useMemo(() => {
        const years = [];
        for (let y = currentYear; y >= 2023; y--) years.push(y);
        return years;
    }, [currentYear]);

    const isRangeActive = rangeStart !== null && rangeEnd !== null;
    const rangeLabel = isRangeActive
        ? `${MONTH_NAMES[rangeStart]} – ${MONTH_NAMES[rangeEnd]}`
        : 'All Months (Year to Date)';

    const filterMonthRows = useCallback(<T extends { month: string }>(rows: T[]): T[] => {
        if (!isRangeActive) return rows;
        return rows.filter(row => {
            const idx = MONTH_NAMES.indexOf(row.month);
            return idx >= rangeStart && idx <= rangeEnd;
        });
    }, [isRangeActive, rangeStart, rangeEnd]);

    const clearRange = useCallback(() => {
        setRangeStart(null);
        setRangeEnd(null);
    }, []);

    const upcomingMonthsLabel = useMemo(() => {
        const firstUpcomingMonthIndex =
            selectedYear < currentYear
                ? 12
                : selectedYear > currentYear
                    ? 0
                    : currentMonth + 1;

        const upcomingMonths = MONTH_NAMES.slice(firstUpcomingMonthIndex);
        if (upcomingMonths.length === 0) return '';
        return upcomingMonths.join(', ');
    }, [selectedYear, currentYear, currentMonth]);

    const summaryDatasets = useMemo(() => {
        return getMonthlySummaryDatasets({
            ...meals,
            ...useServicesStore.getState(),
            donationRecords,
            guests: useGuestsStore.getState().guests,
        }, selectedYear, currentYear, currentMonth);
    }, [
        currentMonth,
        currentYear,
        donationRecords,
        meals,
        selectedYear,
    ]);

    const { monthlyData, bicycleSummary, showerLaundrySummary } = summaryDatasets;

    const filteredMealMonths = useMemo(() => filterMonthRows(monthlyData.months), [filterMonthRows, monthlyData.months]);
    const filteredBicycleMonths = useMemo(() => filterMonthRows(bicycleSummary.months), [filterMonthRows, bicycleSummary.months]);
    const filteredShowerLaundryMonths = useMemo(() => filterMonthRows(showerLaundrySummary.months), [filterMonthRows, showerLaundrySummary.months]);

    const filteredBicycleTotals = useMemo(() => {
        if (!isRangeActive) return bicycleSummary.totals;
        return {
            newBikes: filteredBicycleMonths.reduce((s, r) => s + r.newBikes, 0),
            services: filteredBicycleMonths.reduce((s, r) => s + r.services, 0),
            total: filteredBicycleMonths.reduce((s, r) => s + r.total, 0),
        };
    }, [isRangeActive, filteredBicycleMonths, bicycleSummary.totals]);

    const filteredShowerLaundryTotals = useMemo(() => {
        if (!isRangeActive) return showerLaundrySummary.totals;
        const rows = filteredShowerLaundryMonths;
        const sum = (f: keyof typeof rows[0]) => rows.reduce((s, r) => s + (Number(r[f]) || 0), 0);
        const pd = sum('programDays');
        const sh = sum('showers');
        const ll = sum('laundryLoads');
        return {
            programDays: pd, showers: sh, avgShowersPerDay: pd > 0 ? sh / pd : 0,
            newGuests: sum('newGuests'), totalParticipants: sum('totalParticipants'),
            participantsAdult: sum('participantsAdult'), participantsSenior: sum('participantsSenior'),
            participantsChild: sum('participantsChild'), laundryLoads: ll,
            onsiteLoads: sum('onsiteLoads'), offsiteLoads: sum('offsiteLoads'),
            avgLaundryLoadsPerDay: pd > 0 ? ll / pd : 0,
            uniqueLaundryGuests: sum('uniqueLaundryGuests'), laundryAdult: sum('laundryAdult'),
            laundrySenior: sum('laundrySenior'), laundryChild: sum('laundryChild'),
            newLaundryGuests: sum('newLaundryGuests'),
        };
    }, [isRangeActive, filteredShowerLaundryMonths, showerLaundrySummary.totals]);

    const totalsLabel = isRangeActive ? 'Selected Months Total' : 'Year to Date';

    function downloadCSV(content: string, filename: string) {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function handleExportMealsSummary() {
        const headers = MEAL_COLUMN_DEFINITIONS.map(col => csvCell(col.label)).join(',');
        const dataRows = filteredMealMonths.map(row =>
            MEAL_COLUMN_DEFINITIONS.map(col => {
                const val = getMealSummaryCellValue(row, col.key);
                const csvValue = typeof val === 'number' ? String(val) : val;
                return col.isCurrency
                    ? csvCell((Number(val) || 0).toFixed(2))
                    : csvCell(csvValue);
            }).join(',')
        );
        const totalsRow = MEAL_COLUMN_DEFINITIONS.map(col => {
            if (col.key === 'month') return csvCell(totalsLabel);
            const totalValue = getMealSummaryTotalValue(filteredMealMonths, col.key, isRangeActive, monthlyData.totals);
            return col.isCurrency
                ? csvCell(Number(totalValue || 0).toFixed(2))
                : csvCell(totalValue);
        }).join(',');
        const content = [headers, ...dataRows, totalsRow].join('\n');
        downloadCSV(content, `meals-summary-${selectedYear}.csv`);
    }

    function handleExportBicycleSummary() {
        const headers = ['Month', 'New Bicycles', 'Services', 'Total'].join(',');
        const dataRows = filteredBicycleMonths.map(row =>
            [csvCell(row.month), csvCell(row.newBikes), csvCell(row.services), csvCell(row.total)].join(',')
        );
        const totalsRow = [
            csvCell(totalsLabel),
            csvCell(filteredBicycleTotals.newBikes),
            csvCell(filteredBicycleTotals.services),
            csvCell(filteredBicycleTotals.total),
        ].join(',');
        const content = [headers, ...dataRows, totalsRow].join('\n');
        downloadCSV(content, `bicycle-summary-${selectedYear}.csv`);
    }

    function handleExportShowerLaundry() {
        const headers = [
            'Month', 'Program Days', 'Showers', 'Avg Showers/Day', 'New Guests',
            'Participants', 'Adult', 'Senior', 'Child',
            'Laundry Loads', 'On-site', 'Off-site', 'Avg Loads/Day',
            'Unique Laundry Users', 'Adult', 'Senior', 'Child', 'New Laundry Guests',
        ].join(',');
        const dataRows = filteredShowerLaundryMonths.map(row =>
            [
                csvCell(row.month),
                csvCell(row.programDays),
                csvCell(row.showers),
                csvCell(row.avgShowersPerDay.toFixed(1)),
                csvCell(row.newGuests),
                csvCell(row.totalParticipants),
                csvCell(row.participantsAdult),
                csvCell(row.participantsSenior),
                csvCell(row.participantsChild),
                csvCell(row.laundryLoads),
                csvCell(row.onsiteLoads),
                csvCell(row.offsiteLoads),
                csvCell(row.avgLaundryLoadsPerDay.toFixed(1)),
                csvCell(row.uniqueLaundryGuests),
                csvCell(row.laundryAdult),
                csvCell(row.laundrySenior),
                csvCell(row.laundryChild),
                csvCell(row.newLaundryGuests),
            ].join(',')
        );
        const t = filteredShowerLaundryTotals;
        const totalsRow = [
            csvCell(totalsLabel),
            csvCell(t.programDays),
            csvCell(t.showers),
            csvCell(t.avgShowersPerDay.toFixed(1)),
            csvCell(t.newGuests),
            csvCell(t.totalParticipants),
            csvCell(t.participantsAdult),
            csvCell(t.participantsSenior),
            csvCell(t.participantsChild),
            csvCell(t.laundryLoads),
            csvCell(t.onsiteLoads),
            csvCell(t.offsiteLoads),
            csvCell(t.avgLaundryLoadsPerDay.toFixed(1)),
            csvCell(t.uniqueLaundryGuests),
            csvCell(t.laundryAdult),
            csvCell(t.laundrySenior),
            csvCell(t.laundryChild),
            csvCell(t.newLaundryGuests),
        ].join(',');
        const content = [headers, ...dataRows, totalsRow].join('\n');
        downloadCSV(content, `shower-laundry-summary-${selectedYear}.csv`);
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900">Monthly Summary Report</h2>
                    <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        className="text-[16px] font-medium bg-slate-50 border-slate-200 rounded-md py-1 px-2"
                    >
                        {availableYears.map(year => (
                            <option key={year} value={year}>{year}</option>
                        ))}
                    </select>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <Filter size={14} className="text-slate-500" />
                    <select
                        value={rangeStart ?? ''}
                        onChange={(e) => {
                            const v = e.target.value === '' ? null : Number(e.target.value);
                            setRangeStart(v);
                            if (v !== null && rangeEnd !== null && v > rangeEnd) setRangeEnd(v);
                        }}
                        className="text-[16px] font-medium bg-slate-50 border-slate-200 rounded-md py-1 px-2"
                        aria-label="Start month"
                    >
                        <option value="">Start month</option>
                        {MONTH_NAMES.map((name, idx) => (
                            <option key={idx} value={idx}>{name}</option>
                        ))}
                    </select>
                    <span className="text-xs text-slate-600">to</span>
                    <select
                        value={rangeEnd ?? ''}
                        onChange={(e) => {
                            const v = e.target.value === '' ? null : Number(e.target.value);
                            setRangeEnd(v);
                            if (v !== null && rangeStart !== null && v < rangeStart) setRangeStart(v);
                        }}
                        className="text-[16px] font-medium bg-slate-50 border-slate-200 rounded-md py-1 px-2"
                        aria-label="End month"
                    >
                        <option value="">End month</option>
                        {MONTH_NAMES.map((name, idx) => (
                            <option key={idx} value={idx}>{name}</option>
                        ))}
                    </select>
                    {isRangeActive && (
                        <button
                            onClick={clearRange}
                            className="text-xs text-emerald-700 hover:text-emerald-900 font-medium"
                        >
                            Clear
                        </button>
                    )}
                    <span className="text-xs text-slate-500 ml-1">{rangeLabel}</span>
                </div>
            </div>

            {/* Insights Cards (Simplified) */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                        <Lightbulb size={16} className="text-amber-500" />
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">YTD Hot Meals</span>
                    </div>
                    <p className="text-2xl font-bold text-slate-900">{formatNumber(monthlyData.totals.totalHotMeals)}</p>
                    <p className="text-xs text-slate-500 mt-1">Total meals served this year</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                        <Lightbulb size={16} className="text-emerald-500" />
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">YTD Donation Value</span>
                    </div>
                    <p className="text-2xl font-bold text-slate-900">{formatDonationCurrency(monthlyData.totals.donationValue)}</p>
                    <p className="text-xs text-slate-500 mt-1">Food value from weighed donations</p>
                </div>
            </div>

            {/* Main Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto overflow-y-visible">
                <div className="flex items-center justify-between px-4 pt-4 pb-2">
                    <h3 className="text-base font-bold text-slate-800">Meals Summary</h3>
                    <button
                        onClick={handleExportMealsSummary}
                        disabled={isRangeActive && filteredMealMonths.length === 0}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-colors"
                    >
                        <Download size={14} />
                        Export CSV
                    </button>
                </div>
                <table className="min-w-full text-sm">
                    <thead>
                        {/* Group Headers */}
                        <tr>
                            <th className="bg-white p-2 border-b border-slate-200 sticky left-0 z-10" />
                            {MEAL_TABLE_GROUPS.map(group => (
                                <th
                                    key={group.key}
                                    colSpan={group.columns.length}
                                    className={`p-2 text-center text-xs font-bold uppercase tracking-wider border-b border-l border-slate-200 ${group.headerClass}`}
                                >
                                    <div className="flex flex-col">
                                        <span>{group.title}</span>
                                    </div>
                                </th>
                            ))}
                        </tr>
                        {/* Column Headers */}
                        <tr>
                            {MEAL_COLUMN_DEFINITIONS.map((col, idx) => (
                                <th
                                    key={col.key}
                                    className={`p-3 text-xs font-bold uppercase tracking-wider border-b border-slate-200 
                                        ${col.headerBg} ${col.align === 'right' ? 'text-right' : 'text-left'}
                                        ${idx === 0 ? 'sticky left-0 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]' : 'border-l'}
                                    `}
                                >
                                    <div className={`flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : 'justify-start'}`}>
                                        {col.label}
                                        {col.description && <ColumnTooltip label={col.label} description={col.description} />}
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {filteredMealMonths.map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/50">
                                {MEAL_COLUMN_DEFINITIONS.map((col, colIdx) => {
                                    const cellValue = getMealSummaryCellValue(row, col.key);
                                    return (
                                        <td
                                            key={col.key}
                                            className={`p-3 whitespace-nowrap border-slate-100
                                                ${col.cellBg} ${col.align === 'right' ? 'text-right' : 'text-left'}
                                                ${col.bodyClass || ''}
                                                ${colIdx === 0 ? 'sticky left-0 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]' : 'border-l'}
                                            `}
                                        >
                                            {col.isCurrency
                                                ? formatDonationCurrency(Number(cellValue) || 0)
                                                : col.isNumeric
                                                    ? formatNumber(cellValue)
                                                    : (cellValue ?? '')}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}

                        {/* Totals Row */}
                        <tr className="bg-slate-100 border-t-2 border-slate-200">
                            {MEAL_COLUMN_DEFINITIONS.map((col, colIdx) => {
                                const displayTotal = getMealSummaryTotalValue(
                                    filteredMealMonths,
                                    col.key,
                                    isRangeActive,
                                    monthlyData.totals,
                                );
                                return (
                                    <td
                                        key={col.key}
                                        className={`p-3 whitespace-nowrap font-bold border-slate-200
                                            ${col.totalCellBg} ${col.align === 'right' ? 'text-right' : 'text-left'}
                                            ${col.totalBodyClass || col.bodyClass || ''}
                                            ${colIdx === 0 ? 'sticky left-0 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]' : 'border-l'}
                                        `}
                                    >
                                        {col.isCurrency
                                            ? formatDonationCurrency(Number(displayTotal) || 0)
                                            : col.isNumeric
                                                ? formatNumber(displayTotal)
                                                : totalsLabel}
                                    </td>
                                );
                            })}
                        </tr>
                    </tbody>
                </table>
            </div>

            {/* ============== BICYCLE SERVICES SECTION ============== */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                <div className="flex items-center justify-between mb-6">
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Bike size={20} className="text-amber-600" />
                        <span>Bicycle Services Summary</span>
                    </h3>
                    <button
                        onClick={handleExportBicycleSummary}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg transition-colors"
                    >
                        <Download size={14} />
                        Export CSV
                    </button>
                </div>

                <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                        <thead>
                            <tr className="bg-amber-50">
                                <th className="p-3 text-left text-xs font-bold uppercase tracking-wider text-slate-700">Month</th>
                                <th className="p-3 text-right text-xs font-bold uppercase tracking-wider text-slate-700">New Bicycles</th>
                                <th className="p-3 text-right text-xs font-bold uppercase tracking-wider text-slate-700">Services</th>
                                <th className="p-3 text-right text-xs font-bold uppercase tracking-wider text-slate-700 bg-amber-100">Total</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredBicycleMonths.map((row, idx) => (
                                <tr key={idx} className="hover:bg-slate-50/50">
                                    <td className="p-3 font-medium text-slate-900">{row.month}</td>
                                    <td className="p-3 text-right">{formatNumber(row.newBikes)}</td>
                                    <td className="p-3 text-right">{formatNumber(row.services)}</td>
                                    <td className="p-3 text-right font-bold bg-amber-50">{formatNumber(row.total)}</td>
                                </tr>
                            ))}
                            <tr className="bg-slate-100 border-t-2 border-slate-200">
                                <td className="p-3 font-bold text-slate-900">{totalsLabel}</td>
                                <td className="p-3 text-right font-bold">{formatNumber(filteredBicycleTotals.newBikes)}</td>
                                <td className="p-3 text-right font-bold">{formatNumber(filteredBicycleTotals.services)}</td>
                                <td className="p-3 text-right font-extrabold bg-amber-100">{formatNumber(filteredBicycleTotals.total)}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            {/* ============== SHOWER & LAUNDRY SECTION ============== */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                <div className="flex items-start justify-between mb-4">
                    <div>
                        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <ShowerHead size={20} className="text-sky-600" />
                            <span>Shower & Laundry Services Summary</span>
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">Participant trends and laundry loads from January through YTD {selectedYear}</p>
                    </div>
                    <button
                        onClick={handleExportShowerLaundry}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-lg transition-colors shrink-0"
                    >
                        <Download size={14} />
                        Export CSV
                    </button>
                </div>

                <div className="overflow-x-auto overflow-y-visible">
                    <table className="min-w-full text-sm">
                        <thead style={{ overflow: 'visible' }}>
                            {/* Group Headers */}
                            <tr className="bg-slate-50">
                                <th className="p-2 border-b border-slate-200 sticky left-0 z-10 bg-slate-50" />
                                <th colSpan={5} className="p-2 text-center text-xs font-bold uppercase tracking-wider text-sky-700 bg-sky-50 border-b border-slate-200">Shower Program</th>
                                <th colSpan={6} className="p-2 text-center text-xs font-bold uppercase tracking-wider text-red-700 bg-red-50 border-b border-slate-200">Laundry Services</th>
                            </tr>
                            {/* Column Headers */}
                            <tr className="bg-sky-50/50">
                                <th className="p-3 text-left text-xs font-bold uppercase tracking-wider text-slate-700 sticky left-0 z-10 bg-white border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">Month</th>
                                {/* Shower Program columns */}
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-sky-50">Program Days</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-sky-50">Showers</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-sky-50">Avg / Day</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-sky-50">New Guests</th>
                                <th className="p-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-emerald-50">Participants</th>
                                {/* Laundry Services columns */}
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-red-50">Loads</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-red-50">On-site</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-red-50">Off-site</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-red-50">Avg / Day</th>
                                <th className="p-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-slate-100">Unique Users</th>
                                <th className="p-2 text-right text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-red-50">New Laundry Guests</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredShowerLaundryMonths.map((row, idx) => (
                                <tr key={idx} className="hover:bg-slate-50/50">
                                    <td className="p-3 font-medium text-slate-900 sticky left-0 z-10 bg-white border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">{row.month}</td>
                                    {/* Shower Program columns */}
                                    <td className="p-2 text-right text-xs bg-sky-50/30">{formatNumber(row.programDays)}</td>
                                    <td className="p-2 text-right text-xs font-medium bg-sky-50/50">{formatNumber(row.showers)}</td>
                                    <td className="p-2 text-right text-xs bg-sky-50/30">{row.avgShowersPerDay.toFixed(1)}</td>
                                    <td className="p-2 text-right text-xs bg-sky-50/30">{formatNumber(row.newGuests)}</td>
                                    {/* Participants cell with breakdown */}
                                    <td className="p-2 text-center bg-emerald-50/30">
                                        <div className="font-bold text-sm text-slate-900">{formatNumber(row.totalParticipants)}</div>
                                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                                            <div>Adult · {formatNumber(row.participantsAdult)}</div>
                                            <div>Senior · {formatNumber(row.participantsSenior)}</div>
                                            <div>Child · {formatNumber(row.participantsChild)}</div>
                                        </div>
                                    </td>
                                    {/* Laundry Services columns */}
                                    <td className="p-2 text-right text-xs font-medium bg-red-50/50">{formatNumber(row.laundryLoads)}</td>
                                    <td className="p-2 text-right text-xs bg-red-50/30">{formatNumber(row.onsiteLoads)}</td>
                                    <td className="p-2 text-right text-xs bg-red-50/30">{formatNumber(row.offsiteLoads)}</td>
                                    <td className="p-2 text-right text-xs bg-red-50/30">{row.avgLaundryLoadsPerDay.toFixed(1)}</td>
                                    {/* Unique Users cell with breakdown */}
                                    <td className="p-2 text-center bg-slate-50/40">
                                        <div className="font-bold text-sm text-slate-900">{formatNumber(row.uniqueLaundryGuests)}</div>
                                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                                            <div>Adult · {formatNumber(row.laundryAdult)}</div>
                                            <div>Senior · {formatNumber(row.laundrySenior)}</div>
                                            <div>Child · {formatNumber(row.laundryChild)}</div>
                                        </div>
                                    </td>
                                    <td className="p-2 text-right text-xs bg-red-50/30">{formatNumber(row.newLaundryGuests)}</td>
                                </tr>
                            ))}
                            <tr className="bg-slate-100 border-t-2 border-slate-200 font-bold">
                                <td className="p-3 text-slate-900 sticky left-0 z-10 bg-slate-100 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">{totalsLabel}</td>
                                <td className="p-2 text-right text-xs bg-sky-100">{formatNumber(filteredShowerLaundryTotals.programDays)}</td>
                                <td className="p-2 text-right text-xs font-extrabold bg-sky-100">{formatNumber(filteredShowerLaundryTotals.showers)}</td>
                                <td className="p-2 text-right text-xs bg-sky-100">{filteredShowerLaundryTotals.avgShowersPerDay.toFixed(1)}</td>
                                <td className="p-2 text-right text-xs bg-sky-100">{formatNumber(filteredShowerLaundryTotals.newGuests)}</td>
                                <td className="p-2 text-center bg-emerald-100">
                                    <div className="font-extrabold text-sm text-slate-900">{formatNumber(filteredShowerLaundryTotals.totalParticipants)}</div>
                                    <div className="text-[10px] text-slate-600 leading-tight mt-0.5">
                                        <div>Adult · {formatNumber(filteredShowerLaundryTotals.participantsAdult)}</div>
                                        <div>Senior · {formatNumber(filteredShowerLaundryTotals.participantsSenior)}</div>
                                        <div>Child · {formatNumber(filteredShowerLaundryTotals.participantsChild)}</div>
                                    </div>
                                </td>
                                <td className="p-2 text-right text-xs font-extrabold bg-red-100">{formatNumber(filteredShowerLaundryTotals.laundryLoads)}</td>
                                <td className="p-2 text-right text-xs bg-red-100">{formatNumber(filteredShowerLaundryTotals.onsiteLoads)}</td>
                                <td className="p-2 text-right text-xs bg-red-100">{formatNumber(filteredShowerLaundryTotals.offsiteLoads)}</td>
                                <td className="p-2 text-right text-xs bg-red-100">{filteredShowerLaundryTotals.avgLaundryLoadsPerDay.toFixed(1)}</td>
                                <td className="p-2 text-center bg-slate-100">
                                    <div className="font-extrabold text-sm text-slate-900">{formatNumber(filteredShowerLaundryTotals.uniqueLaundryGuests)}</div>
                                    <div className="text-[10px] text-slate-600 leading-tight mt-0.5">
                                        <div>Adult · {formatNumber(filteredShowerLaundryTotals.laundryAdult)}</div>
                                        <div>Senior · {formatNumber(filteredShowerLaundryTotals.laundrySenior)}</div>
                                        <div>Child · {formatNumber(filteredShowerLaundryTotals.laundryChild)}</div>
                                    </div>
                                </td>
                                <td className="p-2 text-right text-xs bg-red-100">{formatNumber(filteredShowerLaundryTotals.newLaundryGuests)}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                {upcomingMonthsLabel && (
                    <p className="text-xs text-slate-600 mt-4 text-center italic">
                        Upcoming months ({upcomingMonthsLabel}) will populate as data is recorded.
                    </p>
                )}
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                    <div className="text-2xl font-extrabold text-slate-900 font-metric">{formatNumber(monthlyData.totals.totalHotMeals)}</div>
                    <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">YTD Hot Meals</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                    <div className="text-2xl font-extrabold text-slate-900 font-metric">{formatNumber(bicycleSummary.totals.total)}</div>
                    <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">YTD Bicycle Services</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                    <div className="text-2xl font-extrabold text-slate-900 font-metric">{formatNumber(showerLaundrySummary.totals.showers)}</div>
                    <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">YTD Showers</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                    <div className="text-2xl font-extrabold text-slate-900 font-metric">{formatNumber(showerLaundrySummary.totals.laundryLoads)}</div>
                    <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">YTD Laundry Loads</div>
                </div>
            </div>
        </div>
    );
}
