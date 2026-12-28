'use client';

import { useState, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Bike, Clock, CheckCircle, Wrench, Trash2, ChevronDown, ChevronUp,
    ChevronLeft, ChevronRight, GripVertical, LayoutGrid, List
} from 'lucide-react';
import { useServicesStore } from '@/stores/useServicesStore';
import { useServicesDateLoad } from '@/hooks/useDateLoad';
import { DateLoadStatus } from './DateLoadStatus';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { getGuestsMap } from '@/lib/utils/guestLookup';
import { todayPacificDateString, pacificDateStringFrom } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';
import { CompactWaiverIndicator } from '@/components/ui/CompactWaiverIndicator';
import { useIsMobile } from '@/hooks/useIsMobile';
import { ReminderIndicator } from '@/components/ui/ReminderIndicator';
import { BICYCLE_REPAIR_STATUS } from '@/lib/constants/constants';

const STATUS_COLUMNS = [
    {
        id: BICYCLE_REPAIR_STATUS.PENDING,
        title: 'Pending',
        icon: Clock,
        color: 'text-amber-600',
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        badgeClass: 'bg-amber-100 text-amber-700'
    },
    {
        id: BICYCLE_REPAIR_STATUS.IN_PROGRESS,
        title: 'In Progress',
        icon: Wrench,
        color: 'text-blue-600',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        badgeClass: 'bg-blue-100 text-blue-700'
    },
    {
        id: BICYCLE_REPAIR_STATUS.DONE,
        title: 'Done',
        icon: CheckCircle,
        color: 'text-emerald-600',
        bg: 'bg-emerald-50',
        border: 'border-emerald-200',
        badgeClass: 'bg-emerald-100 text-emerald-700'
    },
];

