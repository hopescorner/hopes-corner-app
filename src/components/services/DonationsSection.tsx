'use client';

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Save,
    Trash2,
    Pencil,
    ChevronLeft,
    ChevronRight,
    Utensils,
    Copy,
    ChevronDown,
    ChevronUp,
    Clock,
    Plus,
    Search,
    X,
    Heart,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useDonationsStore, DonationRecord } from '@/stores/useDonationsStore';
import { DonationTypeEnum } from '@/types/database';
import {
    calculateServings,
    calculateDonationValue,
    deriveDonationDateKey,
    formatDonationCurrency,
    formatProteinAndCarbsClipboardText,
    formatDonationsClipboardText,
    formatDonationsClipboardHtml,
    DENSITY_SERVINGS,
    normalizeDonationDisplay,
    normalizeDonationKey,
    getDonorSuggestions,
    getItemSuggestions,
} from '@/lib/utils/donationUtils';
import { todayPacificDateString, pacificDateStringFrom, formatTimeInPacific } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import { useShallow } from 'zustand/react/shallow';

// Helper to safely format a date string (YYYY-MM-DD) for display
const formatDisplayDate = (dateString: string) => {
    // Parse as local date by appending time to avoid UTC issues
    const date = new Date(dateString + 'T12:00:00');
    if (isNaN(date.getTime())) return dateString;
    return date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
};

// Helper to safely format record time
const formatRecordTime = (record: DonationRecord) => {
    const timestamp = record.createdAt || record.donatedAt;
    if (!timestamp) return '';
    return formatTimeInPacific(timestamp, { hour: '2-digit', minute: '2-digit' });
};

const DONATION_TYPES: DonationTypeEnum[] = [
    'Protein', 'Carbs', 'Vegetables', 'Fruit',
    'Veggie Protein', 'Deli Foods', 'Pastries', 'School Lunch'
];

const TYPE_BADGE_STYLES: Record<string, string> = {
    Protein: 'bg-rose-50 text-rose-700',
    Carbs: 'bg-amber-50 text-amber-700',
    Vegetables: 'bg-emerald-50 text-emerald-700',
    Fruit: 'bg-orange-50 text-orange-700',
    'Veggie Protein': 'bg-lime-50 text-lime-700',
    'Deli Foods': 'bg-slate-100 text-slate-700',
    Pastries: 'bg-amber-50 text-amber-800',
    'School Lunch': 'bg-emerald-50 text-emerald-700',
};

const typeBadgeClass = (type: string) =>
    TYPE_BADGE_STYLES[type] ?? 'bg-emerald-50 text-emerald-700';

const LASD_DONOR = 'LASD';

export interface LasdQuickAddItem {
    itemName: string;
    type: DonationTypeEnum;
    imageSrc: string;
    tileClassName: string;
}

const LASD_TILE_CLASS = 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40';

