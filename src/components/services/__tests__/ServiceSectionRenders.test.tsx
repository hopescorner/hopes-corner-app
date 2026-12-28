import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { ShowersSection } from '../ShowersSection';
import { LaundrySection } from '../LaundrySection';
import { BicycleSection } from '../BicycleSection';
import { HaircutsSection } from '../HaircutsSection';
import { MealsSection } from '../MealsSection';
import { DonationsSection } from '../DonationsSection';

// Mock stores
vi.mock('@/stores/useServicesStore', () => ({
    useServicesStore: vi.fn((selector) => {
        const state = {
            showerRecords: [],
            laundryRecords: [],
            bicycleRecords: [],
            haircutRecords: [],
            holidayRecords: [],
            isLoaded: true,
            addShowerRecord: vi.fn(),
            updateShowerStatus: vi.fn(),
            deleteShowerRecord: vi.fn(),
            cancelMultipleShowers: vi.fn(),
            addHaircutRecord: vi.fn(),
            deleteHaircutRecord: vi.fn(),
            loadFromSupabase: vi.fn(),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useWaiverStore', () => ({
    useWaiverStore: vi.fn(() => ({
        waiverVersion: 1,
    })),
}));

vi.mock('@/stores/useMealsStore', () => ({
    useMealsStore: vi.fn((selector) => {
        const state = {
            mealRecords: [],
            rvMealRecords: [],
            extraMealRecords: [],
            unitedEffortMealRecords: [],
            dayWorkerMealRecords: [],
            shelterMealRecords: [],
            lunchBagRecords: [],
            holidayRecords: [],
            haircutRecords: [],
            isLoaded: true,
            loadFailed: false,
            loadedSince: '2000-01-01',
            loadedDates: [],
            loadDate: vi.fn().mockResolvedValue(undefined),
            checkAndAddAutomaticMeals: vi.fn(),
            updateMealRecord: vi.fn(),
            deleteMealRecord: vi.fn(),
            deleteExtraMealRecord: vi.fn(),
            addBulkMealRecord: vi.fn(),
            deleteBulkMealRecord: vi.fn(),
            updateBulkMealRecord: vi.fn(),
            loadFromSupabase: vi.fn(),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useGuestsStore', () => ({
    useGuestsStore: vi.fn((selector) => {
        const state = {
            guests: [],
            warnings: [],
            guestProxies: [],
            loadGuestWarningsFromSupabase: vi.fn(),
            loadFromSupabase: vi.fn(),
            loadGuestProxiesFromSupabase: vi.fn(),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

vi.mock('@/stores/useDonationsStore', () => ({
    useDonationsStore: vi.fn(() => ({
        donationRecords: [],
        laPlazaRecords: [],
        loadFromSupabase: vi.fn(),
    })),
}));

vi.mock('@/stores/useSettingsStore', () => ({
    useSettingsStore: vi.fn((selector) => {
        const state = {
            autoMealAdditionsEnabled: true,
            updateAutoMealAdditionsEnabled: vi.fn(),
            loadSettings: vi.fn().mockResolvedValue(undefined),
        };
        return typeof selector === 'function' ? selector(state) : state;
    }),
}));

describe('Service Section Rendering', () => {
    it('ShowersSection renders correctly', () => {
        render(<ShowersSection />);
        expect(screen.getByText(/Manage Slots/i)).toBeDefined();
    });

    it('LaundrySection renders correctly', () => {
        render(<LaundrySection />);
        expect(screen.getByRole('heading', { name: 'Laundry' })).toBeDefined();
    });

    it('BicycleSection renders correctly', () => {
        render(<BicycleSection />);
        expect(screen.getByText(/Bicycle Repairs/i)).toBeDefined();
    });

    it('HaircutsSection renders correctly', () => {
        render(<HaircutsSection />);
        expect(screen.getByText(/Haircut Schedule/i)).toBeDefined();
    });

    it('MealsSection renders correctly', () => {
        render(<MealsSection />);
        expect(screen.getByRole('heading', { name: 'Meals' })).toBeDefined();
    });

    it('DonationsSection renders correctly', () => {
        render(<DonationsSection />);
        expect(screen.getByRole('heading', { name: /Donations/i })).toBeDefined();
    });
});