export function BicycleSection() {
    const bicycleRecords = useServicesStore((s) => s.bicycleRecords);
    const updateBicycleRecord = useServicesStore((s) => s.updateBicycleRecord);
    const deleteBicycleRecord = useServicesStore((s) => s.deleteBicycleRecord);
    const guests = useGuestsStore((s) => s.guests);

    // View mode state — phones default to list unless staff switch to board
    const isMobile = useIsMobile();
    const [viewModeOverride, setViewModeOverride] = useState<'kanban' | 'list' | null>(null);
    const viewMode = viewModeOverride ?? (isMobile ? 'list' : 'kanban');
    const setViewMode = (mode: 'kanban' | 'list') => setViewModeOverride(mode);

    // Date navigation state
    const today = todayPacificDateString();
    const [viewDate, setViewDate] = useState(today);
    const isViewingToday = viewDate === today;
    const isViewingPast = viewDate < today;
    const dateLoad = useServicesDateLoad(viewDate, today);

    // Drag state
    const [draggedItem, setDraggedItem] = useState<any>(null);
    const draggedItemRef = useRef<any>(null);
    const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

    // Expanded cards state
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

    // Guest lookup map
    const guestMap = useMemo(() => getGuestsMap(guests), [guests]);

    // Filter records by date
    const dateFilteredRecords = useMemo(() => {
        return (bicycleRecords || []).filter(
            r => pacificDateStringFrom(r.date) === viewDate
        );
    }, [bicycleRecords, viewDate]);

    // Group records by status, sorted earliest to latest
    const sortByTime = (a: any, b: any) => {
        const priorityDiff = (a.priority || 0) - (b.priority || 0);
        if (priorityDiff !== 0) return priorityDiff;
        return new Date(a.date).getTime() - new Date(b.date).getTime();
    };
    const groupedRecords = useMemo(() => ({
        [BICYCLE_REPAIR_STATUS.PENDING]: dateFilteredRecords.filter(r => r.status === BICYCLE_REPAIR_STATUS.PENDING).sort(sortByTime),
        [BICYCLE_REPAIR_STATUS.IN_PROGRESS]: dateFilteredRecords.filter(r => r.status === BICYCLE_REPAIR_STATUS.IN_PROGRESS).sort(sortByTime),
        [BICYCLE_REPAIR_STATUS.DONE]: dateFilteredRecords.filter(r => r.status === BICYCLE_REPAIR_STATUS.DONE).sort(sortByTime),
    }), [dateFilteredRecords]);

    // Get guest details
    const getGuestDetails = useCallback((guestId: string) => {
        const guest = guestMap.get(guestId);
        if (!guest) return { name: 'Unknown Guest', bicycleDescription: null };
        const name = guest.preferredName || guest.name || `${guest.firstName || ''} ${guest.lastName || ''}`.trim() || 'Unknown Guest';
        return {
            name,
            legalName: guest.name,
            hasPreferred: Boolean(guest.preferredName && guest.preferredName !== guest.name),
            bicycleDescription: guest.bicycleDescription?.trim() || null
        };
    }, [guestMap]);

    // Toggle card expansion
    const toggleCard = useCallback((recordId: string) => {
        setExpandedCards(prev => ({ ...prev, [recordId]: !prev[recordId] }));
    }, []);

    // Status change handler
    const handleStatusChange = useCallback(async (recordId: string, newStatus: string) => {
        try {
            await updateBicycleRecord(recordId, { status: newStatus as any });
            toast.success('Status updated');
        } catch {
            toast.error('Failed to update status');
        }
    }, [updateBicycleRecord]);

    // Update completed repairs
    const handleRepairToggle = useCallback(async (record: any, repairType: string) => {
        const currentCompleted = record.completedRepairs || [];
        const isCompleted = currentCompleted.includes(repairType);
        const newCompleted = isCompleted
            ? currentCompleted.filter((t: string) => t !== repairType)
            : [...currentCompleted, repairType];

        // Determine new status based on completion
        const repairTypes = record.repairTypes || [record.repairType];
        let newStatus = record.status;
        if (newCompleted.length === 0) {
            newStatus = BICYCLE_REPAIR_STATUS.PENDING;
        } else if (newCompleted.length === repairTypes.length) {
            newStatus = BICYCLE_REPAIR_STATUS.DONE;
        } else {
            newStatus = BICYCLE_REPAIR_STATUS.IN_PROGRESS;
        }

        try {
            await updateBicycleRecord(record.id, {
                completedRepairs: newCompleted,
                ...(newStatus !== record.status ? { status: newStatus } : {})
            });
        } catch {
            toast.error('Failed to update repair');
        }
    }, [updateBicycleRecord]);

    // Drag handlers
    const handleDragStart = useCallback((e: React.DragEvent, record: any) => {
        draggedItemRef.current = record;
        setDraggedItem(record);
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }, []);

    const handleDragEnter = useCallback((e: React.DragEvent, columnId: string) => {
        e.preventDefault();
        setDragOverColumn(columnId);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        // Only clear if leaving the column itself, not entering a child
        if (e.currentTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
            setDragOverColumn(null);
        }
    }, []);

    const handleDrop = useCallback(async (e: React.DragEvent, newStatus: string) => {
        e.preventDefault();
        setDragOverColumn(null);
        const item = draggedItemRef.current;
        if (item && item.status !== newStatus) {
            await handleStatusChange(item.id, newStatus);
        }
        draggedItemRef.current = null;
        setDraggedItem(null);
    }, [handleStatusChange]);

    const handleDragEnd = useCallback(() => {
        draggedItemRef.current = null;
        setDraggedItem(null);
        setDragOverColumn(null);
    }, []);

    // Date navigation
    const navigateDate = useCallback((direction: 'prev' | 'next') => {
        const [y, m, d] = viewDate.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        date.setDate(date.getDate() + (direction === 'next' ? 1 : -1));
        const newDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        if (newDate <= today) {
            setViewDate(newDate);
        }
    }, [viewDate, today]);

    // Format date label
    const formatDateLabel = (dateStr: string) => {
        if (dateStr === today) return 'Today';
        const [y, m, d] = dateStr.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-3">
                        <Bike className="text-amber-600" /> Bicycle Repairs
                    </h2>
                    <p className="text-sm text-slate-500 font-medium mt-1">
                        {dateLoad.isReady ? dateFilteredRecords.length : '…'} repair{dateFilteredRecords.length !== 1 ? 's' : ''} {isViewingToday ? 'today' : 'on this day'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {/* Date Navigation */}
                    <div className="flex flex-wrap items-center gap-1 bg-white rounded-xl border border-slate-200 px-2 py-1">
                        <button
                            onClick={() => navigateDate('prev')}
                            className="min-h-11 min-w-11 shrink-0 p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <span className={cn(
                            "text-sm font-bold min-w-[88px] sm:min-w-[100px] text-center",
                            isViewingPast ? "text-amber-600" : "text-slate-700"
                        )}>
                            {formatDateLabel(viewDate)}
                            {isViewingPast && (
                                <span className="ml-1.5 text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">Past</span>
                            )}
                        </span>
                        <button
                            onClick={() => navigateDate('next')}
                            disabled={isViewingToday}
                            className="min-h-11 min-w-11 shrink-0 p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors disabled:opacity-30"
                        >
                            <ChevronRight size={16} />
                        </button>
                        {isViewingPast && (
                            <button
                                onClick={() => setViewDate(today)}
                                className="text-xs font-bold text-sky-600 hover:text-sky-700 ml-1"
                            >
                                Today
                            </button>
                        )}
                    </div>

                    {/* View Mode Toggle */}
                    <div className="flex p-1 bg-slate-100 rounded-xl">
                        <button
                            onClick={() => setViewMode('kanban')}
                            aria-label="Grid view"
                            aria-pressed={viewMode === 'kanban'}
                            className={cn(
                                'min-h-11 min-w-11 p-2 rounded-lg transition-all',
                                viewMode === 'kanban' ? 'bg-white text-amber-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                            )}
                        >
                            <LayoutGrid size={18} />
                        </button>
                        <button
                            onClick={() => setViewMode('list')}
                            aria-label="List view"
                            aria-pressed={viewMode === 'list'}
                            className={cn(
                                'min-h-11 min-w-11 p-2 rounded-lg transition-all',
                                viewMode === 'list' ? 'bg-white text-amber-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                            )}
                        >
                            <List size={18} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Kanban View */}
            {!dateLoad.isReady ? (
                <DateLoadStatus status={dateLoad.status} label="bicycle repairs" onRetry={dateLoad.retry} />
            ) : viewMode === 'kanban' ? (
                <div className="flex max-w-full gap-4 overflow-x-auto pb-4">
                    {STATUS_COLUMNS.map((column) => {
                        const records = groupedRecords[column.id] || [];
                        const Icon = column.icon;

                        return (
                            <div
                                key={column.id}
                                onDragOver={handleDragOver}
                                onDragEnter={(e) => handleDragEnter(e, column.id)}
                                onDragLeave={handleDragLeave}
                                onDrop={(e) => handleDrop(e, column.id)}
                                className={cn(
                                    "flex-shrink-0 w-72 lg:flex-1 lg:min-w-[280px] rounded-2xl border-2 p-4 min-h-[450px] flex flex-col transition-colors",
                                    column.bg,
                                    column.border,
                                    draggedItem && dragOverColumn === column.id && draggedItem.status !== column.id && "ring-2 ring-offset-2 ring-blue-200 bg-blue-50/40"
                                )}
                            >
                                {/* Column Header */}
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2">
                                        <Icon size={18} className={column.color} />
                                        <h3 className={cn("font-bold text-sm", column.color)}>{column.title}</h3>
                                    </div>
                                    <span className={cn("px-2.5 py-1 rounded-full text-xs font-bold", column.badgeClass)}>
                                        {records.length}
                                    </span>
                                </div>

                                {/* Cards */}
                                <div className="space-y-3 flex-1">
                                    <AnimatePresence mode="popLayout">
                                        {records.map((record) => (
                                            <BicycleCard
                                                key={record.id}
                                                record={record}
                                                guestDetails={getGuestDetails(record.guestId)}
                                                isExpanded={expandedCards[record.id]}
                                                isDragging={draggedItem?.id === record.id}
                                                onToggle={() => toggleCard(record.id)}
                                                onDragStart={(e) => handleDragStart(e, record)}
                                                onDragEnd={handleDragEnd}
                                                onRepairToggle={(type) => handleRepairToggle(record, type)}
                                                onStatusChange={(status) => handleStatusChange(record.id, status)}
                                                onDelete={() => deleteBicycleRecord(record.id)}
                                            />
                                        ))}
                                        {records.length === 0 && (
                                            <div className="py-12 text-center">
                                                <Icon size={32} className="mx-auto text-slate-200/50 mb-2" />
                                                <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">No repairs</p>
                                                <p className="text-[9px] text-slate-300 mt-1">Drag cards here</p>
                                            </div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                /* List View */
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 sm:p-6">
                    <div className="space-y-3">
                        {dateFilteredRecords.length === 0 ? (
                            <div className="py-16 text-center">
                                <Bike size={48} className="mx-auto text-slate-200 mb-4" />
                                <p className="text-slate-600 font-bold">No repairs logged {isViewingToday ? 'today' : 'on this day'}</p>
                            </div>
                        ) : (
                            dateFilteredRecords.map((record) => (
                                <BicycleCard
                                    key={record.id}
                                    record={record}
                                    guestDetails={getGuestDetails(record.guestId)}
                                    isExpanded={expandedCards[record.id]}
                                    isDragging={false}
                                    isListView
                                    onToggle={() => toggleCard(record.id)}
                                    onDragStart={() => { }}
                                    onDragEnd={() => { }}
                                    onRepairToggle={(type) => handleRepairToggle(record, type)}
                                    onStatusChange={(status) => handleStatusChange(record.id, status)}
                                    onDelete={() => deleteBicycleRecord(record.id)}
                                />
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

interface BicycleCardProps {
    record: any;
    guestDetails: { name: string; legalName?: string; hasPreferred?: boolean; bicycleDescription: string | null };
    isExpanded: boolean;
    isDragging: boolean;
    isListView?: boolean;
    onToggle: () => void;
    onDragStart: (e: React.DragEvent) => void;
    onDragEnd: () => void;
    onRepairToggle: (type: string) => void;
    onStatusChange: (status: string) => void;
    onDelete: () => void;
}

function BicycleCard({
    record,
    guestDetails,
    isExpanded,
    isDragging,
    isListView,
    onToggle,
    onDragStart,
    onDragEnd,
    onRepairToggle,
    onStatusChange,
    onDelete
}: BicycleCardProps) {
    const repairTypes = record.repairTypes || [record.repairType].filter(Boolean);
    const completedRepairs = record.completedRepairs || [];
    const isDone = record.status === BICYCLE_REPAIR_STATUS.DONE;

    return (
        <div
            draggable={!isListView}
            onDragStart={!isListView ? onDragStart as any : undefined}
            onDragEnd={!isListView ? onDragEnd : undefined}
            className={!isListView ? "cursor-move" : ""}
        >
            <motion.div
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className={cn(
                    "bg-white rounded-xl border-2 shadow-sm p-4 transition-all",
                    isDragging ? "opacity-50" : "hover:shadow-md",
                    isDone ? "border-emerald-200" : "border-slate-200"
                )}
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-start gap-2 flex-1 min-w-0">
                        {!isListView && <GripVertical size={16} className="text-slate-300 flex-shrink-0 mt-1" />}
                        <div className="flex-1 min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">{guestDetails.name}</div>
                            {guestDetails.hasPreferred && (
                                <div className="text-[10px] text-slate-500 truncate">Legal: {guestDetails.legalName}</div>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                        {!isDone && <ReminderIndicator guestId={record.guestId} serviceType="bicycle" compact />}
                        {!isDone && <CompactWaiverIndicator guestId={record.guestId} serviceType="bicycle" />}
                        <button onClick={onToggle} aria-label={isExpanded ? 'Collapse repair details' : 'Expand repair details'} className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                    </div>
                </div>

                {/* Bicycle Description */}
                {guestDetails.bicycleDescription && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-600 bg-sky-50 border border-sky-100 rounded-lg px-2 py-1.5 mb-3">
                        <Bike size={12} className="text-sky-600 flex-shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{guestDetails.bicycleDescription}</span>
                    </div>
                )}

                {/* Repair Types Checklist */}
                {repairTypes.length > 0 && (
                    <div className="space-y-0.5 bg-slate-50 rounded-lg p-2 border border-slate-200 mb-3">
                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide px-1.5 mb-1">
                            Repairs ({completedRepairs.length}/{repairTypes.length})
                        </div>
                        {repairTypes.map((type: string, index: number) => {
                            const isCompleted = completedRepairs.includes(type);
                            return (
                                <label
                                    key={`${record.id}-${type}-${index}`}
                                    className="flex min-h-11 items-center gap-2.5 text-xs sm:text-sm cursor-pointer hover:bg-white px-2 py-2 rounded-lg transition-colors"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onRepairToggle(type);
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isCompleted}
                                        onChange={() => { }}
                                        className="h-5 w-5 shrink-0 text-sky-600 border-slate-300 rounded"
                                    />
                                    <span className={isCompleted ? 'line-through text-slate-600' : 'text-slate-700'}>
                                        {type}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                )}

                {/* Notes */}
                {record.notes && (
                    <div className="text-xs mb-3">
                        <span className="font-bold text-slate-700">Notes: </span>
                        <span className="text-slate-600 line-clamp-2">{record.notes}</span>
                    </div>
                )}

                {/* Expanded Section */}
                {isExpanded && (
                    <div className="pt-3 mt-3 border-t border-slate-100 space-y-3">
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wide">Status</label>
                            <select
                                value={record.status || BICYCLE_REPAIR_STATUS.PENDING}
                                onChange={(e) => onStatusChange(e.target.value)}
                                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[16px] focus:outline-none focus:ring-2 focus:ring-sky-400"
                            >
                                <option value={BICYCLE_REPAIR_STATUS.PENDING}>Pending</option>
                                <option value={BICYCLE_REPAIR_STATUS.IN_PROGRESS}>In Progress</option>
                                <option value={BICYCLE_REPAIR_STATUS.DONE}>Done</option>
                            </select>
                        </div>

                        <button
                            onClick={() => {
                                if (window.confirm(`Delete repair record for ${guestDetails.name}?`)) {
                                    onDelete();
                                    toast.success('Repair record deleted');
                                }
                            }}
                            className="min-h-11 w-full flex items-center justify-center gap-1.5 text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg px-3 py-2 transition-colors"
                        >
                            <Trash2 size={12} />
                            Delete
                        </button>
                    </div>
                )}
            </motion.div>
        </div>
    );
}
