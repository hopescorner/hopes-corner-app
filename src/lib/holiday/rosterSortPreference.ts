// The roster sort stays on this device across reloads and app updates.
export type HolidayTicketSortDirection = 'descending' | 'ascending';

const KEY = 'hopes-corner:holiday-ticket-sort';
const listeners = new Set<() => void>();
let unsaved: HolidayTicketSortDirection = 'descending';

export function readHolidayTicketSort(): HolidayTicketSortDirection {
    try {
        return window.localStorage.getItem(KEY) === 'ascending' ? 'ascending' : 'descending';
    } catch {
        return unsaved;
    }
}

export function saveHolidayTicketSort(direction: HolidayTicketSortDirection) {
    try {
        window.localStorage.setItem(KEY, direction);
    } catch {
        // Private browsing can refuse storage. The sort then lasts until reload.
        unsaved = direction;
    }
    listeners.forEach(listener => listener());
}

export function subscribeHolidayTicketSort(listener: () => void) {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
    };
}
