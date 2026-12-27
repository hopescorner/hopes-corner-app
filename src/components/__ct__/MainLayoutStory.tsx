import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import MainLayout from '@/components/layouts/MainLayout';
import type { UserRole } from '@/lib/auth/types';
// The mock for next-auth/react is resolved via Vite alias in playwright-ct.config.ts
// @ts-expect-error __setMockSession is exported by our mock, not the real next-auth/react
import { __setMockSession } from 'next-auth/react';

export function MainLayoutStory({ role = 'staff' }: { role?: UserRole }) {
    __setMockSession({ data: { user: { role } }, status: 'authenticated' });
    return (
        <PathnameContext.Provider value="/check-in">
            <MainLayout>
                <div className="h-[1500px] rounded-2xl bg-white p-6">Page content</div>
            </MainLayout>
        </PathnameContext.Provider>
    );
}

export function MainLayoutShellStory({
    children,
    role = 'staff',
    pathname = '/services',
}: {
    children: React.ReactNode;
    role?: UserRole;
    pathname?: string;
}) {
    __setMockSession({ data: { user: { role } }, status: 'authenticated' });
    return (
        <PathnameContext.Provider value={pathname}>
            <MainLayout>{children}</MainLayout>
        </PathnameContext.Provider>
    );
}
