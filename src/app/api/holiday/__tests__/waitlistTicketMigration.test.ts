import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('holiday waitlist ticket sequencing redeploy', () => {
    const MIGRATION_DIR = resolve(process.cwd(), 'supabase/migrations');
    const ORIGINAL = '20261210001000_add_holiday_waitlist.sql';

    function stripComments(sql: string) {
        return sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    }

    function latestDefinitionFile() {
        const names = readdirSync(MIGRATION_DIR).filter((name) => name.endsWith('.sql')).sort();
        const defining = names.filter((name) =>
            readFileSync(resolve(MIGRATION_DIR, name), 'utf8').includes('function public.create_holiday_waitlist_family('));
        return defining[defining.length - 1];
    }

    it('ships waitlist ticket fixes in a newer migration version', () => {
        const names = readdirSync(MIGRATION_DIR);
        expect(names).toContain('20261210082000_fix_holiday_waitlist_ticket_sequence.sql');
        expect(latestDefinitionFile() > ORIGINAL).toBe(true);
    });

    it('newest waitlist function allocates ticket numbers against the full table (no year filter)', () => {
        const code = stripComments(readFileSync(resolve(MIGRATION_DIR, latestDefinitionFile()), 'utf8'));
        expect(code).toContain('function public.create_holiday_waitlist_family(');
        expect(code).toContain('from public.holiday_registrations;');
        expect(code).not.toContain('where event_year = c_event_year');
    });
});
