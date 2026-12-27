'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { BarChart3 } from 'lucide-react';
import {
    ClipboardTabIcon,
    CompareTabIcon,
    DocumentTabIcon,
    DownloadTabIcon,
    GiftTabIcon,
    PulseTabIcon,
    UtensilsTabIcon,
} from '@/components/icons/TabIcons';
import { motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { useHolidayStore } from '@/stores/useHolidayStore';
import { cn } from '@/lib/utils/cn';
import { warmDashboardReportCache } from '@/lib/utils/dashboardReportCache';
import { ReportLoader } from '@/components/admin/ReportLoader';
import { DashboardSectionErrorBoundary } from '@/components/admin/DashboardSectionErrorBoundary';
import { useCallback, useRef } from 'react';

const TabSkeleton = () => <ReportLoader title="Loading section…" />;
const AnalyticsSection = dynamic(() => import('@/components/admin/AnalyticsSection').then((m) => m.AnalyticsSection), { loading: TabSkeleton });
const DashboardComparisonSection = dynamic(() => import('@/components/admin/DashboardComparisonSection').then((m) => m.DashboardComparisonSection), { loading: TabSkeleton });
const DataExportSection = dynamic(() => import('@/components/admin/DataExportSection').then((m) => m.DataExportSection), { loading: TabSkeleton });
const MealReport = dynamic(() => import('@/components/admin/reports/MealReport').then((m) => m.MealReport), { loading: TabSkeleton });
const MonthlySummaryReport = dynamic(() => import('@/components/admin/reports/MonthlySummaryReport'), { loading: TabSkeleton });
const MonthlyReportGenerator = dynamic(() => import('@/components/admin/reports/MonthlyReportGenerator'), { loading: TabSkeleton });
const HolidayReport = dynamic(() => import('@/components/admin/reports/HolidayReport').then((m) => m.HolidayReport), { loading: TabSkeleton });

const DASHBOARD_TABS = [
    { id: 'analytics', label: 'Analytics', icon: PulseTabIcon, color: 'text-emerald-700' },
    { id: 'compare', label: 'Compare', icon: CompareTabIcon, color: 'text-emerald-700' },
    { id: 'monthly-report', label: 'Monthly Report', icon: DocumentTabIcon, color: 'text-emerald-700' },
    { id: 'meal-report', label: 'Meal Report', icon: UtensilsTabIcon, color: 'text-emerald-700' },
    { id: 'monthly-summary', label: 'Summary', icon: ClipboardTabIcon, color: 'text-emerald-700' },
    { id: 'holiday-report', label: 'Holiday Report', icon: GiftTabIcon, color: 'text-emerald-700' },
    { id: 'export', label: 'Data Export', icon: DownloadTabIcon, color: 'text-emerald-700' },
];

const REPORT_TAB_IDS = new Set(['monthly-report', 'meal-report', 'monthly-summary', 'holiday-report', 'export']);
// Keep dashboard/report data accurate for 2025+ while avoiding expensive all-time fetches.
const REPORT_BASELINE_YEAR = 2025;
type IdleWindow = Window & typeof globalThis & {
    requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
    cancelIdleCallback?: (handle: number) => void;
};

export default function DashboardPage() {
    const [activeTab, setActiveTab] = useState('analytics');
    const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set(['analytics']));
    const currentYear = new Date().getFullYear();
    const [preloadYear, setPreloadYear] = useState(currentYear);
    const [loadedReportYears, setLoadedReportYears] = useState<Set<number>>(() => new Set());
    const loadedReportYearsRef = useRef(loadedReportYears);
    useEffect(() => {
        loadedReportYearsRef.current = loadedReportYears;
    }, [loadedReportYears]);
    const [isPreparingReports, setIsPreparingReports] = useState(false);
    const firstTabSwitchMarkRef = useRef(false);
    const preloadingYearRef = useRef<number | null>(null);
    const reportModulesReadyRef = useRef(false);
    const prefersReducedMotion = useReducedMotion();
    const markPerf = useCallback((name: string) => {
        if (typeof performance === 'undefined') return;
        performance.mark(name);
    }, []);
    const { loadSettings } = useSettingsStore();
    const ensureMealsLoaded = useMealsStore((s) => s.ensureLoaded);
    const ensureServicesLoaded = useServicesStore((s) => s.ensureLoaded);
    const ensureGuestsLoaded = useGuestsStore((s) => s.ensureLoaded);
    const ensureDonationsLoaded = useDonationsStore((s) => s.ensureLoaded);
    const ensureHolidayLoaded = useHolidayStore((s) => s.ensureLoaded);
    const preloadYearOptions = useMemo(() => {
        const years = new Set<number>([currentYear, currentYear - 1, REPORT_BASELINE_YEAR]);
        return Array.from(years).filter((year) => year >= REPORT_BASELINE_YEAR).sort((a, b) => b - a);
    }, [currentYear]);

    const preloadReportModules = useCallback(async () => {
        if (reportModulesReadyRef.current) return;
        await Promise.all([
            import('@/components/admin/reports/MonthlyReportGenerator'),
            import('@/components/admin/reports/MealReport'),
            import('@/components/admin/reports/MonthlySummaryReport'),
            import('@/components/admin/reports/HolidayReport'),
            import('@/components/admin/DataExportSection'),
        ]);
        reportModulesReadyRef.current = true;
    }, []);

    const preloadReportsForYear = useCallback(async (year: number, options: { showProgress?: boolean } = {}) => {
        if (loadedReportYearsRef.current.has(year)) return;
        if (preloadingYearRef.current === year) return;

        const showProgress = options.showProgress ?? false;
        preloadingYearRef.current = year;
        if (showProgress) setIsPreparingReports(true);
        try {
            const sinceYear = Math.min(year, REPORT_BASELINE_YEAR);
            const since = `${sinceYear}-01-01T00:00:00.000Z`;
            await Promise.all([
                ensureMealsLoaded({ force: true, since }),
                ensureServicesLoaded({ force: true, since }),
                ensureGuestsLoaded(),
                ensureDonationsLoaded({ force: true, since }),
                ensureHolidayLoaded(),
                preloadReportModules(),
            ]);
            const mealsState = typeof useMealsStore.getState === 'function' ? useMealsStore.getState() : {};
            const servicesState = typeof useServicesStore.getState === 'function' ? useServicesStore.getState() : {};
            const guestsState = typeof useGuestsStore.getState === 'function' ? useGuestsStore.getState() : { guests: [] };
            const donationsState = typeof useDonationsStore.getState === 'function' ? useDonationsStore.getState() : { donationRecords: [] };
            warmDashboardReportCache({
                ...mealsState,
                ...servicesState,
                donationRecords: donationsState.donationRecords,
                guests: guestsState.guests,
            });
            setLoadedReportYears((prev) => {
                const next = new Set(prev);
                next.add(year);
                return next;
            });
        } finally {
            preloadingYearRef.current = null;
            if (showProgress) setIsPreparingReports(false);
        }
    }, [ensureDonationsLoaded, ensureGuestsLoaded, ensureHolidayLoaded, ensureMealsLoaded, ensureServicesLoaded, preloadReportModules]);

    useEffect(() => {
        loadSettings();
        // Load operational window first for a fast dashboard open.
        ensureMealsLoaded();
        ensureServicesLoaded();
        ensureGuestsLoaded();
        ensureDonationsLoaded();
        ensureHolidayLoaded();
    }, [loadSettings, ensureMealsLoaded, ensureServicesLoaded, ensureGuestsLoaded, ensureDonationsLoaded, ensureHolidayLoaded]);

    useEffect(() => {
        if (REPORT_TAB_IDS.has(activeTab)) return;

        const runPreload = () => {
            void preloadReportsForYear(preloadYear, { showProgress: false });
        };

        if (typeof window === 'undefined') return;

        const idleWindow = window as IdleWindow;
        if (idleWindow.requestIdleCallback) {
            const idleId = idleWindow.requestIdleCallback(runPreload, { timeout: 3500 });
            return () => idleWindow.cancelIdleCallback?.(idleId);
        }

        const timerId = setTimeout(runPreload, 1200);
        return () => clearTimeout(timerId);
    }, [activeTab, preloadYear, preloadReportsForYear]);

    useEffect(() => {
        if (!REPORT_TAB_IDS.has(activeTab)) return;
        // Ensure selected year's report data is ready when opening report tabs.
        preloadReportsForYear(preloadYear, { showProgress: true });
    }, [activeTab, preloadYear, preloadReportsForYear]);

    const preloadReportIntent = useCallback((tabId: string) => {
        if (!REPORT_TAB_IDS.has(tabId)) return;
        void preloadReportModules();
    }, [preloadReportModules]);

    const handleTabChange = (tabId: string) => {
        if (!firstTabSwitchMarkRef.current) {
            firstTabSwitchMarkRef.current = true;
            markPerf('dashboard:first-tab-switch');
        }
        setVisitedTabs((prev) => {
            if (prev.has(tabId)) return prev;
            const next = new Set(prev);
            next.add(tabId);
            return next;
        });
        setActiveTab(tabId);
    };

    const renderContent = () => {
        if (REPORT_TAB_IDS.has(activeTab) && (isPreparingReports || !loadedReportYears.has(preloadYear))) {
            return (
                <ReportLoader
                    title={`Preparing ${preloadYear} Report Data`}
                    detail="Gathering records and building your summaries."
                />
            );
        }
        return (
            <>
                {visitedTabs.has('analytics') && (
                    <div hidden={activeTab !== 'analytics'}>
                        <DashboardSectionErrorBoundary sectionLabel="Analytics">
                            <AnalyticsSection />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('compare') && (
                    <div hidden={activeTab !== 'compare'}>
                        <DashboardSectionErrorBoundary sectionLabel="Compare">
                            <DashboardComparisonSection />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('monthly-report') && (
                    <div hidden={activeTab !== 'monthly-report'}>
                        <DashboardSectionErrorBoundary sectionLabel="Monthly Report">
                            <MonthlyReportGenerator />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('meal-report') && (
                    <div hidden={activeTab !== 'meal-report'}>
                        <DashboardSectionErrorBoundary sectionLabel="Meal Report">
                            <MealReport />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('monthly-summary') && (
                    <div hidden={activeTab !== 'monthly-summary'}>
                        <DashboardSectionErrorBoundary sectionLabel="Summary">
                            <MonthlySummaryReport />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('holiday-report') && (
                    <div hidden={activeTab !== 'holiday-report'}>
                        <DashboardSectionErrorBoundary sectionLabel="Holiday Report">
                            <HolidayReport />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
                {visitedTabs.has('export') && (
                    <div hidden={activeTab !== 'export'}>
                        <DashboardSectionErrorBoundary sectionLabel="Data Export">
                            <DataExportSection />
                        </DashboardSectionErrorBoundary>
                    </div>
                )}
            </>
        );
    };

    return (
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
            {/* Page Header */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 min-w-0">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-3">
                        <div className="p-2 bg-emerald-100 rounded-lg text-emerald-700">
                            <BarChart3 size={20} />
                        </div>
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700">Administration Console</span>
                    </div>
                    <h1 className="text-2xl md:text-4xl font-extrabold text-slate-900 tracking-tight">Mission Intelligence</h1>
                    <p className="text-slate-500 font-medium mt-2 max-w-xl">
                        Strategic oversight for Hope&apos;s Corner. Monitor metrics, analyze community trends, and manage operational targets.
                    </p>
                </div>

                {/* Desktop Tab Switcher */}
                <div className="hidden lg:flex flex-wrap items-center gap-3 max-w-full min-w-0">
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                        <label htmlFor="report-preload-year" className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Report Year
                        </label>
                        <select
                            id="report-preload-year"
                            value={preloadYear}
                            onChange={(e) => setPreloadYear(Number(e.target.value))}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[16px] font-semibold text-slate-700 outline-none focus:border-emerald-500"
                        >
                            {preloadYearOptions.map((year) => (
                                <option key={year} value={year}>{year}</option>
                            ))}
                        </select>
                    </div>
                    <div className="flex flex-wrap p-1.5 bg-slate-100 rounded-2xl gap-1 min-w-0">
                    {DASHBOARD_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                data-testid={`dashboard-tab-${tab.id}-desktop`}
                                onClick={() => handleTabChange(tab.id)}
                                onFocus={() => preloadReportIntent(tab.id)}
                                onMouseEnter={() => preloadReportIntent(tab.id)}
                                className={cn(
                                    "flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-extrabold whitespace-nowrap transition-all",
                                    isActive
                                        ? "bg-white shadow-xl shadow-slate-200/50"
                                        : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                                )}
                            >
                                <Icon size={18} active={isActive} className={isActive ? tab.color : "text-slate-500"} />
                                <span className={isActive ? "text-slate-900" : "text-slate-600"}>
                                    {tab.label}
                                </span>
                            </button>
                        );
                    })}
                    </div>
                </div>
            </div>

            {/* Mobile/Tablet Tab Switcher */}
            <div className="lg:hidden flex items-center gap-2 pb-2 -mx-4 px-4">
                <label htmlFor="report-preload-year-mobile" className="text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Report Year
                </label>
                <select
                    id="report-preload-year-mobile"
                    value={preloadYear}
                    onChange={(e) => setPreloadYear(Number(e.target.value))}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[16px] font-semibold text-slate-700 outline-none focus:border-emerald-500"
                >
                    {preloadYearOptions.map((year) => (
                        <option key={year} value={year}>{year}</option>
                    ))}
                </select>
            </div>
            <div className="lg:hidden flex overflow-x-auto gap-2 pb-2 scrollbar-hide -mx-4 px-4">
                {DASHBOARD_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            data-testid={`dashboard-tab-${tab.id}-mobile`}
                            onClick={() => handleTabChange(tab.id)}
                            onFocus={() => preloadReportIntent(tab.id)}
                            className={cn(
                                "flex-shrink-0 flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-extrabold transition-all border",
                                isActive
                                    ? "bg-emerald-700 text-white border-emerald-700 shadow-md"
                                    : "bg-white text-slate-500 border-slate-100"
                            )}
                        >
                            <Icon size={18} active={isActive} />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* Main Content Area */}
            {/*
              Entrance uses opacity + y only (no `scale`). A `scale` transform
              continuously changes the rendered size of descendants while it
              animates, which makes recharts' ResponsiveContainer ResizeObserver
              fire repeatedly and can trigger an infinite render loop
              (React error #185) — most visible for the board role, which lands
              directly on this dashboard.
            */}
            <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: [0.19, 1, 0.22, 1] }}
            >
                {renderContent()}
            </motion.div>
        </div>
    );
}