export const LASD_QUICK_ADD_ITEMS: LasdQuickAddItem[] = [
    { itemName: 'Apples', type: 'Fruit', imageSrc: '/images/donations/apples.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Bananas', type: 'Fruit', imageSrc: '/images/donations/bananas.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Peaches', type: 'Fruit', imageSrc: '/images/donations/peaches.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Pears', type: 'Fruit', imageSrc: '/images/donations/pears.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Oranges', type: 'Fruit', imageSrc: '/images/donations/oranges.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Carrots', type: 'Fruit', imageSrc: '/images/donations/carrots.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Mixed Veggies', type: 'Vegetables', imageSrc: '/images/donations/mixed-veggies.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'Milk', type: 'Protein', imageSrc: '/images/donations/milk.webp', tileClassName: LASD_TILE_CLASS },
    { itemName: 'School Lunches', type: 'School Lunch', imageSrc: '/images/donations/school-lunches.webp', tileClassName: LASD_TILE_CLASS },
];

// Interface for grouped donation items
export interface GroupedDonation {
    key: string; // "type|itemName" for grouping
    type: string;
    itemName: string;
    entries: DonationRecord[];
    totalTrays: number;
    totalWeight: number;
    totalServings: number;
}

// Group donations by type and item name
export const groupDonationsByItem = (records: DonationRecord[]): GroupedDonation[] => {
    const groups = new Map<string, GroupedDonation>();

    for (const record of records) {
        const itemName = normalizeDonationKey(record.itemName);
        const type = record.type || '';
        const key = `${type}|${itemName}`;

        if (!groups.has(key)) {
            groups.set(key, {
                key,
                type,
                itemName: normalizeDonationDisplay(record.itemName),
                entries: [],
                totalTrays: 0,
                totalWeight: 0,
                totalServings: 0
            });
        }

        const group = groups.get(key)!;
        group.entries.push(record);
        group.totalTrays += Number(record.trays) || 0;
        group.totalWeight += Number(record.weightLbs) || 0;
        group.totalServings += Number(record.servings) || 0;
    }

    // Sort groups by type then by item name
    return Array.from(groups.values()).sort((a, b) => {
        if (a.type !== b.type) return a.type.localeCompare(b.type);
        return a.itemName.localeCompare(b.itemName);
    });
};

// Quick select item with associated donor info + last template for full fill.
export interface QuickSelectItem {
    itemName: string;
    donor: string;
    type?: string;
    density?: 'light' | 'medium' | 'high';
    temperature?: string;
    trays?: number;
    weightLbs?: number;
}

// Interface for donor-level grouping
export interface DonorGroup {
    donor: string;
    entries: DonationRecord[];
    itemGroups: GroupedDonation[];
    totalWeight: number;
    totalTrays: number;
    totalServings: number;
}

// Group donations by donor, then by type+itemName within each donor
export const groupDonationsByDonor = (records: DonationRecord[]): DonorGroup[] => {
    const donorMap = new Map<string, DonationRecord[]>();

    for (const record of records) {
        const donorKey = normalizeDonationKey(record.donor) || '__no_donor__';
        if (!donorMap.has(donorKey)) {
            donorMap.set(donorKey, []);
        }
        donorMap.get(donorKey)!.push(record);
    }

    const groups: DonorGroup[] = [];
    for (const [, donorRecords] of donorMap) {
        const displayDonor = normalizeDonationDisplay(donorRecords[0].donor || '');
        const itemGroups = groupDonationsByItem(donorRecords);

        groups.push({
            donor: displayDonor,
            entries: donorRecords,
            itemGroups,
            totalWeight: donorRecords.reduce((sum, r) => sum + (Number(r.weightLbs) || 0), 0),
            totalTrays: donorRecords.reduce((sum, r) => sum + (Number(r.trays) || 0), 0),
            totalServings: donorRecords.reduce((sum, r) => sum + (Number(r.servings) || 0), 0),
        });
    }

    // Sort: named donors first (alphabetically), then unnamed
    return groups.sort((a, b) => {
        if (!a.donor && b.donor) return 1;
        if (a.donor && !b.donor) return -1;
        return a.donor.localeCompare(b.donor);
    });
};

// Get unique recent item names (with most-recent donor) for quick selection.
// Precomputes timestamps once so sorting is O(n log n) on numbers instead of
// re-parsing date strings on every comparison.
export const getRecentItemNames = (records: DonationRecord[], limit = 6): QuickSelectItem[] => {
    const seen = new Set<string>();
    const recent: QuickSelectItem[] = [];

    const withTime = records.map((record) => ({
        record,
        time: new Date(record.donatedAt || record.createdAt || 0).getTime(),
    }));
    withTime.sort((a, b) => b.time - a.time);

    for (const { record } of withTime) {
        const name = normalizeDonationDisplay(record.itemName);
        const key = normalizeDonationKey(record.itemName);
        if (key && !seen.has(key)) {
            seen.add(key);
            recent.push({
                itemName: name,
                donor: normalizeDonationDisplay((record as any).donor),
                type: record.type || undefined,
                density: record.density as 'light' | 'medium' | 'high' | undefined,
                temperature: record.temperature || undefined,
                trays: Number(record.trays) || undefined,
                weightLbs: Number(record.weightLbs ?? (record as any).weight_lbs) || undefined,
            });
            if (recent.length >= limit) break;
        }
    }

    return recent;
};

export const appendFahrenheit = (value: string): string => {
    const trimmed = (value || '').trim();
    if (!trimmed) return trimmed;
    if (trimmed.includes('°')) return value;
    return `${trimmed}°F`;
};

// Grouped Donation Card Component
const GroupedDonationCard = memo(function GroupedDonationCard({
    group,
    onEdit,
    onDelete,
    onDuplicate,
    duplicatingId,
}: {
    group: GroupedDonation;
    onEdit: (record: DonationRecord) => void;
    onDelete: (record: DonationRecord) => void;
    onDuplicate: (record: DonationRecord) => void;
    duplicatingId?: string | null;
}) {
    const [isExpanded, setIsExpanded] = useState(group.entries.length === 1);
    const hasMultipleEntries = group.entries.length > 1;
    const expandId = `donation-entries-${group.key.replace(/[^a-zA-Z0-9]/g, '-')}`;

    return (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Group Header - always visible */}
            <div className="p-4 flex justify-between items-start gap-3">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn('px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider', typeBadgeClass(group.type))}>
                            {group.type}
                        </span>
                        {hasMultipleEntries && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {group.entries.length} entries
                            </span>
                        )}
                    </div>
                    <h4 className="font-bold text-slate-900 mt-1 text-lg">{group.itemName}</h4>
                    <div className="text-sm text-slate-600 mt-1 flex gap-4 flex-wrap">
                        <span className="font-semibold">{group.totalWeight.toFixed(1)} lbs total</span>
                        {group.totalTrays > 0 && (
                            <span className="font-semibold">{group.totalTrays} trays total</span>
                        )}
                        {group.totalServings > 0 && (
                            <span className="text-emerald-600 font-semibold">~{group.totalServings} servings</span>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    {hasMultipleEntries && (
                        <button
                            type="button"
                            onClick={() => setIsExpanded((v) => !v)}
                            aria-expanded={isExpanded}
                            aria-controls={expandId}
                            aria-label={isExpanded ? 'Collapse entries' : 'Expand entries'}
                            className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-slate-100 rounded-lg transition-colors text-slate-500 focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => onDuplicate(group.entries[0])}
                        disabled={duplicatingId === group.entries[0]?.id}
                        className="min-h-[48px] px-4 flex items-center gap-1.5 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60"
                        aria-label="Duplicate entry"
                        title="Duplicate entry for today"
                    >
                        <Plus size={16} /> Duplicate
                    </button>
                    {!hasMultipleEntries && (
                        <>
                            <button
                                type="button"
                                onClick={() => onEdit(group.entries[0])}
                                className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-emerald-50 text-emerald-700 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                                aria-label="Edit entry"
                            >
                                <Pencil size={18} />
                            </button>
                            <button
                                type="button"
                                onClick={() => onDelete(group.entries[0])}
                                className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-red-50 text-red-600 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-red-600"
                                aria-label="Delete entry"
                            >
                                <Trash2 size={18} />
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Expanded Individual Entries */}
            {isExpanded && hasMultipleEntries && (
                <div id={expandId} className="border-t border-slate-100 bg-slate-50/50">
                    {group.entries.map((entry, idx) => (
                        <div
                            key={entry.id}
                            className={cn(
                                'px-4 py-3 flex justify-between items-center gap-3 hover:bg-white transition-colors',
                                idx !== group.entries.length - 1 && 'border-b border-slate-100'
                            )}
                        >
                            <div className="flex items-center gap-4 flex-wrap min-w-0">
                                <div className="flex items-center gap-1 text-xs text-slate-600">
                                    <Clock size={12} />
                                    {formatRecordTime(entry)}
                                </div>
                                <div className="text-sm text-slate-700">
                                    <span className="font-medium">{Number(entry.weightLbs || 0).toFixed(1)} lbs</span>
                                    {Number(entry.trays) > 0 && (
                                        <span className="ml-3">{entry.trays} {entry.trays === 1 ? 'tray' : 'trays'}</span>
                                    )}
                                </div>
                                {entry.donor && (
                                    <span className="text-xs text-slate-600">• {entry.donor}</span>
                                )}
                                {entry.temperature && (
                                    <span className="text-xs text-slate-600">• {entry.temperature}</span>
                                )}
                            </div>
                            <div className="flex gap-1 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => onDuplicate(entry)}
                                    disabled={duplicatingId === entry.id}
                                    className="min-h-[48px] px-3 flex items-center gap-1 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60"
                                    aria-label="Duplicate entry"
                                    title="Duplicate entry for today"
                                >
                                    <Plus size={14} /> Duplicate
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onEdit(entry)}
                                    className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-emerald-50 text-emerald-700 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                                    aria-label="Edit entry"
                                >
                                    <Pencil size={18} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onDelete(entry)}
                                    className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-red-50 text-red-600 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-red-600"
                                    aria-label="Delete entry"
                                >
                                    <Trash2 size={18} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
});

// Donor Group Card Component — groups all items from the same donor
const DonorGroupCard = memo(function DonorGroupCard({
    donorGroup,
    expanded,
    onToggle,
    onEdit,
    onDelete,
    onDuplicate,
    duplicatingId,
}: {
    donorGroup: DonorGroup;
    expanded: boolean;
    onToggle: () => void;
    onEdit: (record: DonationRecord) => void;
    onDelete: (record: DonationRecord) => void;
    onDuplicate: (record: DonationRecord) => void;
    duplicatingId?: string | null;
}) {
    const donorLabel = donorGroup.donor || 'Unknown Donor';
    const regionId = `donor-items-${(donorGroup.donor || 'unknown').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`;

    return (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {/* Donor Header */}
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={expanded}
                aria-controls={regionId}
                aria-label={expanded ? 'Collapse donor group' : 'Expand donor group'}
                className="w-full px-5 py-4 flex justify-between items-center gap-3 hover:bg-slate-50 transition-colors border-b border-slate-100 text-left focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
                <span className="flex items-center gap-3 min-w-0">
                    <span aria-hidden="true" className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-extrabold text-sm uppercase shrink-0">
                        {donorLabel.charAt(0)}
                    </span>
                    <span className="min-w-0">
                        <span className="block font-bold text-slate-900 text-base truncate">{donorLabel}</span>
                        <span className="flex items-center gap-3 text-xs text-slate-500 mt-0.5 flex-wrap">
                            <span>{donorGroup.entries.length} item{donorGroup.entries.length !== 1 ? 's' : ''}</span>
                            <span className="font-semibold">{donorGroup.totalWeight.toFixed(1)} lbs</span>
                            {donorGroup.totalTrays > 0 && <span>{donorGroup.totalTrays} trays</span>}
                            {donorGroup.totalServings > 0 && (
                                <span className="text-emerald-600 font-semibold">~{donorGroup.totalServings} servings</span>
                            )}
                        </span>
                    </span>
                </span>
                <span aria-hidden="true" className="text-slate-600 shrink-0">
                    {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
            </button>

            {/* Donor Items */}
            {expanded && (
                <div id={regionId} className="p-3 space-y-2 bg-slate-50/30">
                    {donorGroup.itemGroups.map((group) => (
                        <GroupedDonationCard
                            key={group.key}
                            group={group}
                            onEdit={onEdit}
                            onDelete={onDelete}
                            onDuplicate={onDuplicate}
                            duplicatingId={duplicatingId}
                        />
                    ))}
                </div>
            )}
        </div>
    );
});

// LASD Quick Add — tiles that prefill item, donor, and type in one tap.
const LasdQuickAdd = memo(function LasdQuickAdd({
    onSelect,
}: {
    onSelect: (item: LasdQuickAddItem) => void;
}) {
    return (
        <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">LASD Quick Add</p>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-slate-500">
                    {LASD_DONOR}
                </span>
            </div>
            <p className="text-xs text-slate-500 mb-2">
                Tap an item to fill the form, then add weight or trays.
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {LASD_QUICK_ADD_ITEMS.map((item) => (
                    <button
                        key={item.itemName}
                        type="button"
                        onClick={() => onSelect(item)}
                        aria-label={`Quick add ${item.itemName} from ${LASD_DONOR}`}
                        className={cn(
                            'min-h-[86px] flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-emerald-600 shadow-2xs',
                            item.tileClassName
                        )}
                    >
                        <img
                            src={item.imageSrc}
                            alt=""
                            width={44}
                            height={44}
                            decoding="async"
                            className="w-11 h-11 object-contain mix-blend-multiply pointer-events-none select-none"
                        />
                        <span className="text-[11px] sm:text-xs font-bold text-slate-800 leading-tight text-center">
                            {item.itemName}
                        </span>
                    </button>
                ))}
            </div>
        </div>
    );
});

// Quick Select Buttons Component
const QuickSelectItems = memo(function QuickSelectItems({
    recentItems,
    onSelect,
    currentValue
}: {
    recentItems: QuickSelectItem[];
    onSelect: (item: QuickSelectItem) => void;
    currentValue: string;
}) {
    if (recentItems.length === 0) return null;

    return (
        <div className="mt-2">
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">Quick Select</p>
            <div className="flex flex-wrap gap-2">
                {recentItems.map((item) => (
                    <button
                        key={item.itemName}
                        type="button"
                        onClick={() => onSelect(item)}
                        title={item.donor ? `Donor: ${item.donor}` : undefined}
                        className={cn(
                            'min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium transition-all border',
                            normalizeDonationKey(currentValue) === normalizeDonationKey(item.itemName)
                                ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200'
                        )}
                    >
                        {item.itemName}
                    </button>
                ))}
            </div>
        </div>
    );
});

interface DonationFormData {
    type: DonationTypeEnum;
    itemName: string;
    trays: string;
    weightLbs: string;
    density: 'medium' | 'high' | 'light';
    donor: string;
    temperature: string;
}

const EMPTY_FORM: DonationFormData = {
    type: 'Protein',
    itemName: '',
    trays: '',
    weightLbs: '',
    density: 'medium',
    donor: '',
    temperature: '',
};

function formDataFromRecord(record: DonationRecord | null): DonationFormData {
    if (!record) return { ...EMPTY_FORM };
    return {
        type: (record.type || 'Protein') as DonationTypeEnum,
        itemName: record.itemName || (record as any).item_name || '',
        trays: record.trays != null ? String(record.trays) : '',
        weightLbs: record.weightLbs != null && (record as any).weightLbs !== ''
            ? String(record.weightLbs)
            : ((record as any).weight_lbs != null ? String((record as any).weight_lbs) : ''),
        density: (record.density as DonationFormData['density']) || 'medium',
        donor: record.donor || '',
        temperature: record.temperature || '',
    };
}

// Isolated form so typing does not re-render the donation list.
const DonationForm = memo(function DonationForm({
    editingRecord,
    recentItems,
    itemSuggestions,
    donorSuggestions,
    saving,
    onSubmit,
    onCancelEdit,
}: {
    editingRecord: DonationRecord | null;
    recentItems: QuickSelectItem[];
    itemSuggestions: string[];
    donorSuggestions: string[];
    saving: boolean;
    onSubmit: (data: { type: DonationTypeEnum; itemName: string; trays: number; weightLbs: number; density: 'light' | 'medium' | 'high'; donor: string; temperature: string }) => Promise<void>;
    onCancelEdit: () => void;
}) {
    const [form, setForm] = useState<DonationFormData>(() => formDataFromRecord(editingRecord));
    const [error, setError] = useState<string | null>(null);
    const [showDetails, setShowDetails] = useState(() => editingRecord != null);
    const isEditing = editingRecord != null;
    const itemRef = useRef<HTMLInputElement>(null);
    const traysRef = useRef<HTMLInputElement>(null);
    const weightRef = useRef<HTMLInputElement>(null);

    const handleQuickSelect = useCallback((item: QuickSelectItem) => {
        setForm((prev) => ({
            ...prev,
            itemName: item.itemName,
            ...(item.donor ? { donor: item.donor } : {}),
            ...(item.type ? { type: item.type as DonationTypeEnum } : {}),
            ...(item.density ? { density: item.density } : {}),
            ...(item.temperature ? { temperature: item.temperature } : {}),
            ...(item.trays != null && item.trays > 0 ? { trays: String(item.trays) } : {}),
            ...(item.weightLbs != null && item.weightLbs > 0 ? { weightLbs: String(item.weightLbs) } : {}),
        }));
    }, []);

    const handleLasdQuickAdd = useCallback((item: LasdQuickAddItem) => {
        setError(null);
        setForm((prev) => ({
            ...prev,
            itemName: item.itemName,
            type: item.type,
            donor: LASD_DONOR,
        }));
    }, []);

    const handleItemKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            traysRef.current?.focus();
            traysRef.current?.select();
        }
    }, []);

    const handleTraysKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            weightRef.current?.focus();
            weightRef.current?.select();
        }
    }, []);

    const adjustTrays = useCallback((delta: number) => {
        setForm((prev) => {
            const current = Number(prev.trays);
            const base = Number.isFinite(current) ? current : 0;
            const next = Math.max(0, Math.round(base + delta));
            return { ...prev, trays: String(next) };
        });
    }, []);

    const adjustWeight = useCallback((delta: number) => {
        setForm((prev) => {
            const current = Number(prev.weightLbs);
            const base = Number.isFinite(current) ? current : 0;
            const next = Math.max(0, Math.round((base + delta) * 10) / 10);
            return { ...prev, weightLbs: String(next) };
        });
    }, []);

    const handleSubmit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        const itemName = form.itemName.trim();
        if (!itemName) {
            setError('Item name is required.');
            return;
        }
        const trays = Number(form.trays);
        const weight = Number(form.weightLbs);
        const safeTrays = Number.isFinite(trays) && trays > 0 ? trays : 0;
        const safeWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
        if (Number(form.trays) < 0 || Number(form.weightLbs) < 0) {
            setError('Trays and weight cannot be negative.');
            return;
        }
        if (safeTrays === 0 && safeWeight === 0) {
            setError('Enter trays or weight (at least one must be greater than 0).');
            return;
        }
        setError(null);
        await onSubmit({
            type: form.type,
            itemName,
            trays: safeTrays,
            weightLbs: safeWeight,
            density: form.density,
            donor: form.donor.trim(),
            temperature: form.temperature.trim(),
        });
        // Keep last item/donor (and amounts) loaded so staff can save
        // "another" batch with steppers instead of retyping. Focus trays
        // for the next amount.
        if (!isEditing) {
            requestAnimationFrame(() => {
                traysRef.current?.focus();
                traysRef.current?.select();
            });
        }
    }, [form, isEditing, onSubmit]);

    return (
        <form onSubmit={handleSubmit} noValidate className="bg-white p-4 lg:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
                <h3 className="font-bold text-slate-900">
                    {isEditing ? 'Edit Record' : 'Log New Item'}
                </h3>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setShowDetails((v) => !v)}
                        aria-expanded={showDetails}
                        aria-controls="donation-details"
                        className="lg:hidden min-h-[48px] px-3 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-600"
                    >
                        {showDetails ? 'Hide details' : 'Details'}
                    </button>
                    {isEditing && (
                        <button
                            type="button"
                            onClick={onCancelEdit}
                            className="min-h-[48px] px-3 text-xs font-bold text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-red-600 rounded-lg"
                        >
                            Cancel
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {error}
                </p>
            )}

            {!isEditing && <LasdQuickAdd onSelect={handleLasdQuickAdd} />}

            <div>
                <label htmlFor="donation-item" className="block text-xs font-bold text-slate-500 uppercase mb-1">Item Name</label>
                <input
                    id="donation-item"
                    ref={itemRef}
                    type="text"
                    required
                    list="donation-item-list"
                    onKeyDown={handleItemKeyDown}
                    className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base"
                    value={form.itemName}
                    onChange={e => setForm({ ...form, itemName: e.target.value })}
                    placeholder="e.g. Chicken breast"
                />
                <datalist id="donation-item-list">
                    {itemSuggestions.map((s) => (
                        <option key={s} value={s} />
                    ))}
                </datalist>
                {/* Quick Select for Recent Items */}
                <QuickSelectItems
                    recentItems={recentItems}
                    onSelect={handleQuickSelect}
                    currentValue={form.itemName}
                />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="donation-trays" className="block text-xs font-bold text-slate-500 uppercase mb-1">Trays</label>
                    <div className="flex gap-1.5">
                        <button
                            type="button"
                            onClick={() => adjustTrays(-1)}
                            aria-label="Decrease trays"
                            className="min-h-[48px] min-w-[48px] px-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-base font-bold text-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            −
                        </button>
                        <input
                            id="donation-trays"
                            ref={traysRef}
                            type="number"
                            min="0"
                            step="1"
                            inputMode="decimal"
                            onKeyDown={handleTraysKeyDown}
                            className="flex-1 min-w-0 min-h-[48px] p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base appearance-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={form.trays}
                            onChange={e => setForm({ ...form, trays: e.target.value })}
                            placeholder="0"
                        />
                        <button
                            type="button"
                            onClick={() => adjustTrays(1)}
                            aria-label="Increase trays"
                            className="min-h-[48px] min-w-[48px] px-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-base font-bold text-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            +
                        </button>
                    </div>
                </div>
                <div>
                    <label htmlFor="donation-weight" className="block text-xs font-bold text-slate-500 uppercase mb-1">Weight (lbs)</label>
                    <div className="flex gap-1.5">
                        <button
                            type="button"
                            onClick={() => adjustWeight(-0.5)}
                            aria-label="Decrease weight"
                            className="min-h-[48px] min-w-[48px] px-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-base font-bold text-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            −
                        </button>
                        <input
                            id="donation-weight"
                            ref={weightRef}
                            type="number"
                            min="0"
                            step="0.1"
                            inputMode="decimal"
                            className="flex-1 min-w-0 min-h-[48px] p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base appearance-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={form.weightLbs}
                            onChange={e => setForm({ ...form, weightLbs: e.target.value })}
                            placeholder="0.0"
                        />
                        <button
                            type="button"
                            onClick={() => adjustWeight(0.5)}
                            aria-label="Increase weight"
                            className="min-h-[48px] min-w-[48px] px-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-base font-bold text-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                        >
                            +
                        </button>
                    </div>
                </div>
            </div>
            <div>
                <label htmlFor="donation-donor" className="block text-xs font-bold text-slate-500 uppercase mb-1">Donor / Source</label>
                <input
                    id="donation-donor"
                    type="text"
                    list="donation-donor-list"
                    className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base"
                    value={form.donor}
                    onChange={e => setForm({ ...form, donor: e.target.value })}
                    placeholder="e.g., Waymo, LinkedIn, Anonymous"
                />
                <datalist id="donation-donor-list">
                    {donorSuggestions.map((d) => (
                        <option key={d} value={d} />
                    ))}
                </datalist>
            </div>
            <div id="donation-details" className={cn('space-y-4', !showDetails && 'hidden lg:block')}>
                <div className="grid sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="donation-type" className="block text-xs font-bold text-slate-500 uppercase mb-1">Type</label>
                    <select
                        id="donation-type"
                        className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 bg-slate-50 font-medium focus-visible:outline-2 focus-visible:outline-emerald-600"
                        value={form.type}
                        onChange={e => setForm({ ...form, type: e.target.value as DonationTypeEnum })}
                    >
                        {DONATION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                </div>
                <div>
                    <label htmlFor="donation-density" className="block text-xs font-bold text-slate-500 uppercase mb-1">Density</label>
                    <select
                        id="donation-density"
                        className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 bg-slate-50 font-medium focus-visible:outline-2 focus-visible:outline-emerald-600"
                        value={form.density}
                        onChange={e => setForm({ ...form, density: e.target.value as 'light' | 'medium' | 'high' })}
                    >
                        <option value="light">Light ({DENSITY_SERVINGS.light} servings)</option>
                        <option value="medium">Medium ({DENSITY_SERVINGS.medium} servings)</option>
                        <option value="high">High ({DENSITY_SERVINGS.high} servings)</option>
                    </select>
                </div>
                </div>
                <div>
                    <label htmlFor="donation-temperature" className="block text-xs font-bold text-slate-500 uppercase mb-1">Temperature (Optional)</label>
                    <div className="flex gap-2">
                        <input
                            id="donation-temperature"
                            type="text"
                            className="flex-1 min-h-[48px] p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base"
                            value={form.temperature}
                            onChange={e => setForm({ ...form, temperature: e.target.value })}
                            placeholder="e.g., 165°F, Hot, Cold"
                        />
                        <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, temperature: appendFahrenheit(prev.temperature) }))}
                            className="min-h-[48px] px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-sm font-bold text-slate-600 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                            title="Add °F symbol"
                        >
                            °F
                        </button>
                    </div>
                </div>
            </div>

            <button
                disabled={saving}
                type="submit"
                className="w-full min-h-[56px] py-3 rounded-xl font-bold text-white shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-emerald-800 lg:sticky lg:bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-10"
            >
                {isEditing ? <Pencil size={20} /> : <Save size={20} />}
                {saving ? 'Saving…' : isEditing ? 'Update Record' : 'Save Record'}
            </button>
        </form>
    );
});

