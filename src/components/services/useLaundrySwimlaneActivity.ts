'use client';

import { useEffect, useRef, useState } from 'react';
import type { LaundryRecord } from '@/stores/useServicesStore';

export const SWIMLANE_ANIMATION_MS = 1600;

export function getLaundryLaneKey(record: Pick<LaundryRecord, 'laundryType' | 'status'>): string {
    const type = record.laundryType === 'offsite' ? 'offsite' : 'onsite';
    const status = type === 'offsite' && record.status === 'waiting' ? 'pending' : record.status;
    return `${type}:${status}`;
}

export interface LaundryLaneSnapshotEntry {
    laneKey: string;
    signature: string;
}

export function buildLaundryLaneSnapshot(records: LaundryRecord[]): Map<string, LaundryLaneSnapshotEntry> {
    const snapshot = new Map<string, LaundryLaneSnapshotEntry>();
    for (const record of records) {
        snapshot.set(record.id, {
            laneKey: getLaundryLaneKey(record),
            signature: `${record.bagNumber ?? ''}|${record.time ?? ''}|${record.lastUpdated ?? ''}`,
        });
    }
    return snapshot;
}

export function detectActiveLaundryLanes(
    prev: Map<string, LaundryLaneSnapshotEntry>,
    next: Map<string, LaundryLaneSnapshotEntry>,
): string[] {
    const triggered = new Set<string>();
    for (const [id, nextEntry] of next) {
        const prevEntry = prev.get(id);
        if (nextEntry.laneKey.endsWith(':cancelled')) {
            if (prevEntry && !prevEntry.laneKey.endsWith(':cancelled')) {
                triggered.add(prevEntry.laneKey);
            }
            continue;
        }
        if (!prevEntry || prevEntry.laneKey !== nextEntry.laneKey || prevEntry.signature !== nextEntry.signature) {
            triggered.add(nextEntry.laneKey);
        }
    }
    for (const [id, prevEntry] of prev) {
        if (!next.has(id) && !prevEntry.laneKey.endsWith(':cancelled')) {
            triggered.add(prevEntry.laneKey);
        }
    }
    return Array.from(triggered);
}

export interface SwimlaneActivityState {
    active: boolean;
    pulse: number;
}

interface TrackerState {
    prevRecords: LaundryRecord[] | null;
    prevDate: string;
    wasLoaded: boolean;
    prevSnapshot: Map<string, LaundryLaneSnapshotEntry> | null;
    activity: Record<string, SwimlaneActivityState>;
    eventSeq: number;
    lastTriggered: string[];
}

export function useLaundrySwimlaneActivity(
    records: LaundryRecord[],
    selectedDate: string,
    isLoaded: boolean,
): Record<string, SwimlaneActivityState> {
    const [tracker, setTracker] = useState<TrackerState>(() => ({
        prevRecords: isLoaded ? records : null,
        prevDate: selectedDate,
        wasLoaded: isLoaded,
        prevSnapshot: isLoaded ? buildLaundryLaneSnapshot(records) : null,
        activity: {},
        eventSeq: 0,
        lastTriggered: [],
    }));
    const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

    if (!isLoaded) {
        if (tracker.wasLoaded || tracker.prevRecords !== null || tracker.prevSnapshot !== null) {
            setTracker({
                prevRecords: null,
                prevDate: selectedDate,
                wasLoaded: false,
                prevSnapshot: null,
                activity: Object.keys(tracker.activity).length === 0 ? tracker.activity : {},
                eventSeq: tracker.eventSeq,
                lastTriggered: [],
            });
        }
    } else if (!tracker.wasLoaded || tracker.prevDate !== selectedDate || !tracker.prevSnapshot) {
        const dateChanged = tracker.prevDate !== selectedDate;
        setTracker({
            prevRecords: records,
            prevDate: selectedDate,
            wasLoaded: true,
            prevSnapshot: buildLaundryLaneSnapshot(records),
            activity: dateChanged && Object.keys(tracker.activity).length > 0 ? {} : tracker.activity,
            eventSeq: tracker.eventSeq,
            lastTriggered: [],
        });
    } else if (tracker.prevRecords !== records) {
        const nextSnapshot = buildLaundryLaneSnapshot(records);
        const triggered = detectActiveLaundryLanes(tracker.prevSnapshot, nextSnapshot);
        if (triggered.length === 0) {
            setTracker({
                ...tracker,
                prevRecords: records,
                prevSnapshot: nextSnapshot,
                lastTriggered: [],
            });
        } else {
            const nextActivity = { ...tracker.activity };
            for (const laneKey of triggered) {
                nextActivity[laneKey] = {
                    active: true,
                    pulse: (tracker.activity[laneKey]?.pulse ?? 0) + 1,
                };
            }
            setTracker({
                prevRecords: records,
                prevDate: selectedDate,
                wasLoaded: true,
                prevSnapshot: nextSnapshot,
                activity: nextActivity,
                eventSeq: tracker.eventSeq + 1,
                lastTriggered: triggered,
            });
        }
    }

    useEffect(() => {
        if (!isLoaded) {
            for (const timer of timersRef.current.values()) clearTimeout(timer);
            timersRef.current.clear();
            return;
        }
        return () => {
            for (const timer of timersRef.current.values()) clearTimeout(timer);
            timersRef.current.clear();
        };
    }, [selectedDate, isLoaded]);

    useEffect(() => {
        if (tracker.eventSeq === 0 || tracker.lastTriggered.length === 0) return;
        for (const laneKey of tracker.lastTriggered) {
            const existing = timersRef.current.get(laneKey);
            if (existing) clearTimeout(existing);
            const timer = setTimeout(() => {
                timersRef.current.delete(laneKey);
                setTracker((prev) => {
                    const entry = prev.activity[laneKey];
                    if (!entry?.active) return prev;
                    return {
                        ...prev,
                        activity: { ...prev.activity, [laneKey]: { ...entry, active: false } },
                    };
                });
            }, SWIMLANE_ANIMATION_MS);
            timersRef.current.set(laneKey, timer);
        }
    }, [tracker.eventSeq, tracker.lastTriggered]);

    return tracker.activity;
}
