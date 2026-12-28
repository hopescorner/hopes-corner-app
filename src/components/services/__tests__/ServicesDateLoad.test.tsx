import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { pacificDateStringFrom, todayPacificDateString } from '@/lib/utils/date';
import { ShowersSection } from '../ShowersSection';
import { LaundrySection } from '../LaundrySection';
import { BicycleSection } from '../BicycleSection';
import { TimelineSection } from '../TimelineSection';

vi.mock('next-auth/react', () => ({
    useSession: () => ({ data: { user: { role: 'checkin' } }, status: 'authenticated' }),
}));
vi.mock('../ServiceDayNote', () => ({ ServiceDayNote: () => null }));
vi.mock('@/components/ui/CompactWaiverIndicator', () => ({ CompactWaiverIndicator: () => null }));

const today = todayPacificDateString();
const daysAgo = (days: number) => pacificDateStringFrom(new Date(Date.parse(`${today}T20:00:00Z`) - days * 86_400_000));
const old = daysAgo(1);
const loadDate = vi.fn();

// Bicycles has no saved date, so step back a day. The cutoff is set to match.
const openOldDate = (Section: ComponentType) => {
    for (const key of ['showers', 'laundry', 'timeline']) {
        sessionStorage.setItem(`service-view:${key}-date`, JSON.stringify(old));
    }
    const view = render(<Section />);
    if (Section === BicycleSection) {
        fireEvent.click(view.container.querySelector('button')!);
    }
};

beforeEach(() => {
    sessionStorage.clear();
    loadDate.mockReset().mockReturnValue(new Promise(() => {}));
    useServicesStore.setState({
        ...useServicesStore.getInitialState(), isLoaded: true, lastLoadedAt: 'first', loadedSince: old, loadDate,
    }, true);
    useGuestsStore.setState({ guests: [{ id: 'g1', name: 'John Doe' }] as any });
});

describe.each([
    ['Showers', ShowersSection, 'showers', 'No active showers found'],
    ['Laundry', LaundrySection, 'laundry', 'No laundry'],
    ['Bicycles', BicycleSection, 'bicycle repairs', 'No repairs'],
    ['Timeline', TimelineSection, 'services', 'No services for this view'],
] as [string, ComponentType, string, string][])('%s outside the loaded window', (_name, Section, label, emptyText) => {
    it('fetches the day and shows loading instead of an empty day', () => {
        openOldDate(Section);
        expect(loadDate).toHaveBeenCalledTimes(1);
        expect(loadDate).toHaveBeenCalledWith(old);
        expect(screen.getByText(`Loading ${label} for this date…`)).toBeVisible();
        for (const node of screen.queryAllByText(new RegExp(emptyText, 'i'))) expect(node).not.toBeVisible();
    });

    it('offers a retry when the fetch fails', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        loadDate.mockRejectedValueOnce(new Error('offline'));
        openOldDate(Section);
        expect(await screen.findByRole('alert')).toHaveTextContent(`Could not load ${label}`);
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(loadDate).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
        spy.mockRestore();
    });

    it('refreshes a loaded old day after a periodic reload without hiding it', () => {
        useServicesStore.setState({ loadedDates: [old] });
        openOldDate(Section);
        expect(loadDate).not.toHaveBeenCalled();
        act(() => useServicesStore.setState({ lastLoadedAt: 'second' }));
        expect(loadDate).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/for this date…/)).toBeNull();
    });

    it('does not fetch days inside the window', () => {
        useServicesStore.setState({ loadedSince: daysAgo(45) });
        openOldDate(Section);
        expect(loadDate).not.toHaveBeenCalled();
        expect(screen.queryByText(/for this date…/)).toBeNull();
    });
});

it('does not add loads from a looked-up old day to today\'s pickup alert', () => {
    const load = (id: string, dateKey: string) => ({ id, guestId: 'g1', status: 'done', laundryType: 'onsite', date: `${dateKey}T20:00:00Z`, dateKey }) as any;
    useServicesStore.setState({
        loadedSince: daysAgo(45), loadedDates: [daysAgo(50)],
        laundryRecords: [load('recent', daysAgo(3)), load('looked-up', daysAgo(50))],
    });
    render(<LaundrySection />);
    expect(screen.getByText(/Previous Day Laundry — Action Required \(1\)/)).toBeInTheDocument();
});
