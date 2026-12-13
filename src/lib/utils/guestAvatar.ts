import { type Guest } from '@/stores/useGuestsStore';

const AVATAR_PALETTES = [
    { bg: 'bg-emerald-100 dark:bg-emerald-950', text: 'text-emerald-800 dark:text-emerald-200', border: 'border-emerald-200 dark:border-emerald-800' },
    { bg: 'bg-sky-100 dark:bg-sky-950', text: 'text-sky-800 dark:text-sky-200', border: 'border-sky-200 dark:border-sky-800' },
    { bg: 'bg-violet-100 dark:bg-violet-950', text: 'text-violet-800 dark:text-violet-200', border: 'border-violet-200 dark:border-violet-800' },
    { bg: 'bg-amber-100 dark:bg-amber-950', text: 'text-amber-900 dark:text-amber-200', border: 'border-amber-200 dark:border-amber-800' },
    { bg: 'bg-rose-100 dark:bg-rose-950', text: 'text-rose-800 dark:text-rose-200', border: 'border-rose-200 dark:border-rose-800' },
    { bg: 'bg-teal-100 dark:bg-teal-950', text: 'text-teal-800 dark:text-teal-200', border: 'border-teal-200 dark:border-teal-800' },
    { bg: 'bg-indigo-100 dark:bg-indigo-950', text: 'text-indigo-800 dark:text-indigo-200', border: 'border-indigo-200 dark:border-indigo-800' },
    { bg: 'bg-cyan-100 dark:bg-cyan-950', text: 'text-cyan-800 dark:text-cyan-200', border: 'border-cyan-200 dark:border-cyan-800' },
    { bg: 'bg-orange-100 dark:bg-orange-950', text: 'text-orange-800 dark:text-orange-200', border: 'border-orange-200 dark:border-orange-800' },
    { bg: 'bg-fuchsia-100 dark:bg-fuchsia-950', text: 'text-fuchsia-800 dark:text-fuchsia-200', border: 'border-fuchsia-200 dark:border-fuchsia-800' },
];

export function getGuestInitials(guest?: Partial<Guest> | null): string {
    if (!guest) return 'G';
    const first = (guest.preferredName || guest.firstName || '').trim();
    const last = (guest.lastName || '').trim();

    if (first && last) {
        return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
    }
    if (first) {
        const parts = first.split(/\s+/);
        if (parts.length >= 2) {
            return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
        }
        return first.slice(0, 2).toUpperCase();
    }
    if (guest.name) {
        const parts = guest.name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
        }
        return parts[0].slice(0, 2).toUpperCase();
    }
    return 'G';
}

export function getGuestAvatarColor(seed?: string | null): { bg: string; text: string; border: string } {
    if (!seed) return AVATAR_PALETTES[0];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
        hash = (hash << 5) - hash + seed.charCodeAt(i);
        hash |= 0;
    }
    const index = Math.abs(hash) % AVATAR_PALETTES.length;
    return AVATAR_PALETTES[index];
}
