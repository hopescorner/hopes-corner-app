'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils/cn';

export type SlotState = 'open' | 'full' | 'blocked' | 'passed';

export interface PickerSlot {
    value: string;
    label: string;
    state: SlotState;
    /** Minutes until the slot starts; negative once it has started. */
    startsIn: number;
    /** Extra line for bookable slots, such as "1/2 booked". */
    detail?: string;
    nearlyFull?: boolean;
}

/** Open slots starting within this many minutes are listed under "Open now". */
const OPEN_NOW_MINUTES = 30;

const UNAVAILABLE_LABEL = { full: 'Full', blocked: 'Blocked', passed: 'Passed' } as const;

interface SlotPickerProps {
    slots: PickerSlot[];
    disabled?: boolean;
    /** Wider buttons for time ranges, so "9:00 AM - 10:15 AM" stays on one line. */
    wide?: boolean;
    onPick: (value: string) => void;
}

export function SlotPicker({ slots, disabled = false, wide = false, onPick }: SlotPickerProps) {
    const open = slots.filter((slot) => slot.state === 'open');
    const groups = [
        { title: 'Open now', slots: open.filter((slot) => slot.startsIn <= OPEN_NOW_MINUTES) },
        { title: 'Later today', slots: open.filter((slot) => slot.startsIn > OPEN_NOW_MINUTES) },
        { title: 'Full or unavailable', slots: slots.filter((slot) => slot.state !== 'open') },
    ].filter((group) => group.slots.length > 0);

    return (
        <div className="space-y-5">
            {groups.map((group) => (
                <SlotGroup key={group.title} {...group} disabled={disabled} wide={wide} onPick={onPick} />
            ))}
        </div>
    );
}

function SlotGroup({ title, slots, disabled, wide, onPick }: SlotPickerProps & { title: string }) {
    const titleId = useId();
    return (
        <section role="group" aria-labelledby={titleId}>
            <h4 id={titleId} className="mb-2 text-sm font-bold text-slate-700">{title}</h4>
            <div className={cn(
                'grid gap-2 sm:gap-3',
                wide ? 'grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(8rem,1fr))]'
            )}>
                {slots.map((slot) => (
                    <button
                        key={slot.value}
                        type="button"
                        disabled={disabled || slot.state !== 'open'}
                        onClick={() => onPick(slot.value)}
                        className={cn(
                            'flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-2.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed',
                            slot.state === 'blocked'
                                ? 'border-red-100 bg-red-50 text-red-700'
                                : slot.state !== 'open' || disabled
                                    ? 'border-slate-200 bg-slate-100 text-slate-600'
                                    : slot.nearlyFull
                                        ? 'border-amber-200 bg-amber-50 text-slate-900 hover:border-amber-400'
                                        : 'border-slate-200 bg-white text-slate-900 hover:border-emerald-400 hover:bg-emerald-50'
                        )}
                    >
                        <span className="text-base font-extrabold">{slot.label}</span>{' '}
                        {slot.state === 'open'
                            ? slot.detail && <span className="text-xs font-semibold text-slate-600">{slot.detail}</span>
                            : <span className="text-xs font-bold">{UNAVAILABLE_LABEL[slot.state]}</span>}
                    </button>
                ))}
            </div>
        </section>
    );
}
