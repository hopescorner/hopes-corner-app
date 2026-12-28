interface DateLoadStatusProps {
    status: 'ready' | 'loading' | 'failed';
    /** What is loading, in lower case, such as "meals". */
    label: string;
    onRetry: () => void;
}

/** Stands in for a day's records until they have been fetched. */
export function DateLoadStatus({ status, label, onRetry }: DateLoadStatusProps) {
    if (status === 'ready') return null;
    return (
        <div className="staff-panel bg-white px-4 py-10 text-center text-sm text-slate-700">
            {status === 'failed' ? (
                <div role="alert">
                    <p>Could not load {label} for this date. Check your connection and try again.</p>
                    <button
                        type="button"
                        onClick={onRetry}
                        className="mt-3 min-h-11 rounded-lg border border-slate-200 bg-white px-4 font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    >
                        Try again
                    </button>
                </div>
            ) : (
                <p role="status">Loading {label} for this date…</p>
            )}
        </div>
    );
}
