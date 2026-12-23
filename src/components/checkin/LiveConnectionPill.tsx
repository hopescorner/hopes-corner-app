'use client';

import { useSyncExternalStore } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { getEmptyQueue, getPendingCommands, subscribeToQueue } from '@/lib/checkin/offlineQueue';
import { useCheckInStore } from '@/stores/useCheckInStore';
import { cn } from '@/lib/utils/cn';

interface LiveConnectionPillProps {
    className?: string;
    syncing?: boolean;
    onRetry?: () => void;
}

const subscribe = (callback: () => void) => {
    window.addEventListener('online', callback);
    window.addEventListener('offline', callback);
    return () => {
        window.removeEventListener('online', callback);
        window.removeEventListener('offline', callback);
    };
};

const getSnapshot = () => navigator.onLine;
const getServerSnapshot = () => true;

export function LiveConnectionPill({ className, syncing, onRetry }: LiveConnectionPillProps) {
    const online = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    const connected = useCheckInStore(s => s.realtimeConnected);
    const count = useSyncExternalStore(subscribeToQueue, getPendingCommands, getEmptyQueue).length;
    const status = !online ? 'Offline' : count ? (syncing ? 'Syncing' : 'Online') : connected ? 'Live Sync' : 'Online';

    return (
        <div
            role="status"
            className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
                !online ? 'bg-red-50 text-red-700 border-red-200'
                    : count ? 'bg-amber-50 text-amber-900 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                className
            )}
        >
            {!online ? <WifiOff size={14} aria-hidden="true" />
                : count ? <RefreshCw size={14} aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : ''} />
                : <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />}
            <span>{status}</span>
            {count > 0 && <span>{count} pending</span>}
            {count > 0 && online && !syncing && onRetry && (
                <button type="button" className="px-2 py-1 font-bold underline" onClick={onRetry}>Retry</button>
            )}
        </div>
    );
}