const DeleteDonationDialog = memo(function DeleteDonationDialog({
    record,
    deleting,
    onCancel,
    onConfirm,
}: {
    record: DonationRecord;
    deleting: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onCancel();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onCancel]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <button
                type="button"
                aria-label="Close dialog"
                onClick={onCancel}
                className="absolute inset-0 bg-slate-900/50"
            />
            <div role="dialog" aria-modal="true" aria-labelledby="delete-donation-title" className="relative bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 space-y-4">
                <h3 id="delete-donation-title" className="font-bold text-slate-900 text-lg">Delete donation?</h3>
                <p className="text-sm text-slate-600">
                    Delete <span className="font-semibold text-slate-900">{record.itemName || 'this record'}</span>
                    {record.donor ? <> from <span className="font-semibold text-slate-900">{record.donor}</span></> : null}
                    {Number(record.weightLbs) > 0 ? <> ({Number(record.weightLbs).toFixed(1)} lbs)</> : null}?
                    This cannot be undone.
                </p>
                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={deleting}
                        className="flex-1 min-h-[44px] py-2.5 rounded-xl font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-slate-500"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={deleting}
                        className="flex-1 min-h-[44px] py-2.5 rounded-xl font-bold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-red-800"
                    >
                        {deleting ? 'Deleting…' : 'Delete'}
                    </button>
                </div>
            </div>
        </div>
    );
});

