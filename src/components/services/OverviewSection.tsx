'use client';

import {
    Users,
    Utensils,
    ShowerHead,
    WashingMachine,
    Clock,
    Bike,
    History
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';

interface MetricCardProps {
    title: string;
    value: string | number;
    subtitle?: string;
    icon: any;
    iconBg: string;
    iconColor: string;
}

function MetricCard({ title, value, subtitle, icon: Icon, iconBg, iconColor }: MetricCardProps) {
    return (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 flex items-start gap-4">
            <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center p-2.5 shadow-sm", iconBg)}>
                <Icon size={24} className={iconColor} />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-600 mb-1">
                    {title}
                </p>
                <p className="text-3xl font-extrabold text-slate-900 tracking-tight">
                    {value}
                </p>
                {subtitle && (
                    <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                        {subtitle}
                    </p>
                )}
            </div>
        </div>
    );
}

interface QuickLinkProps {
    title: string;
    description: string;
    icon: any;
    color: string;
    onClick: () => void;
}

function QuickLink({ title, description, icon: Icon, color, onClick }: QuickLinkProps) {
    return (
        <button
            onClick={onClick}
            className={cn(
                "group p-5 rounded-2xl border text-left transition-all hover:shadow-xl hover:-translate-y-1 active:scale-[0.98]",
                color
            )}
        >
            <div className="w-10 h-10 rounded-full bg-white/50 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <Icon size={20} />
            </div>
            <h4 className="text-base font-extrabold tracking-tight mb-1">{title}</h4>
            <p className="text-sm font-medium opacity-80 leading-relaxed">{description}</p>
        </button>
    );
}

export function OverviewSection({
    metrics,
    setActiveTab
}: {
    metrics: any,
    setActiveTab: (tab: string) => void
}) {
    return (
        <div className="space-y-8">
            {/* Primary Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <MetricCard
                    title="Guests on file"
                    value={metrics.totalGuests}
                    subtitle={metrics.housingStatusSummary}
                    icon={Users}
                    iconBg="bg-emerald-50"
                    iconColor="text-emerald-700"
                />
                <MetricCard
                    title="Meals served today"
                    value={metrics.mealsToday}
                    subtitle="All meals excluding lunch bags"
                    icon={Utensils}
                    iconBg="bg-emerald-50"
                    iconColor="text-emerald-700"
                />
                <MetricCard
                    title="Unique guests served"
                    value={metrics.uniqueGuestsToday}
                    subtitle={`${metrics.mealsToday} total meals provided`}
                    icon={Users}
                    iconBg="bg-emerald-50"
                    iconColor="text-emerald-700"
                />
                <MetricCard
                    title="Showers completed"
                    value={metrics.showersDone}
                    subtitle={`${metrics.showersActive} currently in progress`}
                    icon={ShowerHead}
                    iconBg="bg-emerald-50"
                    iconColor="text-emerald-700"
                />
                <MetricCard
                    title="Laundry loads completed"
                    value={metrics.laundryTotal}
                    subtitle={`${metrics.laundryActive} active loads in progress`}
                    icon={WashingMachine}
                    iconBg="bg-emerald-50"
                    iconColor="text-emerald-700"
                />
                <MetricCard
                    title="Shower waitlist"
                    value={metrics.showerWaitlist}
                    subtitle={metrics.showerWaitlist > 0 ? "Potential high demand today" : "No one waiting"}
                    icon={Clock}
                    iconBg={metrics.showerWaitlist > 0 ? "bg-amber-50" : "bg-slate-50"}
                    iconColor={metrics.showerWaitlist > 0 ? "text-amber-700" : "text-slate-600"}
                />
            </div>

            {/* Large Quick Access Blocks */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <QuickLink
                    title="Shower List"
                    description={`${metrics.showersActive} active · ${metrics.showersDone} completed`}
                    icon={ShowerHead}
                    color="bg-white border-slate-200 text-slate-900 hover:border-emerald-300 hover:bg-emerald-50/40"
                    onClick={() => setActiveTab('showers')}
                />
                <QuickLink
                    title="Laundry Board"
                    description={`${metrics.laundryActive} loads in progress · ${metrics.laundryTotal} total`}
                    icon={WashingMachine}
                    color="bg-white border-slate-200 text-slate-900 hover:border-emerald-300 hover:bg-emerald-50/40"
                    onClick={() => setActiveTab('laundry')}
                />
                <QuickLink
                    title="Bicycle Queue"
                    description={`${metrics.bicyclesPending} pending repairs · ${metrics.bicyclesCompletedThisWeek} completed this week`}
                    icon={Bike}
                    color="bg-white border-slate-200 text-slate-900 hover:border-emerald-300 hover:bg-emerald-50/40"
                    onClick={() => setActiveTab('bicycles')}
                />
                <QuickLink
                    title="Service Timeline"
                    description={`${metrics.timelineCount} events recorded today`}
                    icon={History}
                    color="bg-white border-slate-200 text-slate-900 hover:border-emerald-300 hover:bg-emerald-50/40"
                    onClick={() => setActiveTab('timeline')}
                />
            </div>
        </div>
    );
}
