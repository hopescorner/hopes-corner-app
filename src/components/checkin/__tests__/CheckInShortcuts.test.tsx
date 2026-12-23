import { queueCommand, removeQueuedCommand } from '@/lib/checkin/offlineQueue';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import CheckInClient from '../CheckInClient';
import { useModalStore } from '@/stores/useModalStore';
import type { CheckInSnapshot } from '@/types/checkin';

const weekRows = vi.hoisted(() => ({ data: [] as { guest_id: string; status: string }[] }));
vi.mock('@/lib/supabase/client', () => {
    const chain: any = new Proxy(() => chain, {
        get: (_target, prop) => {
            if (prop === 'neq') return () => Promise.resolve({ data: weekRows.data, error: null });
            if (prop === 'then') return (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve);
            return chain;
        },
        apply: () => chain,
    });
    return { createClient: () => chain };
});
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'staff' } }, status: 'authenticated' }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const TODAY = '2026-12-23';
const person = (id: string, firstName: string, extra = {}) => ({
    id, guestId: id, firstName, lastName: 'Tester', name: `${firstName} Tester`, preferredName: '', housingStatus: 'Unhoused',
    age: 'Adult 18-59', gender: 'Unknown', location: 'Mountain View', bannedAt: null, bannedUntil: null, banReason: '', isBanned: false,
    bannedFromMeals: false, bannedFromShower: false, bannedFromLaundry: false, bannedFromBicycle: false, shelterGuest: false,
    createdAt: '', updatedAt: '', warningCount: 0, linkedGuestCount: 0, reminderCount: 0, lastVisitDate: null, recentMeal: false, ...extra,
});
const snapshot = {
    generatedAt: `${TODAY}T17:00:00Z`, directoryVersion: 'v1', serviceDate: TODAY, dailyNotes: [],
    guests: [person('free', 'Freya'), person('booked', 'Boris'), person('banned', 'Bianca', { isBanned: true, bannedFromShower: true }), person('limit', 'Lionel')],
    todayByGuest: { booked: { mealCount: 0, extraMealCount: 0, totalMeals: 0, shower: { id: 's1', time: '10:30', status: 'booked' }, laundry: null, bicycle: null, haircut: null, holiday: null } },
} as CheckInSnapshot;

const select = async (name: string) => {
    const search = screen.getAllByRole('textbox')[0] ?? screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: name } });
    await screen.findByRole('heading', { name: new RegExp(name) });
    act(() => search.blur());
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T09:00:00-08:00`));
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('fetch', vi.fn(async (url) =>
        String(url).endsWith('/duplicates') ? Response.json([]) : new Response(null, { status: 503 })
    ));
    weekRows.data = [{ guest_id: 'limit', status: 'done' }, { guest_id: 'limit', status: 'done' }];
    useModalStore.setState({ showerPickerGuest: null, laundryPickerGuest: null });
    render(<CheckInClient initialSnapshot={snapshot} v2Enabled />);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('S and L check-in shortcuts', () => {
    it('open the pickers for a guest who can book', async () => {
        await select('Freya');
        fireEvent.keyDown(document.body, { key: 's' });
        expect(useModalStore.getState().showerPickerGuest?.id).toBe('free');
        fireEvent.keyDown(document.body, { key: 'l' });
        expect(useModalStore.getState().laundryPickerGuest?.id).toBe('free');
    });
    it.each([
        ['Boris', 'Boris already has a shower booked at 10:30 AM'],
        ['Bianca', 'Bianca is banned from showers'],
    ])('S explains why %s cannot book', async (name, message) => {
        await select(name);
        fireEvent.keyDown(document.body, { key: 's' });
        expect(toast.error).toHaveBeenCalledWith(message);
        expect(useModalStore.getState().showerPickerGuest).toBeNull();
    });
    it('the card and L both show the weekly laundry limit', async () => {
        await select('Lionel');
        await waitFor(() => expect(screen.getByText(/2\/2 this week, back Monday/)).toBeInTheDocument());
        fireEvent.keyDown(document.body, { key: 'l' });
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/laundry limit/));
        expect(useModalStore.getState().laundryPickerGuest).toBeNull();
    });
    it('do nothing while a booking window is open', async () => {
        await select('Freya');
        const dialog = document.createElement('dialog');
        dialog.setAttribute('open', '');
        document.body.append(dialog);
        fireEvent.keyDown(document.body, { key: 's' });
        dialog.remove();
        expect(useModalStore.getState().showerPickerGuest).toBeNull();
    });
});

describe('search and check-in', () => {
    it('clears even a failed search while typing', async () => {
        const search = screen.getByRole('textbox');
        fireEvent.change(search, { target: { value: 'zzzzz' } });
        await screen.findByText(/No matches for/);
        fireEvent.keyDown(search, { key: 'Escape' });
        expect(search).toHaveValue('');
        expect(search).toHaveFocus();
    });

    it('puts matches before service availability and offers one clear control', async () => {
        const search = screen.getByRole('textbox');
        fireEvent.change(search, { target: { value: 'Tester' } });
        const first = (await screen.findAllByRole('heading', { name: /Tester/ }))[0];
        expect(first.compareDocumentPosition(screen.getByText('Showers')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Clear search' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Clear selection' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Complete check-in' })).toBeVisible();
    });

    it('highlights prefixes and initials without breaking the accessible name', async () => {
        const search = screen.getByRole('textbox');
        for (const [query, marks] of [['fre', ['Fre']], ['ft', ['F', 'T']], ['te fr', ['Fr', 'Te']]] as const) {
            fireEvent.change(search, { target: { value: query } });
            const heading = await screen.findByRole('heading', { name: 'Freya Tester' });
            expect([...heading.querySelectorAll('mark')].map(el => el.textContent)).toEqual(marks);
        }
    });

    it('moves from search to the first match and back without logging a meal', async () => {
        const search = screen.getByRole('textbox');
        fireEvent.change(search, { target: { value: 'Freya' } });
        const heading = await screen.findByRole('heading', { name: 'Freya Tester' });
        fireEvent.keyDown(search, { key: 'ArrowDown' });
        expect(document.activeElement?.contains(heading)).toBe(true);
        fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
        expect(search).toHaveFocus();
    });

    it('uses the card command and confirms the selected guest after a keyboard meal', async () => {
        await select('Freya');
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ recordId: 'new-meal', mealCount: 2, extraMealCount: 0, totalMeals: 2 }));
        fireEvent.keyDown(document.activeElement!, { key: '2' });
        expect(await screen.findByLabelText('Saved for Freya Tester')).toBeVisible();
        expect(screen.getByTitle('Total meals served today')).toHaveTextContent('2');
        expect(screen.getByRole('button', { name: 'Complete check-in' })).toBeVisible();
    });
});

it('keeps queued meals distinct from confirmed ones after a refresh', async () => {
    await act(async () => {
        await queueCommand({ id: 'offline', url: '/api/check-in/commands', body: { guestId: 'free' }, timestamp: Date.now() });
    });
    try {
        await select('Freya');
        expect(await screen.findByText('1 pending')).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Log 1 meal' })).toBeNull();
        expect(screen.getByTestId('service-rail')).toHaveClass('bg-amber-500');
        expect(screen.queryByRole('button', { name: 'Complete check-in' })).toBeNull();
    } finally {
        await act(async () => { await removeQueuedCommand('offline'); });
    }
});
