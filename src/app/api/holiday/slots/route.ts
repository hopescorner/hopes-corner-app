import { NextResponse } from 'next/server';
import { getHolidayServiceClient } from '@/lib/holiday/server';
import { HOLIDAY_TIME_SLOTS, MAX_PARENTS_PER_HOLIDAY_SLOT, HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { HolidayTimeSlotInfo } from '@/types/holiday';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const supabase = getHolidayServiceClient();

        const { data, error } = await supabase.rpc('get_holiday_slot_capacities', {
            p_event_year: HOLIDAY_EVENT_YEAR,
        });

        if (error || !Array.isArray(data)) {
            console.error('[holiday-slots] Could not load capacity', error?.code);
            return NextResponse.json({ error: 'Slot availability is temporarily unavailable.' }, { status: 503 });
        }

        const countsBySlot: Record<string, number> = {};
        for (const row of data) {
            if (row.time_slot) {
                countsBySlot[row.time_slot] = Number(row.booked_count) || 0;
            }
        }

        const slots: HolidayTimeSlotInfo[] = HOLIDAY_TIME_SLOTS.map((s) => {
            const bookedCount = countsBySlot[s.id] || 0;
            const remaining = Math.max(0, MAX_PARENTS_PER_HOLIDAY_SLOT - bookedCount);
            return {
                slot: s.id,
                label: s.label,
                bookedCount,
                maxCapacity: MAX_PARENTS_PER_HOLIDAY_SLOT,
                remaining,
                isFull: bookedCount >= MAX_PARENTS_PER_HOLIDAY_SLOT,
            };
        });

        return NextResponse.json({ slots });
    } catch (error) {
        console.error('[holiday-slots] Unexpected error:', error);
        return NextResponse.json({ error: 'Failed to fetch slots' }, { status: 500 });
    }
}
