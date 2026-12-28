import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { auth } from '@/lib/auth/config';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';
import { APP_LAUNCH_DATE } from '@/lib/seasonal';
import { fetchAllPaginated } from '@/lib/utils/supabasePagination';
import { getHolidayAgeGroup, getToysForAgeGroup, resolveHolidayChildAge } from '@/lib/holiday/ageGroups';
import type { YearInReviewStats } from '@/types/yearInReview';

export const dynamic = 'force-dynamic';

interface HolidayChildRow {
    birthdate: string | null;
    age: number | null;
}

interface CheckedInHolidayRow {
    id: string;
    checked_in_at: string | null;
    holiday_children: HolidayChildRow[] | null;
    holiday_gift_cards: Array<{ kind: string }> | null;
}

interface TotalsRow {
    meals_served: number | string | null;
    lunch_bags: number | string | null;
    showers_given: number | string | null;
    laundry_loads: number | string | null;
    bikes_repaired: number | string | null;
}

/**
 * Reporting period for the recap. Dec 27–31 is live year-to-date for the
 * current year; Jan 1–5 is the full previous year. Other dates fall back
 * to current year-to-date (the UI only calls this inside the window).
 */
function getYearInReviewPeriod(today: string): { year: number; startDate: string; endDate: string } {
    const currentYear = Number(today.slice(0, 4));
    if (today >= `${currentYear}-12-27`) {
        return { year: currentYear, startDate: `${currentYear}-01-01`, endDate: today };
    }
    if (today <= `${currentYear}-01-05` && currentYear - 1 >= Number(APP_LAUNCH_DATE.slice(0, 4))) {
        const recapYear = currentYear - 1;
        return { year: recapYear, startDate: `${recapYear}-01-01`, endDate: `${recapYear}-12-31` };
    }
    return { year: currentYear, startDate: `${currentYear}-01-01`, endDate: today };
}

export async function GET() {
    const session = await auth();
    if (!session?.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { year, startDate, endDate } = getYearInReviewPeriod(todayPacificDateString());

    try {
        const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
            auth: { persistSession: false },
        });

        const [totalsResult, checkedInRows, distributions, haircuts] = await Promise.all([
            client.rpc('get_year_in_review_totals', { p_year: year, p_end_date: endDate }),
            fetchAllPaginated(client, {
                table: 'holiday_registrations',
                select: 'id, checked_in_at, holiday_children(birthdate, age), holiday_gift_cards(kind)',
                orderBy: 'id',
                cursorColumn: 'id',
                ascending: true,
                pageSize: 1000,
                filters: [
                    { column: 'event_year', op: 'eq', value: year },
                    { column: 'status', op: 'eq', value: 'checked_in' },
                ],
            }) as Promise<CheckedInHolidayRow[]>,
            // The RPC already includes these meals. Only expose the breakdown.
            fetchAllPaginated(client, {
                table: 'family_meal_distributions',
                select: 'id, family_id, total_meals',
                orderBy: 'id',
                cursorColumn: 'id',
                ascending: true,
                filters: [
                    { column: 'served_on', op: 'gte', value: startDate },
                    { column: 'served_on', op: 'lte', value: endDate },
                ],
            }) as Promise<Array<{ family_id: string; total_meals: number }>>,
            fetchAllPaginated(client, {
                table: 'haircut_visits',
                select: 'id, service_date, served_at',
                orderBy: 'id',
                cursorColumn: 'id',
                ascending: true,
                filters: [
                    { column: 'status', op: 'eq', value: 'done' },
                    // Older visits have no service_date. Resolve those in Pacific time below.
                    { column: `service_date.is.null,and(service_date.gte.${startDate},service_date.lte.${endDate})`, op: 'or' },
                ],
            }) as Promise<Array<{ service_date: string | null; served_at: string }>>,
        ]);

        if (totalsResult.error) {
            console.error('[year-in-review] RPC error:', totalsResult.error);
            return NextResponse.json({ error: 'Could not load year in review totals.' }, { status: 500 });
        }

        const totals: TotalsRow = (Array.isArray(totalsResult.data) ? totalsResult.data[0] : totalsResult.data) ?? {
            meals_served: 0,
            lunch_bags: 0,
            showers_given: 0,
            laundry_loads: 0,
            bikes_repaired: 0,
        };

        let holidayToys = 0;
        let holidayGiftCards = 0;
        for (const row of checkedInRows) {
            // Matches holidayAllocationDate / holidayToyCount so toys agree with the Holiday Report.
            const referenceDate = row.checked_in_at ? pacificDateStringFrom(row.checked_in_at) : endDate;
            for (const child of row.holiday_children ?? []) {
                const age = resolveHolidayChildAge({ birthdate: child.birthdate, age: child.age }, referenceDate);
                holidayToys += getToysForAgeGroup(getHolidayAgeGroup(age)) ?? 0;
            }
            for (const card of row.holiday_gift_cards ?? []) {
                if (card.kind === 'grocery' || card.kind === 'teen') holidayGiftCards += 1;
            }
        }

        const stats: YearInReviewStats = {
            year,
            startDate,
            endDate,
            mealsServed: Number(totals.meals_served) || 0,
            familyMeals: distributions.reduce((sum, row) => sum + row.total_meals, 0),
            familyHouseholds: new Set(distributions.map(row => row.family_id)).size,
            showersGiven: Number(totals.showers_given) || 0,
            laundryLoads: Number(totals.laundry_loads) || 0,
            haircutsGiven: haircuts.filter(visit => {
                const day = visit.service_date ?? pacificDateStringFrom(visit.served_at);
                return day >= startDate && day <= endDate;
            }).length,
            bikesRepaired: Number(totals.bikes_repaired) || 0,
            holidayToys,
            holidayFamilies: checkedInRows.length,
            holidayGiftCards,
        };

        return NextResponse.json(stats, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
        console.error('[year-in-review] Unexpected error:', error);
        return NextResponse.json({ error: 'Could not load year in review totals.' }, { status: 500 });
    }
}