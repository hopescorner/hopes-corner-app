import { pacificDateStringFrom } from '@/lib/utils/date';

// A refresh must not replace changes received after its requests started.
export function mergeRefreshedRecords<T extends { id: string }>(loaded: T[], before: T[], current: T[]): T[] {
    const beforeById = new Map(before.map(record => [record.id, record]));
    const currentById = new Map(current.map(record => [record.id, record]));
    const loadedIds = new Set(loaded.map(record => record.id));
    const result: T[] = [];
    for (const record of loaded) {
        if (beforeById.has(record.id) && !currentById.has(record.id)) continue;
        const latest = currentById.get(record.id);
        result.push(latest && latest !== beforeById.get(record.id) ? latest : record);
    }
    return result.concat(current.filter(record => !loadedIds.has(record.id) && record !== beforeById.get(record.id)));
}

/** Replace one service day's records with a fresh fetch, leaving every other day alone. */
export function mergeDayRecords<T extends { id: string; date: string; dateKey?: string }>(serviceDate: string, loaded: T[], before: T[], current: T[]): T[] {
    const onDate = (record: T) => (record.dateKey || pacificDateStringFrom(record.date)) === serviceDate;
    return [
        ...current.filter(record => !onDate(record)),
        ...mergeRefreshedRecords(loaded.filter(onDate), before.filter(onDate), current.filter(onDate)),
    ];
}
