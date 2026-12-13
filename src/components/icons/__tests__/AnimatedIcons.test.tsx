import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import AnimatedChef from '../AnimatedChef';
import AnimatedGuest from '../AnimatedGuest';

function expectUniqueClipIds(container: HTMLElement, expectedCount: number) {
    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs).toHaveLength(expectedCount);

    const ids = svgs.map((svg) => svg.querySelector('clipPath')?.id);
    expect(new Set(ids).size).toBe(expectedCount);

    svgs.forEach((svg) => {
        const id = svg.querySelector('clipPath')?.id;
        const group = svg.querySelector('g[clip-path]');
        expect(group?.getAttribute('clip-path')).toBe('url(#' + id + ')');
    });
}

describe('AnimatedChef / AnimatedGuest clip ids', () => {
    it('gives each AnimatedChef instance a unique clip id referenced by its group', () => {
        const { container } = render(<><AnimatedChef /><AnimatedChef /></>);
        expectUniqueClipIds(container, 2);
    });

    it('gives each AnimatedGuest instance a unique clip id referenced by its group', () => {
        const { container } = render(<><AnimatedGuest /><AnimatedGuest /></>);
        expectUniqueClipIds(container, 2);
    });
});
