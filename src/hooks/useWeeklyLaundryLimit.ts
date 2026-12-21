'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { LAUNDRY_WEEKLY_VOID_STATUSES, MAX_LAUNDRY_LOADS_PER_WEEK } from '@/lib/constants/constants';
import { nextWeekStartPacificDateString, weekStartPacificDateString } from '@/lib/utils/date';
import { usePacificServiceDate } from '@/hooks/useServiceClock';

const NO_GUESTS: ReadonlySet<string> = new Set();

/**
 * Guests who used up this week's laundry loads on other days.
 *
 * The check-in snapshot only carries today's bookings, so the rest of the week
 * is read here. Today is left out because a guest booked today already shows
 * as booked. If the read fails nobody is marked: the database still enforces
 * the limit.
 */
export function useWeeklyLaundryLimit(): ReadonlySet<string> {
    const today = usePacificServiceDate();
    const [result, setResult] = useState<{ day: string; guestIds: ReadonlySet<string> } | null>(null);

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const { data, error } = await createClient()
                    .from('laundry_bookings')
                    .select('guest_id,status')
                    .gte('scheduled_for', weekStartPacificDateString(today))
                    .lt('scheduled_for', nextWeekStartPacificDateString(today))
                    .neq('scheduled_for', today);
                if (error) throw error;
                if (!active) return;
                const loads = new Map<string, number>();
                for (const row of data || []) {
                    if (!row.guest_id || LAUNDRY_WEEKLY_VOID_STATUSES.has(row.status)) continue;
                    loads.set(row.guest_id, (loads.get(row.guest_id) || 0) + 1);
                }
                setResult({
                    day: today,
                    guestIds: new Set([...loads].filter(([, count]) => count >= MAX_LAUNDRY_LOADS_PER_WEEK).map(([id]) => id)),
                });
            } catch (error) {
                console.warn('[check-in] Weekly laundry usage unavailable', error);
            }
        };
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') void load();
        };
        void load();
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            active = false;
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [today]);

    return result?.day === today ? result.guestIds : NO_GUESTS;
}
