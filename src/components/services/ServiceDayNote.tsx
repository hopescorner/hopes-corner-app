'use client';

import { useMemo } from 'react';
import { Pencil, Plus, StickyNote } from 'lucide-react';
import { useDailyNotesStore } from '@/stores/useDailyNotesStore';
import { useModalStore } from '@/stores/useModalStore';
import type { DailyNoteServiceType } from '@/types/database';
import { cn } from '@/lib/utils/cn';

interface ServiceDayNoteProps {
    date: string;
    serviceType: Extract<DailyNoteServiceType, 'meals' | 'showers' | 'laundry'>;
}

const SERVICE_NOTE_CONFIG = {
    meals: { label: 'Meal', ariaLabel: 'meal' },
    showers: { label: 'Shower', ariaLabel: 'shower' },
    laundry: { label: 'Laundry', ariaLabel: 'laundry' },
} as const;

const formatNoteDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
});

export function ServiceDayNote({ date, serviceType }: ServiceDayNoteProps) {
    const notes = useDailyNotesStore((state) => state.notes);
    const openNoteModal = useModalStore((state) => state.openNoteModal);
    const config = SERVICE_NOTE_CONFIG[serviceType];

    const note = useMemo(() => {
        const serviceNotes = notes.filter((candidate) => candidate.serviceType === serviceType);
        return serviceNotes.find((candidate) => candidate.noteDate === date)
            || serviceNotes.find((candidate) => (
                !!candidate.noteEndDate
                && candidate.noteDate <= date
                && candidate.noteEndDate >= date
            ))
            || null;
    }, [date, notes, serviceType]);

    if (!note) {
        return (
            <button type="button" aria-label={`Add ${config.ariaLabel} note`}
                onClick={() => openNoteModal(date, serviceType)}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50">
                <Plus size={16} aria-hidden="true" /> Add note
            </button>
        );
    }

    return (
        <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <StickyNote size={18} className={cn('mt-0.5 shrink-0', 'text-emerald-900')} />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <p className={cn('text-sm font-bold', 'text-emerald-900')}>{config.label} note</p>
                            {note.noteEndDate && (
                                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                    {formatNoteDate(note.noteDate)} – {formatNoteDate(note.noteEndDate)}
                                </span>
                            )}
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{note.noteText}</p>
                    </div>
                </div>
                <button
                    type="button"
                    aria-label={`Edit ${config.ariaLabel} note`}
                    onClick={() => openNoteModal(note.noteDate, serviceType)}
                    className={cn('flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors', 'text-emerald-800 hover:bg-emerald-100 min-h-11')}
                >
                    <Pencil size={13} />
                    Edit
                </button>
            </div>
        </div>
    );
}
