'use client';

import { CircleHelp } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { HOUSING_STATUS_ICONS, normalizeHousingStatusLabel } from '@/components/ui/housingStatus';

type HousingBadgeTone = {
    container: string;
    icon: string;
};

const HOUSING_STATUS_STYLES: Record<string, HousingBadgeTone> = {
    'Unhoused': {
        container: 'bg-sky-50 text-sky-700 border-sky-200',
        icon: 'text-sky-500',
    },
    'Housed': {
        container: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: 'text-emerald-500',
    },
    'Temp. shelter': {
        container: 'bg-amber-50 text-amber-700 border-amber-200',
        icon: 'text-amber-500',
    },
    'RV or vehicle': {
        container: 'bg-slate-100 text-slate-700 border-slate-200',
        icon: 'text-slate-500',
    },
    Unknown: {
        container: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: 'text-slate-400',
    },
};

interface HousingStatusBadgeProps {
    housingStatus?: string | null;
    className?: string;
}

export function HousingStatusBadge({ housingStatus, className }: HousingStatusBadgeProps) {
    const normalizedStatus = normalizeHousingStatusLabel(housingStatus);
    const tone = HOUSING_STATUS_STYLES[normalizedStatus] || HOUSING_STATUS_STYLES.Unknown;
    const Icon = HOUSING_STATUS_ICONS[normalizedStatus] ?? CircleHelp;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                tone.container,
                className,
            )}
        >
            <Icon size={10} className={tone.icon} aria-hidden="true" />
            {normalizedStatus}
        </span>
    );
}
