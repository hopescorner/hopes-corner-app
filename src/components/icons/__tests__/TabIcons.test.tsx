import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import * as TabIcons from '../TabIcons';

const css = readFileSync('src/app/tab-icons.css', 'utf8');

describe.each(Object.entries(TabIcons))('%s', (_name, Icon) => {
    it('animates only while active and is hidden from assistive tech', () => {
        const { container, rerender } = render(<Icon />);
        const svg = container.querySelector('svg')!;
        expect(svg).toHaveAttribute('aria-hidden', 'true');
        expect(svg).not.toHaveClass('tab-icon-active');
        expect(container.querySelector('.ti-extra')).toBeNull();

        rerender(<Icon active />);
        expect(svg).toHaveClass('tab-icon-active');
    });

    it('has a CSS animation for its moving parts', () => {
        const { container } = render(<Icon active />);
        const parts = [...container.querySelectorAll('[class*="ti-"]')].filter((el) => el.tagName !== 'svg');
        expect(parts.length).toBeGreaterThan(0);
        for (const part of parts) {
            expect([...part.classList].some((name) => css.includes(`.${name} {`) && new RegExp(`\\.${name} \\{[^}]*animation: ti-`).test(css))).toBe(true);
        }
    });
});
