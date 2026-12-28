/**
 * Seasonal UI helpers. Halloween, the turkey Easter egg, and the app
 * anniversary piñata repeat yearly.
 *
 * Halloween special: during October the header brand swaps the "o" in
 * "Hope's" for a pumpkin. Automatically reverts on November 1st.
 *
 * Turkey Easter egg: a wild turkey runs across the bottom of the
 * check-in page when the user scrolls to the bottom. Active from
 * November 15 through the last Thursday of November inclusive, then
 * disappears the next day. The last Thursday is computed per year.
 *
 * Anniversary piñata: celebrates the app's launch anniversary (Jan 21)
 * from 2 days before through 7 days after (Jan 19–28 inclusive) every
 * year starting with the 1st anniversary in 2027.
 *
 * Year in review: a year-end recap of meals, showers, laundry, bikes,
 * and holiday giving, available December 27–January 5. January shows
 * the finished previous year. It never pops up on its own; it opens
 * only from the header pill by the role label.
 */
import { todayPacificDateString } from '@/lib/utils/date';

export function isChristmasLogoSeason(date = todayPacificDateString()): boolean {
    return date >= '2026-12-05' && date <= '2026-12-27';
}

// Closed on New Year's Day. The first two services are Saturday and Monday.
export function isNewYearServiceDay(date = todayPacificDateString()): boolean {
    return date === '2027-01-02' || date === '2027-01-04';
}

/** Pacific YYYY-MM-DD launch date of the app; Jan 21 of each later year is an anniversary. */
export const APP_LAUNCH_DATE = '2026-01-21';
export const ANNIVERSARY_OPEN_EVENT = 'hopes-corner:open-anniversary-pinata';

const ANNIVERSARY_WINDOW_DAYS_BEFORE = 2;
const ANNIVERSARY_WINDOW_DAYS_AFTER = 7;

export interface AnniversaryDetails {
    /** Calendar year of this anniversary (e.g. 2028). */
    year: number;
    /** How many years since launch (1, 2, 3, ...). */
    years: number;
    /** Ordinal label such as "1st", "2nd", "3rd", "11th", "21st". */
    ordinal: string;
    heading: string;
    badgeLabel: string;
    turningLabel: string;
    yearsLabel: string;
    message: string;
    imageAlt: string;
    /** Per-year localStorage key so each anniversary auto-opens once. */
    storageKey: string;
    /** Inclusive YYYY-MM-DD start of the celebration window. */
    startDate: string;
    /** Inclusive YYYY-MM-DD end of the celebration window. */
    endDate: string;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
}

export function getOrdinalSuffix(value: number): string {
    const mod100 = value % 100;
    if (mod100 >= 11 && mod100 <= 13) return 'th';
    switch (value % 10) {
        case 1:
            return 'st';
        case 2:
            return 'nd';
        case 3:
            return 'rd';
        default:
            return 'th';
    }
}

/** Anniversary details for a calendar year, regardless of whether the window is open. */
export function getAnniversaryForYear(year: number): AnniversaryDetails | null {
    const launchYear = Number(APP_LAUNCH_DATE.slice(0, 4));
    if (!Number.isInteger(year) || year <= launchYear) return null;

    const years = year - launchYear;
    const celebrationDate = `${year}-${APP_LAUNCH_DATE.slice(5)}`;
    const ordinal = `${years}${getOrdinalSuffix(years)}`;
    const dateLabel = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(`${celebrationDate}T00:00:00Z`));

    return {
        year,
        years,
        ordinal,
        heading: years === 1 ? 'We are celebrating turning one!' : `We are celebrating turning ${years}!`,
        badgeLabel: `${dateLabel} • ${ordinal} Anniversary`,
        turningLabel: `Turning ${years}!`,
        yearsLabel: years === 1 ? '1 Year!' : `${years} Years!`,
        message: `Happy ${ordinal} Anniversary, Hope's Corner App! ${years === 1 ? 'One year' : `${years} years`} of meals, showers, laundry, bikes, and community.`,
        imageAlt: `Colorful ${ordinal} anniversary fiesta piñata`,
        storageKey: `hopes-corner:anniversary-pinata:${year}`,
        startDate: shiftIsoDate(celebrationDate, -ANNIVERSARY_WINDOW_DAYS_BEFORE),
        endDate: shiftIsoDate(celebrationDate, ANNIVERSARY_WINDOW_DAYS_AFTER),
    };
}

