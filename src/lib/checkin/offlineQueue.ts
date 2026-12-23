const DB_NAME = 'hopes_corner_offline_db';
const STORE_NAME = 'checkin_commands';
const DB_VERSION = 1;

export interface QueuedCommand {
    id: string;
    url: string;
    body: Record<string, unknown>;
    timestamp: number;
}

const memoryQueue = new Map<string, QueuedCommand>();

// One snapshot for the status badge and the guest cards. Read IndexedDB once
// on subscription, then refresh only after queue writes or returning to the tab.
const emptyQueue: QueuedCommand[] = [];
let pending = emptyQueue;
let revision = 0;
const listeners = new Set<() => void>();

async function refreshQueue() {
    if (!listeners.size) return;
    const request = ++revision;
    const commands = await getQueuedCommands();
    if (revision !== request) return;
    pending = commands;
    listeners.forEach(notify => notify());
}

export const getPendingCommands = () => pending;
export const getEmptyQueue = () => emptyQueue;

export function subscribeToQueue(notify: () => void) {
    listeners.add(notify);
    if (listeners.size === 1) {
        void refreshQueue();
        window.addEventListener('focus', refreshQueue);
    }
    return () => {
        listeners.delete(notify);
        if (!listeners.size) window.removeEventListener('focus', refreshQueue);
    };
}

function hasIndexedDB(): boolean {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (!hasIndexedDB()) {
            return reject(new Error('IndexedDB not supported'));
        }
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export async function queueCommand(command: QueuedCommand): Promise<void> {
    try {
        const db = await openDB();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(command);
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            db.close();
        });
        memoryQueue.delete(command.id);
    } catch {
        memoryQueue.set(command.id, command);
    }
    await refreshQueue();
}

export async function getQueuedCommands(): Promise<QueuedCommand[]> {
    if (!hasIndexedDB()) {
        return Array.from(memoryQueue.values());
    }
    try {
        const db = await openDB();
        return await new Promise<QueuedCommand[]>(resolve => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => {
                const commands = new Map<string, QueuedCommand>(memoryQueue);
                for (const command of req.result) commands.set(command.id, command);
                resolve([...commands.values()]);
            };
            db.close();
            req.onerror = () => resolve(Array.from(memoryQueue.values()));
        });
    } catch {
        return Array.from(memoryQueue.values());
    }
}

export async function removeQueuedCommand(id: string): Promise<void> {
    const inMemory = memoryQueue.delete(id);
    if (!inMemory && hasIndexedDB()) {
        const db = await openDB();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).delete(id);
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            db.close();
        });
    }
    await refreshQueue();
}

export async function replayOfflineCommands(
    fetchFn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = fetch
): Promise<{ successCount: number; failCount: number }> {
    const commands = await getQueuedCommands();
    if (commands.length === 0) return { successCount: 0, failCount: 0 };

    let successCount = 0;
    let failCount = 0;

    for (const cmd of commands) {
        try {
            const response = await fetchFn(cmd.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(cmd.body),
            });
            if (response.ok) {
                await removeQueuedCommand(cmd.id);
                successCount++;
            } else {
                if (response.status >= 400 && response.status < 500) {
                    await removeQueuedCommand(cmd.id);
                }
                failCount++;
            }
        } catch {
            failCount++;
            break;
        }
    }

    return { successCount, failCount };
}
