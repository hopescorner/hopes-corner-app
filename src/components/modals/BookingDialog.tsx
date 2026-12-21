'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, X, type LucideIcon } from 'lucide-react';

interface BookingDialogProps {
    title: string;
    guestName: string;
    icon: LucideIcon;
    closeLabel: string;
    /** Shown inside the dialog because toasts sit behind the modal backdrop. */
    error?: string;
    /** Keeps the dialog open while a booking is being saved. */
    busy?: boolean;
    onClose: () => void;
    children: ReactNode;
}

/** Native modal dialog shared by the shower and laundry booking windows. */
export function BookingDialog({ title, guestName, icon: Icon, closeLabel, error, busy = false, onClose, children }: BookingDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    // Layout effect so close() runs before removal and focus can be restored.
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const previousFocus = document.activeElement as HTMLElement | null;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        return () => {
            if (typeof dialog.close === 'function') dialog.close();
            else dialog.removeAttribute('open');
            if (previousFocus?.isConnected) previousFocus.focus();
        };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onCancel={(event) => {
                event.preventDefault();
                if (!busy) onClose();
            }}
            onClose={() => {
                // Ignore the close event React's development remount queues.
                if (!dialogRef.current?.open) onClose();
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-3xl max-h-[90dvh] overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm open:flex open:flex-col"
        >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50/50 p-4 sm:p-6">
                <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md">
                        <Icon size={28} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h2 id={titleId} className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
                        <p className="break-words text-sm font-medium text-slate-600">
                            Scheduling for <span className="font-bold text-emerald-700">{guestName}</span>
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    disabled={busy}
                    aria-label={closeLabel}
                    className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-50"
                >
                    <X size={24} aria-hidden="true" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
                {error && (
                    <div role="alert" className="mb-4 flex items-start gap-3 rounded-xl border-2 border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
                        <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <p>{error}</p>
                    </div>
                )}
                {children}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-6">
                <button
                    type="button"
                    onClick={onClose}
                    disabled={busy}
                    className="min-h-11 rounded-xl px-6 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-50"
                >
                    Cancel
                </button>
            </div>
        </dialog>
    );
}