/** Anniversary details when `date` falls inside the celebration window, otherwise null. */
export function getAnniversaryDetails(date: string): AnniversaryDetails | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const details = getAnniversaryForYear(Number(date.slice(0, 4)));
    if (!details) return null;
    return date >= details.startDate && date <= details.endDate ? details : null;
}

export function isAnniversarySeason(date = todayPacificDateString()): boolean {
    return getAnniversaryDetails(date) !== null;
}

export function subscribeToPacificDate(notify: () => void): () => void {
    const timer = window.setInterval(notify, 60_000);
    document.addEventListener('visibilitychange', notify);
    return () => {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', notify);
    };
}

export function openAnniversaryPinata(): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(ANNIVERSARY_OPEN_EVENT));
    }
}

export const YEAR_IN_REVIEW_OPEN_EVENT = 'hopes-corner:open-year-in-review';

export interface YearInReviewDetails {
    year: number;
    /** Inclusive YYYY-MM-DD start of the year-in-review window. */
    startDate: string;
    /** Inclusive YYYY-MM-DD end of the year-in-review window (Dec 31). */
    endDate: string;
}

/**
 * Year-end recap window: Dec 27 through Jan 5 inclusive. December dates
 * recap the current year live; January dates recap the year that just
 * ended (e.g. Jan 1–5, 2027 shows the full 2026 records).
 */
export function getYearInReviewDetails(date: string): YearInReviewDetails | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const year = Number(date.slice(0, 4));
    const launchYear = Number(APP_LAUNCH_DATE.slice(0, 4));

    if (date >= `${year}-12-27` && date <= `${year}-12-31`) {
        return {
            year,
            startDate: `${year}-12-27`,
            endDate: `${year + 1}-01-05`,
        };
    }

    const recapYear = year - 1;
    if (recapYear >= launchYear && date >= `${year}-01-01` && date <= `${year}-01-05`) {
        return {
            year: recapYear,
            startDate: `${recapYear}-12-27`,
            endDate: `${year}-01-05`,
        };
    }

    return null;
}

export function isYearInReviewSeason(date = todayPacificDateString()): boolean {
    return getYearInReviewDetails(date) !== null;
}

export function getYearInReviewClickedStorageKey(year: number): string {
    return `hopes-corner:year-in-review-clicked:${year}`;
}

/** Records that the recap entry point was used, so its invite animation can stop. */
export function markYearInReviewClicked(year?: number): void {
    if (typeof window === 'undefined') return;
    const resolvedYear = year ?? Number(todayPacificDateString().slice(0, 4));
    try {
        window.localStorage.setItem(getYearInReviewClickedStorageKey(resolvedYear), 'clicked');
    } catch {
        return;
    }
}

export function openYearInReview(year?: number): void {
    if (typeof window !== 'undefined') {
        markYearInReviewClicked(year);
        window.dispatchEvent(new Event(YEAR_IN_REVIEW_OPEN_EVENT));
    }
}

export function isHalloweenSeason(date: Date = new Date()): boolean {
    // getMonth() is 0-indexed: 9 = October. November (10) returns false,
    // so the Halloween branding expires/reverts on Nov 1st with no cleanup.
    // Year is intentionally ignored, so this repeats every October.
    return date.getMonth() === 9;
}

/** Day-of-month (1-indexed) of the last Thursday of November in `year`. */
export function getLastThursdayOfNovember(year: number): number {
    // Start from Nov 30 and walk back to the most recent Thursday (getDay 4).
    const lastDay = new Date(year, 10, 30);
    const dow = lastDay.getDay();
    const daysSinceThursday = (dow - 4 + 7) % 7;
    return 30 - daysSinceThursday;
}

/** Last day (inclusive) the turkey Easter egg is active for `year`. */
export function getTurkeySeasonEnd(year: number): number {
    return getLastThursdayOfNovember(year);
}

/**
 * True from November 15 through the last Thursday of November inclusive,
 * every year. Inactive before Nov 15, after the last Thursday (i.e. it
 * disappears going into the last weekend), and all other months.
 */
export function isTurkeySeason(date: Date = new Date()): boolean {
    if (date.getMonth() !== 10) return false;
    const day = date.getDate();
    if (day < 15) return false;
    return day <= getLastThursdayOfNovember(date.getFullYear());
}
