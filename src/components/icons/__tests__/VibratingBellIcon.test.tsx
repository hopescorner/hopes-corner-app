import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { VibratingBellIcon } from '../VibratingBellIcon';

describe('VibratingBellIcon', () => {
    it('renders with default dimensions and data-testid', () => {
        render(<VibratingBellIcon />);
        const svg = screen.getByTestId('vibrating-bell-icon');
        expect(svg.tagName.toLowerCase()).toBe('svg');
        expect(svg.getAttribute('width')).toBe('24');
        expect(svg.getAttribute('height')).toBe('24');
    });

    it('applies custom size and className', () => {
        render(<VibratingBellIcon size={32} className="shrink-0 text-amber-500" />);
        const svg = screen.getByTestId('vibrating-bell-icon');
        expect(svg.getAttribute('width')).toBe('32');
        expect(svg.getAttribute('height')).toBe('32');
        expect(svg.getAttribute('class')).toContain('shrink-0');
        expect(svg.getAttribute('class')).toContain('text-amber-500');
    });

    it('renders swing, clapper, and wave animation groups', () => {
        const { container } = render(<VibratingBellIcon />);
        expect(container.querySelector('.reminder-bell-swing')).not.toBeNull();
        expect(container.querySelector('.reminder-bell-clapper')).not.toBeNull();
        expect(container.querySelector('.reminder-bell-waves')).not.toBeNull();
    });

    it('defaults to aria-hidden="true" and switches to role="img" when aria-label is passed', () => {
        const { rerender } = render(<VibratingBellIcon />);
        let svg = screen.getByTestId('vibrating-bell-icon');
        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect(svg.getAttribute('role')).toBeNull();

        rerender(<VibratingBellIcon aria-label="Active reminder" />);
        svg = screen.getByRole('img', { name: 'Active reminder' });
        expect(svg.getAttribute('aria-hidden')).toBeNull();
    });

    it('generates unique gradient IDs across multiple instances', () => {
        const { container } = render(
            <>
                <VibratingBellIcon />
                <VibratingBellIcon />
            </>
        );
        const gradients = Array.from(container.querySelectorAll('linearGradient'));
        expect(gradients).toHaveLength(2);
        const ids = gradients.map((g) => g.id);
        expect(new Set(ids).size).toBe(2);
        const svgs = Array.from(container.querySelectorAll('svg'));
        svgs.forEach((svg, idx) => {
            const fillTarget = svg.querySelector(`path[fill="url(#${ids[idx]})"]`);
            expect(fillTarget).not.toBeNull();
        });
    });
});
