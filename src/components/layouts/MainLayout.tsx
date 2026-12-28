'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HelpCircle, LogOut } from 'lucide-react';
import { BarsTabIcon, ClipboardTabIcon, GuestTabIcon } from '@/components/icons/TabIcons';
import { getDefaultRoute, getRoleLabel, ROLE_ACCESS, type UserRole } from '@/lib/auth/types';
import { AppVersion } from '@/components/pwa/AppVersion';
import { AppLogo } from '@/components/layouts/AppLogo';
import { YearInReviewHeaderButton } from '@/components/layouts/YearInReviewHeaderButton';
import { isHalloweenSeason } from '@/lib/seasonal';
import { useCheckInStore } from '@/stores/useCheckInStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { hydrateLegacyStoresFromSnapshot } from '@/lib/checkin/legacyAdapter';
import type { CheckInSnapshot } from '@/types/checkin';
import dynamic from 'next/dynamic';

const TutorialModal = dynamic(() => import('@/components/modals/TutorialModal').then((module) => module.TutorialModal));
const CheckInPageView = dynamic(() => import('@/components/checkin/CheckInClient'));
const ServicesPageView = dynamic(() => import('@/app/(protected)/services/page'));
const DashboardPageView = dynamic(() => import('@/app/(protected)/dashboard/page'));

const HEADER_BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-emerald-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200';

interface NavItem {
    id: string;
    label: string;
    icon: typeof BarsTabIcon;
    href: string;
}

const allNavItems: NavItem[] = [
    { id: 'check-in', label: 'Check In', icon: GuestTabIcon, href: '/check-in' },
    { id: 'services', label: 'Services', icon: ClipboardTabIcon, href: '/services' },
    { id: 'dashboard', label: 'Dashboard', icon: BarsTabIcon, href: '/dashboard' },
];

