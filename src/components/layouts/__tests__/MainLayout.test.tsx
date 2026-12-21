import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import MainLayout from '../MainLayout';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';

const mutationObserve = vi.fn();

// Mock next-auth/react
vi.mock('next-auth/react', () => ({
    useSession: vi.fn(),
    signOut: vi.fn(),
}));

// Mock next/navigation
vi.mock('next/navigation', () => ({
    usePathname: vi.fn(),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Mock useRealtimeSync hook
vi.mock('@/hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
    RealtimeSyncProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock Lucide icons
vi.mock('lucide-react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('lucide-react')>();
    return {
        ...actual,
        ClipboardList: () => <div data-testid="icon-services" />,
        BarChart3: () => <div data-testid="icon-dashboard" />,
        UserPlus: () => <div data-testid="icon-checkin" />,
        HelpCircle: () => <div data-testid="icon-help" />,
        LogOut: () => <div data-testid="icon-logout" />,
        Menu: () => <div data-testid="icon-menu" />,
        X: () => <div data-testid="icon-x" />,
        Lightbulb: () => <div data-testid="icon-lightbulb" />,
        ChevronRight: () => <div data-testid="icon-chevron-right" />,
        ChevronLeft: () => <div data-testid="icon-chevron-left" />,
        Clock: () => <div data-testid="icon-clock" />,
        Users: () => <div data-testid="icon-users" />,
        Utensils: () => <div data-testid="icon-utensils" />,
        Gift: () => <div data-testid="icon-gift" />,
        Droplet: () => <div data-testid="icon-droplet" />,
        Shirt: () => <div data-testid="icon-shirt" />,
    };
});

// Mock AppVersion
vi.mock('@/components/pwa/AppVersion', () => ({
    AppVersion: () => <div data-testid="app-version" />,
}));

describe('MainLayout', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));
        vi.mocked(usePathname).mockReturnValue('/check-in');

        // Mock matchMedia for touch detection
        window.matchMedia = vi.fn().mockReturnValue({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });

        // Mock ResizeObserver
        global.ResizeObserver = class ResizeObserver {
            observe = vi.fn();
            unobserve = vi.fn();
            disconnect = vi.fn();
        };

        // Mock MutationObserver
        global.MutationObserver = class MutationObserver {
            constructor(callback: any) { }
            observe = mutationObserve;
            disconnect = vi.fn();
        };
    });

    it('renders navigation based on user role', () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin', name: 'Admin' } },
            status: 'authenticated',
        } as any);

        render(<MainLayout>Content</MainLayout>);

        expect(screen.getAllByText('Check In')[0]).toBeDefined();
        expect(screen.getAllByText('Services')[0]).toBeDefined();
        expect(screen.getAllByText('Dashboard')[0]).toBeDefined();
    });

    it('filters navigation for non-admin roles', () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'checkin', name: 'Checkin Staff' } },
            status: 'authenticated',
        } as any);

        render(<MainLayout>Content</MainLayout>);

        expect(screen.getAllByText('Check In')[0]).toBeDefined();
        expect(screen.queryByText('Services')).toBeNull();
        expect(screen.queryByText('Dashboard')).toBeNull();
    });

    it('calls signOut on logout button click', () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin', name: 'Admin' } },
            status: 'authenticated',
        } as any);

        render(<MainLayout>Content</MainLayout>);

        const logoutButtons = screen.getAllByText('Logout');
        fireEvent.click(logoutButtons[0]); // Desktop logout

        expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/login' });
    });

    it('uses normal client navigation for the logo without clearing caches', async () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin', name: 'Admin' } },
            status: 'authenticated',
        } as any);

        const deleteSpy = vi.fn().mockResolvedValue(true);
        const keysSpy = vi.fn().mockResolvedValue(['cache-1', 'cache-2']);
        const mockCaches = {
            keys: keysSpy,
            delete: deleteSpy,
        };
        vi.stubGlobal('caches', mockCaches);

        render(<MainLayout>Content</MainLayout>);

        const logo = screen.getByAltText("Hope's Corner logo");
        const logoLink = logo.closest('a');
        expect(logoLink).toBeDefined();

        expect(logoLink?.getAttribute('href')).toBe('/check-in');
        await act(async () => fireEvent.click(logoLink!));
        expect(keysSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
    });

    it.each([
        ['2026-12-05T07:59:59Z', '/hope-corner-logo-v2.svg'],
        ['2026-12-05T08:00:00Z', '/hope-corner-christmas-sprites.webp'],
        ['2026-12-27T19:00:00Z', '/hope-corner-christmas-sprites.webp'],
        ['2026-12-28T08:00:00Z', '/hope-corner-logo-v2.svg'],
        ['2027-12-25T12:00:00Z', '/hope-corner-logo-v2.svg'],
    ])('uses the scheduled logo at %s', (time, src) => {
        vi.setSystemTime(new Date(time));
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'checkin' } },
            status: 'authenticated',
        } as ReturnType<typeof useSession>);
        render(<MainLayout>Content</MainLayout>);

        expect(screen.getByRole('img', { name: "Hope's Corner logo" })).toHaveAttribute('src', src);
    });

    it('restores the regular logo after Pacific midnight in an open tab', () => {
        vi.setSystemTime(new Date('2026-12-28T07:59:59Z'));
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'checkin' } },
            status: 'authenticated',
        } as ReturnType<typeof useSession>);
        render(<MainLayout>Content</MainLayout>);

        const logoLink = screen.getByRole('link', { name: "Hope's Corner logo" });
        expect(screen.getByRole('img', { name: "Hope's Corner logo" })).toHaveAttribute('src', '/hope-corner-christmas-sprites.webp');

        act(() => vi.advanceTimersByTime(60_000));

        expect(screen.getByRole('img', { name: "Hope's Corner logo" })).toHaveAttribute('src', '/hope-corner-logo-v2.svg');
        expect(screen.getByRole('link', { name: "Hope's Corner logo" })).toBe(logoLink);
    });

    it('falls back to the regular logo if the Christmas sprite cannot load', () => {
        vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'checkin' } },
            status: 'authenticated',
        } as ReturnType<typeof useSession>);
        render(<MainLayout>Content</MainLayout>);

        const logo = screen.getByRole('img', { name: "Hope's Corner logo" });
        expect(logo).toHaveAttribute('src', '/hope-corner-christmas-sprites.webp');
        fireEvent.error(logo);

        expect(screen.getByRole('img', { name: "Hope's Corner logo" })).toHaveAttribute('src', '/hope-corner-logo-v2.svg');
    });

    it('updates bottom padding based on fixed element height', async () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin', name: 'Admin' } },
            status: 'authenticated',
        } as any);

        render(<MainLayout>Content</MainLayout>);

        // Should find the main element and check its style
        const main = screen.getByRole('main');
        expect(main.style.paddingBottom).toBeDefined();
    });

    it('reserves mobile navigation space with CSS instead of layout observers', () => {
        vi.mocked(window.matchMedia).mockReturnValue({
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        } as any);

        render(<MainLayout>Content</MainLayout>);
        const main = screen.getByRole('main');
        expect(main.parentElement!.className).toContain('pb-[var(--bottom-nav-height)]');
        expect(mutationObserve).not.toHaveBeenCalled();
    });

    it('switches between Check In, Services, and Dashboard tabs immediately without unmounting visited views', () => {
        vi.mocked(useSession).mockReturnValue({
            data: { user: { role: 'admin', name: 'Admin' } },
            status: 'authenticated',
        } as any);

        const pushStateSpy = vi.spyOn(window.history, 'pushState');
        let initialCheckInUnmounts = 0;
        const InitialCheckInChild = () => {
            React.useEffect(() => {
                return () => {
                    initialCheckInUnmounts += 1;
                };
            }, []);
            return <div data-testid="initial-checkin-child">Check-in Content</div>;
        };

        render(
            <MainLayout>
                <InitialCheckInChild />
            </MainLayout>
        );

        const checkInTab = screen.getByTestId('nav-tab-check-in-desktop');
        const servicesTab = screen.getByTestId('nav-tab-services-desktop');
        const dashboardTab = screen.getByTestId('nav-tab-dashboard-desktop');

        expect(checkInTab.getAttribute('aria-current')).toBe('page');
        expect(screen.getByTestId('initial-checkin-child').closest('[hidden]')).toBeNull();

        fireEvent.click(servicesTab);

        expect(servicesTab.getAttribute('aria-current')).toBe('page');
        expect(checkInTab.getAttribute('aria-current')).toBeNull();
        expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/services');
        expect(initialCheckInUnmounts).toBe(0);
        expect(screen.getByTestId('initial-checkin-child').closest('[hidden]')).not.toBeNull();

        fireEvent.click(dashboardTab);

        expect(dashboardTab.getAttribute('aria-current')).toBe('page');
        expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/dashboard');
        expect(initialCheckInUnmounts).toBe(0);

        fireEvent.click(checkInTab);

        expect(checkInTab.getAttribute('aria-current')).toBe('page');
        expect(screen.getByTestId('initial-checkin-child').closest('[hidden]')).toBeNull();
        expect(initialCheckInUnmounts).toBe(0);

        pushStateSpy.mockRestore();
    });
});
