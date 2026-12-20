export const HOLIDAY_STATUS_FILTERS = [
    ['all', 'All'],
    ['registered', 'Registered / Waiting'],
    ['checked_in', 'Checked In'],
    ['completed', 'Completed'],
] as const;
export type HolidayStatusFilter = typeof HOLIDAY_STATUS_FILTERS[number][0];

export const HOLIDAY_STATUS_FILTER_STORAGE_KEY = 'hopes-corner:holiday-status-filter';
const DEFAULT_STATUS_FILTER: HolidayStatusFilter = 'registered';

const listeners = new Set<() => void>();
let unsaved: HolidayStatusFilter = DEFAULT_STATUS_FILTER;

function isHolidayStatusFilter(value: string | null): value is HolidayStatusFilter {
    return HOLIDAY_STATUS_FILTERS.some(([key]) => value === key);
}

export function readHolidayStatusFilter(): HolidayStatusFilter {
    try {
        const stored = window.localStorage.getItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY);
        return isHolidayStatusFilter(stored) ? stored : DEFAULT_STATUS_FILTER;
    } catch {
        return unsaved;
    }
}

export function saveHolidayStatusFilter(filter: HolidayStatusFilter) {
    unsaved = filter;
    try {
        window.localStorage.setItem(HOLIDAY_STATUS_FILTER_STORAGE_KEY, filter);
    } catch {
        // Private browsing can refuse storage; keep the filter in memory until reload.
    }
    listeners.forEach(listener => listener());
}

export function subscribeHolidayStatusFilter(listener: () => void) {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
    };
}
