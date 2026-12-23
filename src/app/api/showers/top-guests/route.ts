import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import { todayPacificDateString } from '@/lib/utils/date';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';

interface ShowerVisit {
    guest_id: string;
    guests: { preferred_name: string | null; full_name: string | null };
}

export async function GET() {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'staff'].includes(session.user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const end = todayPacificDateString();
    // Work in calendar dates so the window stays inclusive across DST changes.
    const firstDay = new Date(end);
    firstDay.setUTCDate(firstDay.getUTCDate() - 89);
    const start = firstDay.toISOString().slice(0, 10);

    try {
        const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
            auth: { persistSession: false },
        });
        const visits: ShowerVisit[] = await fetchAllPaginated(client, {
            table: 'shower_reservations',
            select: 'id,guest_id,guests!inner(preferred_name,full_name)',
            orderBy: 'id',
            cursorColumn: 'id',
            ascending: true,
            pageSize: 500,
            filters: [
                { column: 'status', op: 'eq', value: 'done' },
                { column: 'scheduled_for', op: 'gte', value: start },
                { column: 'scheduled_for', op: 'lte', value: end },
            ],
        });

        const totals = new Map<string, { name: string; count: number }>();
        for (const { guest_id, guests } of visits) {
            const existing = totals.get(guest_id);
            if (existing) {
                existing.count++;
                continue;
            }
            const preferred = guests.preferred_name?.trim();
            const full = guests.full_name?.trim();
            const name = preferred && full && preferred.toLowerCase() !== full.toLowerCase()
                ? `${preferred} (${full})`
                : preferred || full || 'Unknown guest';
            totals.set(guest_id, { name, count: 1 });
        }
        const guests = [...totals.values()]
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en'))
            .slice(0, 30);
        return NextResponse.json({ start, end, guests }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Could not load shower totals.' }, { status: 500 });
    }
}
