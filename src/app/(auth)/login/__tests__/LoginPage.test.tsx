import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

const mockSignIn = vi.hoisted(() => vi.fn());

vi.mock('next-auth/react', () => ({
    signIn: mockSignIn,
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(),
}));

import LoginPage from '../page';

async function fillAndSubmit() {
    const user = userEvent.setup();
    const email = screen.getByLabelText(/email/i);
    const password = screen.getByLabelText(/^password$/i);
    await user.type(email, 'staff@hopes-corner.org');
    await user.type(password, 'wrong-password');
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    return { email, password };
}

describe('LoginPage improvements', () => {
    beforeEach(() => {
        mockSignIn.mockReset();
        mockSignIn.mockResolvedValue({ error: 'CredentialsSignin', ok: false, status: 401, url: null });
    });

    it('announces a failed sign-in, marks the password invalid, and focuses it', async () => {
        render(<LoginPage />);
        const { password } = await fillAndSubmit();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(/invalid email or password/i);
        expect(alert.id).toBe('login-error');
        expect(password).toHaveAttribute('aria-invalid', 'true');
        expect(password).toHaveAttribute('aria-describedby', 'login-error');
        expect(document.activeElement).toBe(password);
    });

    it('warns when Caps Lock is on in the password field', async () => {
        render(<LoginPage />);
        const password = screen.getByLabelText(/^password$/i);

        const pressKey = (capsLock: boolean) => {
            const event = new KeyboardEvent('keyup', { bubbles: true, cancelable: true, key: 'a' });
            Object.defineProperty(event, 'getModifierState', {
                value: (modifier: string) => modifier === 'CapsLock' && capsLock,
            });
            fireEvent(password, event);
        };

        pressKey(true);
        expect(await screen.findByText(/caps lock is on/i)).toBeDefined();
        expect(password).toHaveAttribute('aria-describedby', expect.stringContaining('caps-lock-warning'));

        pressKey(false);
        expect(screen.queryByText(/caps lock is on/i)).toBeNull();
    });

    it('gives the email field mobile-friendly input hints', () => {
        render(<LoginPage />);
        const email = screen.getByLabelText(/email/i);

        expect(email).toHaveAttribute('inputmode', 'email');
        expect(email).toHaveAttribute('autocapitalize', 'none');
        expect(email).toHaveAttribute('spellcheck', 'false');
    });

    it('uses a higher-contrast subtitle color', () => {
        render(<LoginPage />);
        const subtitle = screen.getByText(/guest check-in system/i);

        expect(subtitle.className).toContain('text-emerald-700');
        expect(subtitle.className).not.toContain('text-emerald-600');
    });

    it('uses dynamic viewport height without clipping overflow', () => {
        const { container } = render(<LoginPage />);
        const root = container.firstElementChild!;

        expect(root.className).toContain('min-h-dvh');
        expect(root.className).toContain('overflow-x-clip');
        expect(root.className).not.toContain('overflow-hidden');
        expect(root.className).not.toContain('min-h-screen');
    });

    it('shrinks the decorative figures on small screens and reduces card padding', () => {
        render(<LoginPage />);

        const card = screen.getByRole('heading', { name: /^sign in$/i }).closest('div')!;
        expect(card.className).toContain('p-6');
        expect(card.className).toContain('sm:p-8');

        for (const name of [/chef stirring/i, /guest taking a bite/i]) {
            const figures = screen.getAllByRole('img', { name });
            const mobileFigure = figures.find((fig) =>
                (fig.parentElement?.className || '').includes('w-14'),
            );
            expect(mobileFigure, 'expected a w-14 (small-screen) figure').toBeDefined();
            expect(mobileFigure!.parentElement!.className).toContain('sm:w-20');
        }
    });
});
