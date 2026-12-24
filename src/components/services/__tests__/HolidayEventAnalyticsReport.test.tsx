import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { HolidayEventAnalyticsReport } from '../HolidayEventAnalyticsReport';
import type { HolidayRegistration } from '@/types/holiday';

const sampleRegistrations: HolidayRegistration[] = [
    {
        id: 'r-1',
        ticketNumber: 46,
        eventYear: 2026,
        parentName: 'Sensitive Parent Name',
        phone: '(650) 555-9876',
        city: 'Mountain View',
        housingStatus: 'house_apartment',
        incomeRange: '0_40k',
        timeSlot: '09:40 AM - 10:00 AM',
        language: 'es',
        status: 'checked_in',
        groceryCards: 1,
        teenCards: 0,
        recordedCardCount: 1,
        notes: 'Sensitive staff note',
        checkedInAt: '2026-12-20T18:20:00Z',
        updatedAt: '2026-12-20T19:00:00Z',
        children: [{ id: 'c1', name: 'Kid', age: 8, ageGroup: 'child' }],
        createdAt: '2026-12-01T12:00:00Z',
    },
];

describe('HolidayEventAnalyticsReport', () => {
    it.each(['staff', 'board'] as const)('omits registration language statistics and staffing advice in %s view', (variant) => {
        render(<HolidayEventAnalyticsReport registrations={sampleRegistrations} variant={variant} />);

        expect(screen.getByText('Slot Attendance & No-Shows')).toBeInTheDocument();
        expect(screen.queryByText(/non-English registrations/i)).toBeNull();
        expect(screen.queryByText(/bilingual greeters/i)).toBeNull();
        expect(screen.queryByText('Registration Languages')).toBeNull();
    });

    it('shows named outliers in staff view', () => {
        render(
            <HolidayEventAnalyticsReport
                registrations={sampleRegistrations}
                variant="staff"
                referenceDate="2026-12-20"
            />
        );
        expect(screen.getByTestId('holiday-event-analytics-staff')).toBeInTheDocument();
        expect(screen.queryByTestId('analytics-deidentified-badge')).toBeNull();
        expect(screen.getAllByText(/#46 · Sensitive Parent Name/).length).toBeGreaterThan(0);
        expect(screen.getByText('Likely post-edit')).toBeInTheDocument();
    });

    it('strictly omits PII in board view', () => {
        render(
            <HolidayEventAnalyticsReport
                registrations={sampleRegistrations}
                variant="board"
                referenceDate="2026-12-20"
            />
        );
        const section = screen.getByTestId('holiday-event-analytics-board');
        expect(screen.getByTestId('analytics-deidentified-badge')).toBeInTheDocument();
        expect(screen.getByTestId('analytics-deidentified-outliers')).toBeInTheDocument();
        expect(section.textContent).not.toContain('Sensitive Parent Name');
        expect(section.textContent).not.toContain('#46');
        expect(section.textContent).not.toContain('555-9876');
        expect(section.textContent).not.toContain('Sensitive staff note');
    });

    it('shows empty state when no families are checked in', () => {
        render(
            <HolidayEventAnalyticsReport
                registrations={[{ ...sampleRegistrations[0], status: 'registered', checkedInAt: undefined }]}
                variant="staff"
            />
        );
        expect(screen.getByText(/once families begin checking in/i)).toBeInTheDocument();
    });
});