export default function MainLayout({ children }: { children: React.ReactNode }) {
    const { data: session } = useSession();
    const pathname = usePathname();
    const [showTutorial, setShowTutorial] = useState(false);
    const firstNavSwitchMarkRef = useRef(false);
    const snapshotPreloadingRef = useRef(false);

    const role = (session?.user?.role as UserRole) || 'checkin';
    const roleLabel = getRoleLabel(role);
    const allowedTabs = ROLE_ACCESS[role];
    const defaultRoute = getDefaultRoute(role);

    const navItems = useMemo(
        () => allNavItems.filter((item) => (allowedTabs as readonly string[]).includes(item.id)),
        [allowedTabs]
    );

    // Halloween special (October only): pumpkin replaces the "o" in "Hope's".
    // Automatically reverts on Nov 1st when isHalloweenSeason() goes false.
    const showHalloweenBrand = useMemo(() => isHalloweenSeason(), []);

    // Get tab matching current pathname
    const pathnameTab = navItems.find((item) => pathname.startsWith(item.href))?.id || navItems[0]?.id;
    const initialTabRef = useRef<string | undefined>(pathnameTab);
    if (!initialTabRef.current && pathnameTab) {
        initialTabRef.current = pathnameTab;
    }
    const initialTab = initialTabRef.current;

    const [selectedTab, setSelectedTab] = useState<string | undefined>(pathnameTab);
    const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set(pathnameTab ? [pathnameTab] : []));

    useEffect(() => {
        if (!pathnameTab) return;
        setSelectedTab(pathnameTab);
        setVisitedTabs((prev) => {
            if (prev.has(pathnameTab)) return prev;
            const next = new Set(prev);
            next.add(pathnameTab);
            return next;
        });
    }, [pathnameTab]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onPopState = () => {
            const currentPath = window.location.pathname;
            const matched = navItems.find((item) => currentPath.startsWith(item.href))?.id;
            if (!matched) return;
            setSelectedTab(matched);
            setVisitedTabs((prev) => {
                if (prev.has(matched)) return prev;
                const next = new Set(prev);
                next.add(matched);
                return next;
            });
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [navItems]);

    const activeTab = navItems.some((item) => item.id === selectedTab) ? selectedTab : pathnameTab;

    const preloadRouteIntent = useCallback((tabId: string) => {
        if (tabId === 'check-in') {
            void import('@/components/checkin/CheckInClient');
            const checkInState = typeof useCheckInStore.getState === 'function' ? useCheckInStore.getState() : null;
            if (checkInState && !checkInState.isReady && !snapshotPreloadingRef.current && typeof fetch === 'function') {
                snapshotPreloadingRef.current = true;
                fetch('/api/check-in/snapshot', { cache: 'no-store' })
                    .then((res) => (res.ok ? (res.json() as Promise<CheckInSnapshot>) : null))
                    .then((snapshot) => {
                        if (snapshot && useCheckInStore.getState?.()?.hydrate?.(snapshot)) {
                            hydrateLegacyStoresFromSnapshot(snapshot);
                        }
                    })
                    .catch(() => {})
                    .finally(() => {
                        snapshotPreloadingRef.current = false;
                    });
            }
            return;
        }
        if (tabId === 'services') {
            void import('@/app/(protected)/services/page');
            void import('@/components/services/OverviewSection');
            void useServicesStore.getState?.()?.ensureLoaded?.();
            void useGuestsStore.getState?.()?.ensureLoaded?.();
            void useMealsStore.getState?.()?.ensureLoaded?.();
            return;
        }
        if (tabId === 'dashboard') {
            void import('@/app/(protected)/dashboard/page');
            void import('@/components/admin/AnalyticsSection');
            void useMealsStore.getState?.()?.ensureLoaded?.();
            void useServicesStore.getState?.()?.ensureLoaded?.();
            void useGuestsStore.getState?.()?.ensureLoaded?.();
        }
    }, []);

    const handleNavClick = useCallback((event: React.MouseEvent<HTMLAnchorElement>, item: NavItem) => {
        if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
        ) {
            return;
        }
        event.preventDefault();
        if (!firstNavSwitchMarkRef.current) {
            firstNavSwitchMarkRef.current = true;
            if (typeof performance !== 'undefined') {
                performance.mark('nav:first-page-switch');
            }
        }
        setVisitedTabs((prev) => {
            if (prev.has(item.id)) return prev;
            const next = new Set(prev);
            next.add(item.id);
            return next;
        });
        setSelectedTab(item.id);
        if (typeof window !== 'undefined' && window.location.pathname !== item.href) {
            window.history.pushState(null, '', item.href);
        }
    }, []);

    const defaultNavItem = navItems.find((item) => item.href === defaultRoute);

    const handleLogout = async () => {
        await signOut({ callbackUrl: '/login' });
    };

    return (
        <div className="min-h-screen staff-workspace flex flex-col pb-[var(--bottom-nav-height)] md:pb-0">
            {/* Header */}
            <header className="bg-green-950 text-white shadow-sm">
                <div className="container mx-auto px-4">
                    <div className="flex h-16 items-center gap-3 md:h-20 short:h-14">
                        {/* Left Zone: Brand */}
                        <div className="flex shrink-0 items-center gap-2 lg:flex-1 lg:gap-3">
                            <Link
                                href={defaultRoute}
                                prefetch={true}
                                onClick={(e) => {
                                    if (defaultNavItem) handleNavClick(e, defaultNavItem);
                                }}
                                className="relative inline-flex items-center p-1 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200"
                            >
                                <AppLogo
                                    staffHeader
                                    alt="Hope's Corner logo"
                                    className="h-10 w-auto lg:h-12 short:h-9"
                                />
                            </Link>
                            <div className="max-[359px]:hidden md:hidden lg:block">
                                <h1
                                    className="whitespace-nowrap text-lg font-bold leading-tight font-heading lg:text-xl"
                                    aria-label="Hope's Corner"
                                >
                                    {showHalloweenBrand ? (
                                        <>
                                            H<span aria-hidden="true">🎃</span>
                                            pe&apos;s Corner
                                            <span className="sr-only"> (Halloween)</span>
                                        </>
                                    ) : (
                                        <>Hope&apos;s Corner</>
                                    )}
                                </h1>
                                <p className="hidden whitespace-nowrap text-xs text-emerald-100 lg:block short:hidden">
                                    Guest Check-In System
                                </p>
                            </div>
                        </div>

                        {/* Center Zone: Primary Navigation (tablet and desktop) */}
                        <nav aria-label="Primary" className="hidden flex-1 justify-center md:flex lg:flex-none">
                            <div className="inline-flex items-center gap-1 bg-emerald-900/50 rounded-xl p-1">
                                {navItems.map((item) => {
                                    const Icon = item.icon;
                                    const isActive = activeTab === item.id;
                                    return (
                                        <Link
                                            key={item.id}
                                            href={item.href}
                                            prefetch={true}
                                            data-testid={`nav-tab-${item.id}-desktop`}
                                            onClick={(e) => handleNavClick(e, item)}
                                            onMouseEnter={() => preloadRouteIntent(item.id)}
                                            onFocus={() => preloadRouteIntent(item.id)}
                                            aria-current={isActive ? 'page' : undefined}
                                            className={`relative flex min-h-12 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-base font-semibold transition-all short:min-h-11 lg:gap-2.5 lg:px-5 xl:px-6 duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 ${isActive
                                                ? 'bg-white text-emerald-900 shadow-md'
                                                : 'text-emerald-100 hover:bg-emerald-800/60 hover:text-white'
                                                }`}
                                        >
                                            <Icon size={18} active={isActive} />
                                            <span>{item.label}</span>
                                        </Link>
                                    );
                                })}
                            </div>
                        </nav>

                        {/* Right Zone: User Controls (label collapses to an icon below lg) */}
                        <div className="ml-auto flex shrink-0 items-center gap-1 lg:ml-0 lg:flex-1 lg:justify-end lg:gap-2">
                            <YearInReviewHeaderButton />
                            <span className="hidden whitespace-nowrap rounded-full bg-emerald-900 px-3 py-1 text-xs font-semibold text-emerald-100 lg:block">
                                {roleLabel}
                            </span>
                            <button
                                type="button"
                                onClick={() => setShowTutorial(true)}
                                className={HEADER_BUTTON}
                                aria-label="Help"
                                title="Need help?"
                            >
                                <HelpCircle size={22} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className={`${HEADER_BUTTON} gap-2 text-sm font-semibold lg:bg-emerald-800 lg:px-4 lg:text-white`}
                                title="Logout"
                            >
                                <LogOut size={20} aria-hidden="true" />
                                <span className="sr-only lg:not-sr-only">Logout</span>
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            {/* Main Content */}
            <main
                className="container mx-auto flex-1 px-4 pt-4 pb-8 md:px-6 min-h-[calc(100vh-4rem)]"
            >
                <div className="max-w-7xl mx-auto space-y-4">
                    <div hidden={Boolean(initialTab && activeTab !== initialTab)}>
                        {children}
                    </div>
                    {navItems.map((item) => {
                        if (item.id === initialTab || !visitedTabs.has(item.id)) return null;
                        return (
                            <div key={item.id} hidden={activeTab !== item.id}>
                                {item.id === 'check-in' && <CheckInPageView />}
                                {item.id === 'services' && <ServicesPageView />}
                                {item.id === 'dashboard' && <DashboardPageView />}
                            </div>
                        );
                    })}
                </div>
            </main>

            {/* Mobile Bottom Navigation */}
            <nav
                aria-label="Primary"
                className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-emerald-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80"
                data-fixed-bottom
                style={{ height: 'var(--bottom-nav-height)', paddingBottom: 'env(safe-area-inset-bottom)' }}
            >
                <div
                    className={`mx-auto grid h-full max-w-lg gap-1 px-2 py-1.5 ${navItems.length === 1
                        ? 'grid-cols-1'
                        : navItems.length === 2
                            ? 'grid-cols-2'
                            : navItems.length === 3
                                ? 'grid-cols-3'
                                : 'grid-cols-4'
                        }`}
                >
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        return (
                            <Link
                                key={item.id}
                                href={item.href}
                                prefetch={true}
                                data-testid={`nav-tab-${item.id}-mobile`}
                                onClick={(e) => handleNavClick(e, item)}
                                onMouseEnter={() => preloadRouteIntent(item.id)}
                                onFocus={() => preloadRouteIntent(item.id)}
                                aria-current={isActive ? 'page' : undefined}
                                className={`flex flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold transition-colors short:flex-row short:gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${isActive
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'text-slate-600 hover:bg-emerald-50'
                                    }`}
                            >
                                <Icon size={22} active={isActive} />
                                <span className="leading-none">{item.label.replace(' Dashboard', '')}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>

            {/* Footer */}
            <footer className="border-t border-emerald-200 bg-white py-4 md:py-6">
                <div className="container mx-auto px-4 text-center space-y-2">
                    <p className="hidden text-sm text-emerald-700 md:block">Hope&apos;s Corner Guest Check-In System</p>
                    <p className="hidden text-xs text-emerald-700 md:block">
                        &copy; {new Date().getFullYear()} - Building community one meal and shower at a time
                    </p>
                    <AppVersion />
                </div>
            </footer>

            <TutorialModal
                isOpen={showTutorial}
                onClose={() => setShowTutorial(false)}
            />
        </div>
    );
}