export const DonationsSection = () => {
    // Single shallow-selected subscription: form keystrokes (local state) no
    // longer re-render the list, and unrelated store flags don't either.
    const {
        donationRecords,
        addDonation,
        updateDonation,
        deleteDonation,
        storeIsLoaded,
        storeIsLoading,
    } = useDonationsStore(
        useShallow((s) => ({
            donationRecords: s.donationRecords,
            addDonation: s.addDonation,
            updateDonation: s.updateDonation,
            deleteDonation: s.deleteDonation,
            storeIsLoaded: s.isLoaded,
            storeIsLoading: s.isLoading,
        }))
    ) as {
        donationRecords: DonationRecord[];
        addDonation: ReturnType<typeof useDonationsStore.getState>['addDonation'];
        updateDonation: ReturnType<typeof useDonationsStore.getState>['updateDonation'];
        deleteDonation: ReturnType<typeof useDonationsStore.getState>['deleteDonation'];
        storeIsLoaded?: boolean;
        storeIsLoading?: boolean;
    };
    const records = donationRecords ?? [];
    // Unit-test mocks omit load flags; default to loaded so the list renders.
    const isLoaded = storeIsLoaded ?? true;
    const isLoadingList = (storeIsLoading ?? false) || !isLoaded;

    const [todayKey] = useState(() => todayPacificDateString());
    const [selectedDate, setSelectedDate] = useState(todayKey);
    const [donorQuery, setDonorQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState<'All' | DonationTypeEnum>('All');
    const [saving, setSaving] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<DonationRecord | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
    const [collapsedDonors, setCollapsedDonors] = useState<Set<string>>(() => new Set());
    const isToday = selectedDate === todayKey;

    // Single memo pipeline: one pass filters + totals, then grouping. Replaces
    // the previous four separate iterations over the day's records.
    const pipeline = useMemo(() => {
        const displayed: DonationRecord[] = [];
        let totalWeight = 0;
        let totalTrays = 0;
        let totalServings = 0;
        const donorKeys = new Set<string>();
        let yesterdayWeight = 0;
        const yesterdayDate = new Date(selectedDate + 'T12:00:00');
        yesterdayDate.setDate(yesterdayDate.getDate() - 1);
        let yesterdayKey = '';
        try { yesterdayKey = pacificDateStringFrom(yesterdayDate); } catch { yesterdayKey = ''; }
        for (const r of records) {
            const dk = deriveDonationDateKey(r);
            if (dk === yesterdayKey) yesterdayWeight += Number((r as any).weightLbs ?? (r as any).weight_lbs) || 0;
            if (dk !== selectedDate) continue;
            displayed.push(r as DonationRecord);
            totalWeight += Number((r as DonationRecord).weightLbs) || 0;
            totalTrays += Number((r as DonationRecord).trays) || 0;
            totalServings += Number((r as DonationRecord).servings) || 0;
            donorKeys.add(normalizeDonationKey((r as DonationRecord).donor));
        }

        const q = normalizeDonationKey(donorQuery);
        const filtered = displayed.filter((r) => {
            if (typeFilter !== 'All' && r.type !== typeFilter) return false;
            if (!q) return true;
            return (
                normalizeDonationKey(r.donor).includes(q)
                || normalizeDonationKey(r.itemName).includes(q)
                || normalizeDonationKey(r.type).includes(q)
            );
        });

        const donorGroups = groupDonationsByDonor(filtered);
        const itemGroups = groupDonationsByItem(displayed);
        const recentItems = getRecentItemNames(records, 6);
        const itemSuggestions = getItemSuggestions(records, 20);
        const donorSuggestions = getDonorSuggestions(records, 10);

        return {
            displayed,
            filtered,
            donorGroups,
            recentItems,
            itemSuggestions,
            donorSuggestions,
            yesterdayWeight,
            totals: {
                totalWeight,
                donationValue: calculateDonationValue(displayed as DonationRecord[]),
                totalTrays,
                totalServings,
                uniqueItems: itemGroups.length,
                uniqueDonors: donorKeys.size,
            },
        };
    }, [records, selectedDate, donorQuery, typeFilter]);

    const { displayed, filtered, donorGroups, recentItems, itemSuggestions, donorSuggestions, yesterdayWeight, totals } = pipeline;
    const isFiltering = donorQuery.trim() !== '' || typeFilter !== 'All';
    const touchStartX = useRef<number | null>(null);

    const showWithUndo = useCallback((msg: string, newId?: string) => {
        const t = toast as any;
        if (newId && typeof t.custom === 'function') {
            t.custom(
                (tt: any) => (
                    <div className="flex items-center gap-3 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg">
                        <span className="text-sm font-medium">{msg}</span>
                        <button
                            type="button"
                            onClick={async () => {
                                try { await deleteDonation(newId); } catch { /* noop */ }
                                t.dismiss?.(tt.id);
                            }}
                            className="min-h-[36px] px-3 text-sm font-bold bg-white/15 hover:bg-white/25 rounded-lg"
                        >
                            Undo
                        </button>
                    </div>
                ),
                { duration: 5000 },
            );
        } else {
            t.success(msg, { duration: 5000 });
        }
    }, [deleteDonation]);

    const editingRecord = useMemo(
        () => records.find((r) => r.id === editingId) ?? null,
        [records, editingId]
    );

    // Helpers
    const shiftDate = useCallback((offset: number) => {
        // Parse as local date by appending noon time to avoid UTC timezone issues
        setSelectedDate((prev) => {
            const date = new Date(prev + 'T12:00:00');
            date.setDate(date.getDate() + offset);
            return pacificDateStringFrom(date);
        });
    }, []);

    const goToday = useCallback(() => setSelectedDate(todayKey), [todayKey]);

    // Handlers
    const handleFormSubmit = useCallback(async (data: {
        type: DonationTypeEnum;
        itemName: string;
        trays: number;
        weightLbs: number;
        density: 'light' | 'medium' | 'high';
        donor: string;
        temperature: string;
    }) => {
        setSaving(true);
        try {
            const servings = calculateServings(data.type, data.weightLbs, data.trays, data.density);

            if (editingId) {
                await updateDonation(editingId, {
                    donation_type: data.type,
                    item_name: data.itemName,
                    trays: data.trays,
                    weight_lbs: data.weightLbs,
                    density: data.density,
                    donor: data.donor,
                    temperature: data.temperature,
                    servings,
                    date_key: selectedDate,
                    donated_at: new Date().toISOString()
                } as any);
                toast.success('Updated donation');
                setEditingId(null);
            } else {
                const created = await addDonation({
                    donation_type: data.type,
                    item_name: data.itemName,
                    trays: data.trays,
                    weight_lbs: data.weightLbs,
                    density: data.density,
                    donor: data.donor,
                    temperature: data.temperature,
                    servings,
                    date_key: selectedDate,
                    donated_at: new Date().toISOString()
                } as any);
                showWithUndo('Logged donation', (created as any)?.id);
            }
        } catch (err) {
            console.error(err);
            toast.error('Failed to save');
            throw err;
        } finally {
            setSaving(false);
        }
    }, [addDonation, editingId, selectedDate, showWithUndo, updateDonation]);

    const handleDeleteRequest = useCallback((record: DonationRecord) => {
        setDeleteTarget(record);
    }, []);

    const handleDuplicate = useCallback(async (record: DonationRecord) => {
        if (!record) return;
        setDuplicatingId(record.id);
        try {
            const trays = Number(record.trays) || 0;
            const weight = Number(record.weightLbs ?? (record as any).weight_lbs) || 0;
            const type = ((record.type || 'Protein') as DonationTypeEnum);
            const density = ((record.density as 'light' | 'medium' | 'high') || 'medium');
            const servings = calculateServings(type, weight, trays, density);
            const created = await addDonation({
                donation_type: type,
                item_name: normalizeDonationDisplay(record.itemName),
                trays,
                weight_lbs: weight,
                density,
                donor: normalizeDonationDisplay(record.donor),
                temperature: record.temperature || '',
                servings,
                date_key: selectedDate,
                donated_at: new Date().toISOString()
            } as any);
            showWithUndo('Duplicated donation', (created as any)?.id);
        } catch (err) {
            console.error(err);
            toast.error('Failed to duplicate');
        } finally {
            setDuplicatingId(null);
        }
    }, [addDonation, selectedDate, showWithUndo]);

    const handleConfirmDelete = useCallback(async () => {
        if (!deleteTarget) return;
        setDeletingId(deleteTarget.id);
        try {
            await deleteDonation(deleteTarget.id);
            if (editingId === deleteTarget.id) setEditingId(null);
            toast.success('Deleted');
            setDeleteTarget(null);
        } catch (err) {
            toast.error('Failed to delete');
        } finally {
            setDeletingId(null);
        }
    }, [deleteDonation, deleteTarget, editingId]);

    const handleEdit = useCallback((record: DonationRecord) => {
        setEditingId(record.id);
        setDeleteTarget((current) => (current?.id === record.id ? null : current));
        const scrollToForm = () => {
            (document.getElementById('donation-form') as unknown as { scrollIntoView?: (opts?: object) => void } | null)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        };
        if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(scrollToForm);
        else scrollToForm();
    }, []);

    const cancelEdit = useCallback(() => {
        setEditingId(null);
    }, []);

    // Copy to clipboard logic — full summary (all types + totals) as rich
    // HTML plus a plain-text fallback, so it pastes formatted into email
    // clients. Falls back to the legacy protein/carbs formatter when the
    // full one is unavailable (e.g. unit-test mocks).
    const handleCopySummary = useCallback(async () => {
        const fullFormatter = formatDonationsClipboardText as unknown as
            | ((records: DonationRecord[], summaryTotals: typeof totals, dateKey?: string) => string)
            | undefined;
        const htmlFormatter = formatDonationsClipboardHtml as unknown as
            | ((records: DonationRecord[], summaryTotals: typeof totals, dateKey?: string) => string)
            | undefined;
        const legacyFormatter = formatProteinAndCarbsClipboardText as unknown as
            | ((records: DonationRecord[]) => string)
            | undefined;
        const text = fullFormatter
            ? fullFormatter(displayed as DonationRecord[], totals, selectedDate)
            : legacyFormatter
                ? legacyFormatter(displayed as DonationRecord[])
                : '';
        try {
            const html = htmlFormatter ? htmlFormatter(displayed as DonationRecord[], totals, selectedDate) : undefined;
            const canWriteRich = Boolean(html)
                && typeof navigator.clipboard?.write === 'function'
                && typeof ClipboardItem !== 'undefined';
            if (canWriteRich) {
                try {
                    await navigator.clipboard.write([
                        new ClipboardItem({
                            'text/plain': new Blob([text], { type: 'text/plain' }),
                            'text/html': new Blob([html as string], { type: 'text/html' }),
                        }),
                    ]);
                } catch {
                    // Rich write rejected (permissions, browser support) — fall back to plain text
                    await navigator.clipboard.writeText(text);
                }
            } else {
                await navigator.clipboard.writeText(text);
            }
            toast.success('Copied summary to clipboard');
        } catch (err) {
            toast.error('Failed to copy');
        }
    }, [displayed, totals, selectedDate]);

    const toggleDonor = useCallback((donorKey: string) => {
        setCollapsedDonors((prev) => {
            const next = new Set(prev);
            if (next.has(donorKey)) next.delete(donorKey);
            else next.add(donorKey);
            return next;
        });
    }, []);

    const expandAllDonors = useCallback(() => setCollapsedDonors(new Set()), []);
    const collapseAllDonors = useCallback(() => {
        setCollapsedDonors(new Set(donorGroups.map((g) => g.donor || '__unknown__')));
    }, [donorGroups]);

    useEffect(() => {
        // Drop collapsed keys that no longer exist after filtering.
        setCollapsedDonors((prev) => {
            if (prev.size === 0) return prev;
            const valid = new Set(donorGroups.map((g) => g.donor || '__unknown__'));
            let changed = false;
            const next = new Set<string>();
            for (const k of prev) {
                if (valid.has(k)) next.add(k);
                else changed = true;
            }
            return changed ? next : prev;
        });
    }, [donorGroups]);

    const clearFilters = useCallback(() => {
        setDonorQuery('');
        setTypeFilter('All');
    }, []);

    return (
        <div className="space-y-6 max-w-7xl mx-auto">
            {/* Header / Date Nav */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 lg:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                    <div className="p-3 rounded-xl bg-emerald-100 text-emerald-600 shrink-0">
                        <Utensils size={24} />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-2xl font-bold text-slate-900">
                            Donations
                        </h2>
                        <p className="text-slate-500 text-sm">
                            Track trays and prepared food
                        </p>
                    </div>
                </div>
                <div
                    className="flex items-center justify-between gap-1.5 bg-slate-50 p-2 rounded-2xl border border-slate-200 touch-pan-y lg:justify-end"
                    onTouchStart={(e) => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
                    onTouchEnd={(e) => {
                        const startX = touchStartX.current;
                        const endX = e.changedTouches[0]?.clientX ?? null;
                        touchStartX.current = null;
                        if (startX == null || endX == null) return;
                        const dx = endX - startX;
                        if (Math.abs(dx) < 50) return;
                        shiftDate(dx < 0 ? 1 : -1);
                    }}
                >
                    <button type="button" onClick={() => shiftDate(-1)} className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-white rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600" title="Previous day" aria-label="Previous day"><ChevronLeft size={24} /></button>
                    <div className="flex flex-col items-center gap-0.5 min-w-0 px-1">
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-center text-sm sm:text-base">{formatDisplayDate(selectedDate)}</span>
                            {!isToday && (
                                <button
                                    type="button"
                                    onClick={goToday}
                                    className="px-3 py-1.5 min-h-[36px] text-xs font-bold bg-emerald-100 text-emerald-700 rounded-xl hover:bg-emerald-200 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                                >
                                    Today
                                </button>
                            )}
                        </div>
                        {yesterdayWeight > 0 && (
                            <span className="text-xs font-medium text-slate-500">Yesterday: {yesterdayWeight.toFixed(1)} lbs</span>
                        )}
                    </div>
                    <button type="button" onClick={() => shiftDate(1)} className="min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-white rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600" title="Next day" aria-label="Next day"><ChevronRight size={24} /></button>
                </div>
            </div>

            {/* Search + type filter */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
                <div className="relative">
                    <Search size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="search"
                        aria-label="Search donations"
                        value={donorQuery}
                        onChange={(e) => setDonorQuery(e.target.value)}
                        placeholder="Search donors or items..."
                        className="w-full pl-10 pr-10 py-3 min-h-[48px] rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-base"
                    />
                    {donorQuery && (
                        <button
                            type="button"
                            onClick={() => setDonorQuery('')}
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by donation type">
                    {(['All', ...DONATION_TYPES] as const).map((t) => (
                        <button
                            key={t}
                            type="button"
                            aria-pressed={typeFilter === t}
                            onClick={() => setTypeFilter(t)}
                            className={cn(
                                'shrink-0 px-4 py-2 min-h-[44px] rounded-full text-xs font-bold border transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600',
                                typeFilter === t
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700'
                            )}
                        >
                            {t}
                        </button>
                    ))}
                </div>
                {isFiltering && (
                    <div className="flex items-center justify-between gap-3 text-xs">
                        <p className="text-slate-500 font-medium" aria-live="polite">
                            Showing {filtered.length} of {displayed.length} records
                        </p>
                        <button
                            type="button"
                            onClick={clearFilters}
                            className="font-bold text-emerald-700 hover:underline min-h-[32px] px-2 focus-visible:outline-2 focus-visible:outline-emerald-600 rounded-lg"
                        >
                            Clear filters
                        </button>
                    </div>
                )}
            </div>

            {/* Daily Summary */}
            {displayed.length > 0 && (
                <div className="rounded-xl p-3 lg:p-4 bg-emerald-50 border border-emerald-200 sticky top-2 z-20 shadow-sm">
                    <div className="flex flex-wrap gap-x-3 gap-y-3 items-center justify-center lg:gap-6">
                        <div className="flex-1 basis-24 text-center">
                            <p className="text-lg lg:text-2xl font-bold text-slate-900">{totals.totalWeight.toFixed(1)}</p>
                            <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">lbs total</p>
                        </div>
                        <div className="flex-1 basis-24 text-center">
                            <p className="text-lg lg:text-2xl font-bold text-emerald-700">{formatDonationCurrency(totals.donationValue)}</p>
                            <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">donation value</p>
                        </div>
                        {totals.totalTrays > 0 && (
                            <div className="flex-1 basis-24 text-center">
                                <p className="text-lg lg:text-2xl font-bold text-slate-900">{totals.totalTrays}</p>
                                <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">trays</p>
                            </div>
                        )}
                        {totals.totalServings > 0 && (
                            <div className="flex-1 basis-24 text-center">
                                <p className="text-lg lg:text-2xl font-bold text-emerald-600">~{totals.totalServings}</p>
                                <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">servings</p>
                            </div>
                        )}
                        <div className="flex-1 basis-24 text-center">
                            <p className="text-lg lg:text-2xl font-bold text-slate-900">{totals.uniqueItems}</p>
                            <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">unique items</p>
                        </div>
                        <div className="flex-1 basis-24 text-center">
                            <p className="text-lg lg:text-2xl font-bold text-slate-900">{totals.uniqueDonors}</p>
                            <p className="text-[10px] lg:text-xs font-medium text-slate-500 uppercase">donors</p>
                        </div>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                {/* Form Side */}
                <div className="lg:col-span-5 lg:sticky lg:top-4">
                    <div id="donation-form" className="scroll-mt-4">
                        <DonationForm
                            key={editingId ?? 'new'}
                            editingRecord={editingRecord}
                            recentItems={recentItems}
                            itemSuggestions={itemSuggestions}
                            donorSuggestions={donorSuggestions}
                            saving={saving}
                            onSubmit={handleFormSubmit}
                            onCancelEdit={cancelEdit}
                        />
                    </div>
                </div>

                {/* List Side */}
                <div className="lg:col-span-7 space-y-4 min-w-0">
                    {displayed.length > 0 && (
                        <div className="flex justify-between items-center gap-2 flex-wrap">
                            {donorGroups.length > 1 ? (
                                <div className="flex gap-1 text-xs">
                                    <button type="button" onClick={expandAllDonors} className="font-bold text-slate-500 hover:text-slate-800 px-2 py-1 min-h-[32px] rounded-md focus-visible:outline-2 focus-visible:outline-emerald-600">
                                        Expand all
                                    </button>
                                    <span aria-hidden="true" className="text-slate-200 self-center">|</span>
                                    <button type="button" onClick={collapseAllDonors} className="font-bold text-slate-500 hover:text-slate-800 px-2 py-1 min-h-[32px] rounded-md focus-visible:outline-2 focus-visible:outline-emerald-600">
                                        Collapse all
                                    </button>
                                </div>
                            ) : <span />}
                            <button type="button" onClick={handleCopySummary} className="min-h-[36px] text-xs font-bold text-emerald-600 flex items-center gap-1 hover:bg-emerald-50 px-2 py-1 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600">
                                <Copy size={14} /> Copy Summary
                            </button>
                        </div>
                    )}

                    <div className="space-y-4">
                        {isLoadingList ? (
                            <div aria-label="Loading donations" className="space-y-4">
                                {[0, 1, 2].map((i) => (
                                    <div key={i} className="h-24 w-full animate-pulse rounded-2xl bg-slate-100" />
                                ))}
                            </div>
                        ) : displayed.length === 0 ? (
                            <div className="flex min-h-[320px] lg:min-h-[480px] h-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
                                <div className="mb-4 rounded-2xl border border-slate-100 bg-white p-4 text-emerald-700 shadow-sm">
                                    <Heart size={28} strokeWidth={1.75} aria-hidden="true" />
                                </div>
                                <p className="text-base font-bold text-slate-500">No records for this date</p>
                                <p className="mt-1 text-sm text-slate-600">Add donations using the form on the left</p>
                            </div>
                        ) : filtered.length === 0 ? (
                            <div className="flex min-h-[320px] lg:min-h-[480px] h-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
                                <div className="mb-4 rounded-2xl border border-slate-100 bg-white p-4 text-slate-400 shadow-sm">
                                    <Search size={28} strokeWidth={1.75} aria-hidden="true" />
                                </div>
                                <p className="text-base font-bold text-slate-500">No donations match these filters</p>
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="mt-3 min-h-[40px] px-4 rounded-xl text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600"
                                >
                                    Clear filters
                                </button>
                            </div>
                        ) : (
                            // Donor-grouped view
                            donorGroups.map((donorGroup) => {
                                const donorKey = donorGroup.donor || '__unknown__';
                                return (
                                    <DonorGroupCard
                                        key={donorKey}
                                        donorGroup={donorGroup}
                                        expanded={!collapsedDonors.has(donorKey)}
                                        onToggle={() => toggleDonor(donorKey)}
                                        onEdit={handleEdit}
                                        onDelete={handleDeleteRequest}
                                        onDuplicate={handleDuplicate}
                                        duplicatingId={duplicatingId}
                                    />
                                );
                            })
                        )}
                    </div>
                </div>
            </div>

            {deleteTarget && (
                <DeleteDonationDialog
                    record={deleteTarget}
                    deleting={deletingId === deleteTarget.id}
                    onCancel={() => (deletingId ? null : setDeleteTarget(null))}
                    onConfirm={handleConfirmDelete}
                />
            )}
        </div>
    );
};
