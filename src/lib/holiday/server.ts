import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedHolidayClient: SupabaseClient | null = null;
let cachedHolidayClientKey = '';

export function getHolidayServiceClient(): SupabaseClient {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured');
    if (!key) throw new Error('SUPABASE_SECRET_KEY is not configured');

    const cacheKey = `${url}::${key}`;
    if (cachedHolidayClient && cachedHolidayClientKey === cacheKey) {
        return cachedHolidayClient;
    }

    cachedHolidayClient = createClient(url, key, { auth: { persistSession: false } });
    cachedHolidayClientKey = cacheKey;
    return cachedHolidayClient;
}
