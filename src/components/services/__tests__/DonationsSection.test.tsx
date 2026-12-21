import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { DonationsSection, groupDonationsByItem, groupDonationsByDonor, getRecentItemNames, QuickSelectItem, DonorGroup } from '../DonationsSection';
import { DonationRecord } from '@/stores/useDonationsStore';

// Mock the stores
const mockDonationsStore = {
    donationRecords: [] as DonationRecord[],
    isLoaded: true,
    isLoading: false,
    addDonation: vi.fn().mockResolvedValue({ id: 'd-new' }),
    updateDonation: vi.fn().mockResolvedValue(true),
    deleteDonation: vi.fn().mockResolvedValue(true),
};

vi.mock('next-auth/react', () => ({
    useSession: vi.fn(() => ({
        data: { user: { role: 'admin' } },
        status: 'authenticated',
    })),
}));

vi.mock('@/stores/useDonationsStore', () => ({
    useDonationsStore: () => mockDonationsStore
}));

vi.mock('@/lib/utils/date', () => ({
    todayPacificDateString: () => '2024-01-15',
    pacificDateStringFrom: (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    },
    formatTimeInPacific: () => '12:00 PM',
    formatPacificTimeString: (timeStr: string) => timeStr,
}));

vi.mock('@/lib/utils/donationUtils', () => ({
    calculateServings: () => 20,
    calculateDonationValue: (records: any[] = []) => records.reduce((sum, r) => {
        const weight = Number(r.weightLbs ?? r.weight_lbs);
        return sum + (Number.isFinite(weight) && weight > 0 ? weight * 1.97 : 0);
    }, 0),
    deriveDonationDateKey: (record: any) => record.dateKey || '2024-01-15',
    formatDonationCurrency: (value: number) => `$${value.toFixed(2)}`,
    formatProteinAndCarbsClipboardText: () => 'Mock clipboard text',
    formatDonationsClipboardText: () => 'Mock clipboard text',
    formatDonationsClipboardHtml: () => '<p>Mock clipboard html</p>',
    DENSITY_SERVINGS: { light: 10, medium: 20, high: 30 },
    normalizeDonationKey: (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase(),
    normalizeDonationDisplay: (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' '),
    getItemSuggestions: (records: any[] = [], limit = 20) => {
        const byKey = new Map();
        for (const r of records || []) {
            const key = String(r?.itemName ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
            if (!key) continue;
            const display = String(r?.itemName ?? '').trim().replace(/\s+/g, ' ');
            const time = new Date(r?.donatedAt || r?.createdAt || 0).getTime();
            const existing = byKey.get(key);
            if (!existing) byKey.set(key, { count: 1, display, lastTime: time });
            else { existing.count += 1; if (time >= existing.lastTime) { existing.lastTime = time; existing.display = display; } }
        }
        return Array.from(byKey.values()).sort((a, b) => b.count - a.count || b.lastTime - a.lastTime).slice(0, limit).map((v) => v.display);
    },
    getDonorSuggestions: (records: any[] = [], limit = 10) => {
        const byKey = new Map();
        for (const r of records || []) {
            const key = String(r?.donor ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
            if (!key) continue;
            const display = String(r?.donor ?? '').trim().replace(/\s+/g, ' ');
            const time = new Date(r?.donatedAt || r?.createdAt || 0).getTime();
            const existing = byKey.get(key);
            if (!existing) byKey.set(key, { count: 1, display, lastTime: time });
            else { existing.count += 1; if (time >= existing.lastTime) { existing.lastTime = time; existing.display = display; } }
        }
        return Array.from(byKey.values()).sort((a, b) => b.count - a.count || b.lastTime - a.lastTime).slice(0, limit).map((v) => v.display);
    },
}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
        custom: vi.fn(),
        dismiss: vi.fn(),
    }
}));

Object.assign(navigator, {
    clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
    },
});

// Create sample donation records for testing
const createDonationRecord = (overrides: Partial<DonationRecord> = {}): DonationRecord => ({
    id: `id-${Math.random().toString(36).substr(2, 9)}`,
    type: 'Protein',
    itemName: 'Chicken breast',
    trays: 2,
    weightLbs: 5.5,
    density: 'medium',
    servings: 20,
    temperature: '165°F',
    donor: 'LinkedIn',
    date: '2024-01-15T10:00:00Z',
    dateKey: '2024-01-15',
    createdAt: '2024-01-15T10:00:00Z',
    donatedAt: '2024-01-15T10:00:00Z',
    ...overrides
});

describe('groupDonationsByItem', () => {
    it('groups records by type and item name (case-insensitive)', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ type: 'Protein', itemName: 'Chicken', weightLbs: 5, trays: 2, servings: 20 }),
            createDonationRecord({ type: 'Protein', itemName: 'chicken', weightLbs: 3, trays: 1, servings: 10 }),
            createDonationRecord({ type: 'Protein', itemName: 'CHICKEN', weightLbs: 4, trays: 2, servings: 15 }),
            createDonationRecord({ type: 'Carbs', itemName: 'Rice', weightLbs: 10, trays: 3, servings: 30 })
        ];

        const grouped = groupDonationsByItem(records);

        expect(grouped).toHaveLength(2);
        
        const chickenGroup = grouped.find(g => g.itemName.toLowerCase() === 'chicken');
        expect(chickenGroup).toBeDefined();
        expect(chickenGroup!.entries).toHaveLength(3);
        expect(chickenGroup!.totalWeight).toBe(12);
        expect(chickenGroup!.totalTrays).toBe(5);
        expect(chickenGroup!.totalServings).toBe(45);

        const riceGroup = grouped.find(g => g.itemName.toLowerCase() === 'rice');
        expect(riceGroup).toBeDefined();
        expect(riceGroup!.entries).toHaveLength(1);
    });

    it('keeps different types separate even with same item name', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ type: 'Protein', itemName: 'Beans', weightLbs: 5 }),
            createDonationRecord({ type: 'Veggie Protein', itemName: 'Beans', weightLbs: 3 })
        ];

        const grouped = groupDonationsByItem(records);

        expect(grouped).toHaveLength(2);
        expect(grouped.find(g => g.type === 'Protein')).toBeDefined();
        expect(grouped.find(g => g.type === 'Veggie Protein')).toBeDefined();
    });

    it('sorts groups by type then item name', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ type: 'Carbs', itemName: 'Bread' }),
            createDonationRecord({ type: 'Protein', itemName: 'Chicken' }),
            createDonationRecord({ type: 'Carbs', itemName: 'Rice' }),
            createDonationRecord({ type: 'Protein', itemName: 'Beef' })
        ];

        const grouped = groupDonationsByItem(records);

        expect(grouped[0].type).toBe('Carbs');
        expect(grouped[0].itemName.toLowerCase()).toBe('bread');
        expect(grouped[1].type).toBe('Carbs');
        expect(grouped[1].itemName.toLowerCase()).toBe('rice');
        expect(grouped[2].type).toBe('Protein');
        expect(grouped[2].itemName.toLowerCase()).toBe('beef');
        expect(grouped[3].type).toBe('Protein');
        expect(grouped[3].itemName.toLowerCase()).toBe('chicken');
    });

    it('returns empty array for empty input', () => {
        const grouped = groupDonationsByItem([]);
        expect(grouped).toHaveLength(0);
    });

    it('handles records with missing or empty item names', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ type: 'Protein', itemName: '' }),
            createDonationRecord({ type: 'Protein', itemName: '  ' }),
            createDonationRecord({ type: 'Protein', itemName: 'Chicken' })
        ];

        const grouped = groupDonationsByItem(records);

        expect(grouped.length).toBeGreaterThanOrEqual(1);
        const chickenGroup = grouped.find(g => g.itemName === 'Chicken');
        expect(chickenGroup).toBeDefined();
    });

    it('calculates cumulative totals correctly with decimal weights', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ type: 'Protein', itemName: 'Fish', weightLbs: 2.5, trays: 1, servings: 10 }),
            createDonationRecord({ type: 'Protein', itemName: 'Fish', weightLbs: 3.7, trays: 2, servings: 15 }),
            createDonationRecord({ type: 'Protein', itemName: 'Fish', weightLbs: 1.8, trays: 1, servings: 8 })
        ];

        const grouped = groupDonationsByItem(records);
        const fishGroup = grouped.find(g => g.itemName === 'Fish')!;

        expect(fishGroup.totalWeight).toBeCloseTo(8.0, 1);
        expect(fishGroup.totalTrays).toBe(4);
        expect(fishGroup.totalServings).toBe(33);
    });
});

describe('groupDonationsByDonor', () => {
    it('groups records by donor name', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'LinkedIn', itemName: 'Chicken', weightLbs: 5 }),
            createDonationRecord({ donor: 'LinkedIn', itemName: 'Rice', weightLbs: 3 }),
            createDonationRecord({ donor: 'Waymo', itemName: 'Pasta', weightLbs: 4 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups).toHaveLength(2);
        const linkedin = groups.find(g => g.donor === 'LinkedIn')!;
        const waymo = groups.find(g => g.donor === 'Waymo')!;

        expect(linkedin.entries).toHaveLength(2);
        expect(linkedin.totalWeight).toBe(8);
        expect(linkedin.itemGroups).toHaveLength(2); // Chicken + Rice

        expect(waymo.entries).toHaveLength(1);
        expect(waymo.totalWeight).toBe(4);
    });

    it('groups donors case-insensitively', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'LinkedIn', weightLbs: 5 }),
            createDonationRecord({ donor: 'linkedin', weightLbs: 3 }),
            createDonationRecord({ donor: 'LINKEDIN', weightLbs: 2 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups).toHaveLength(1);
        expect(groups[0].entries).toHaveLength(3);
        expect(groups[0].totalWeight).toBe(10);
    });

    it('puts records with no donor in a separate group', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'LinkedIn', weightLbs: 5 }),
            createDonationRecord({ donor: '', weightLbs: 3 }),
            createDonationRecord({ donor: '  ', weightLbs: 2 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups).toHaveLength(2);
        // Named donors sort before unknown
        expect(groups[0].donor).toBe('LinkedIn');
        expect(groups[1].donor).toBe('');
    });

    it('sorts named donors alphabetically, unknown last', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'Waymo', weightLbs: 5 }),
            createDonationRecord({ donor: '', weightLbs: 3 }),
            createDonationRecord({ donor: 'Anonymous', weightLbs: 2 }),
            createDonationRecord({ donor: 'LinkedIn', weightLbs: 4 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups.map(g => g.donor)).toEqual(['Anonymous', 'LinkedIn', 'Waymo', '']);
    });

    it('computes item subgroups within each donor', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'LinkedIn', type: 'Protein', itemName: 'Chicken', weightLbs: 5 }),
            createDonationRecord({ donor: 'LinkedIn', type: 'Protein', itemName: 'Chicken', weightLbs: 3 }),
            createDonationRecord({ donor: 'LinkedIn', type: 'Carbs', itemName: 'Rice', weightLbs: 4 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups).toHaveLength(1);
        expect(groups[0].itemGroups).toHaveLength(2);

        const chickenGroup = groups[0].itemGroups.find(g => g.itemName.toLowerCase() === 'chicken');
        expect(chickenGroup!.entries).toHaveLength(2);
        expect(chickenGroup!.totalWeight).toBe(8);
    });

    it('returns empty array for empty input', () => {
        expect(groupDonationsByDonor([])).toHaveLength(0);
    });

    it('calculates cumulative totals including trays and servings', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ donor: 'Waymo', weightLbs: 5.5, trays: 2, servings: 20 }),
            createDonationRecord({ donor: 'Waymo', weightLbs: 3.5, trays: 1, servings: 15 }),
        ];

        const groups = groupDonationsByDonor(records);

        expect(groups[0].totalWeight).toBeCloseTo(9.0, 1);
        expect(groups[0].totalTrays).toBe(3);
        expect(groups[0].totalServings).toBe(35);
    });
});

describe('getRecentItemNames', () => {
    it('returns unique item names sorted by most recent first', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Oldest Item', donatedAt: '2024-01-10T10:00:00Z', donor: 'Donor A' }),
            createDonationRecord({ itemName: 'Middle Item', donatedAt: '2024-01-12T10:00:00Z', donor: 'Donor B' }),
            createDonationRecord({ itemName: 'Newest Item', donatedAt: '2024-01-15T10:00:00Z', donor: 'Donor C' })
        ];

        const recent = getRecentItemNames(records, 5);

        expect(recent[0].itemName).toBe('Newest Item');
        expect(recent[0].donor).toBe('Donor C');
        expect(recent[1].itemName).toBe('Middle Item');
        expect(recent[2].itemName).toBe('Oldest Item');
    });

    it('returns only unique item names (case-insensitive)', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Chicken', donatedAt: '2024-01-15T12:00:00Z', donor: 'LinkedIn' }),
            createDonationRecord({ itemName: 'CHICKEN', donatedAt: '2024-01-15T11:00:00Z', donor: 'Waymo' }),
            createDonationRecord({ itemName: 'chicken', donatedAt: '2024-01-15T10:00:00Z', donor: '' }),
            createDonationRecord({ itemName: 'Beef', donatedAt: '2024-01-14T10:00:00Z', donor: 'Anonymous' })
        ];

        const recent = getRecentItemNames(records, 5);

        expect(recent).toHaveLength(2);
        expect(recent[0].itemName).toBe('Chicken');
        expect(recent[0].donor).toBe('LinkedIn');
        expect(recent[1].itemName).toBe('Beef');
        expect(recent[1].donor).toBe('Anonymous');
    });

    it('respects the limit parameter', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Item 1', donatedAt: '2024-01-15T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item 2', donatedAt: '2024-01-14T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item 3', donatedAt: '2024-01-13T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item 4', donatedAt: '2024-01-12T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item 5', donatedAt: '2024-01-11T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item 6', donatedAt: '2024-01-10T10:00:00Z' })
        ];

        const recent = getRecentItemNames(records, 3);

        expect(recent).toHaveLength(3);
        expect(recent.map(r => r.itemName)).toEqual(['Item 1', 'Item 2', 'Item 3']);
    });

    it('skips empty item names', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: '', donatedAt: '2024-01-15T12:00:00Z' }),
            createDonationRecord({ itemName: '   ', donatedAt: '2024-01-15T11:00:00Z' }),
            createDonationRecord({ itemName: 'Valid Item', donatedAt: '2024-01-15T10:00:00Z' })
        ];

        const recent = getRecentItemNames(records, 5);

        expect(recent).toHaveLength(1);
        expect(recent[0].itemName).toBe('Valid Item');
    });

    it('returns empty array for empty input', () => {
        const recent = getRecentItemNames([], 5);
        expect(recent).toHaveLength(0);
    });

    it('uses createdAt as fallback when donatedAt is missing', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Item A', donatedAt: undefined, createdAt: '2024-01-15T10:00:00Z' }),
            createDonationRecord({ itemName: 'Item B', donatedAt: undefined, createdAt: '2024-01-14T10:00:00Z' })
        ];

        const recent = getRecentItemNames(records, 5);

        expect(recent[0].itemName).toBe('Item A');
        expect(recent[1].itemName).toBe('Item B');
    });

    it('includes donor info from the most recent record for each item', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Chicken', donatedAt: '2024-01-15T12:00:00Z', donor: 'Latest Donor' }),
            createDonationRecord({ itemName: 'Chicken', donatedAt: '2024-01-14T10:00:00Z', donor: 'Old Donor' }),
            createDonationRecord({ itemName: 'Rice', donatedAt: '2024-01-13T10:00:00Z', donor: '' })
        ];

        const recent = getRecentItemNames(records, 5);

        expect(recent[0].donor).toBe('Latest Donor');
        expect(recent[1].donor).toBe('');
    });

    it('returns the full last template for quick re-entry', () => {
        const records: DonationRecord[] = [
            createDonationRecord({ itemName: 'Beans', type: 'Carbs', density: 'high', temperature: 'Hot', trays: 3, weightLbs: 7.5, donatedAt: '2024-01-15T12:00:00Z' }),
        ];
        const recent = getRecentItemNames(records, 5);
        expect(recent).toHaveLength(1);
        expect(recent[0]).toMatchObject({ itemName: 'Beans', type: 'Carbs', density: 'high', temperature: 'Hot', trays: 3, weightLbs: 7.5 });
    });
});

describe('DonationsSection Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDonationsStore.donationRecords = [];
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    describe('Rendering', () => {
        it('renders the header', () => {
            render(<DonationsSection />);

            expect(screen.getByText('Donations')).toBeInTheDocument();
        });

        it('displays empty state when no records exist', () => {
            render(<DonationsSection />);

            expect(screen.getByText('No records for this date')).toBeInTheDocument();
            expect(screen.getByText('Add donations using the form on the left')).toBeInTheDocument();
        });

        it('renders form with all fields', () => {
            render(<DonationsSection />);

            // Use getByText for labels instead of getByLabelText since there's no 'for' attribute
            expect(screen.getByText('Type')).toBeInTheDocument();
            expect(screen.getByText('Item Name')).toBeInTheDocument();
            expect(screen.getByText('Trays')).toBeInTheDocument();
            expect(screen.getByText(/Weight/)).toBeInTheDocument();
            expect(screen.getByText('Density')).toBeInTheDocument();
            expect(screen.getByText(/Donor/)).toBeInTheDocument();
        });
    });

    describe('Grouped Display', () => {
        it('renders grouped donation cards when records exist', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ type: 'Protein', itemName: 'Chicken', weightLbs: 5 }),
                createDonationRecord({ type: 'Protein', itemName: 'Chicken', weightLbs: 3 }),
                createDonationRecord({ type: 'Carbs', itemName: 'Rice', weightLbs: 10 })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            // Use getAllBy since items appear both as quick select button and card header
            const chickenElements = screen.getAllByText('Chicken');
            expect(chickenElements.length).toBeGreaterThanOrEqual(1);
            
            const riceElements = screen.getAllByText('Rice');
            expect(riceElements.length).toBeGreaterThanOrEqual(1);
            
            expect(screen.getByText('2 entries')).toBeInTheDocument();
            expect(screen.getByText('8.0 lbs total')).toBeInTheDocument();
        });

        it('shows daily summary totals when records exist', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ weightLbs: 5, trays: 2, servings: 20 }),
                createDonationRecord({ weightLbs: 3, trays: 1, servings: 10 })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.getByText('8.0')).toBeInTheDocument();
            expect(screen.getByText('lbs total')).toBeInTheDocument();
            expect(screen.getByText('3')).toBeInTheDocument();
            expect(screen.getByText('trays')).toBeInTheDocument();
        });
    });

    describe('Quick Select Feature', () => {
        it('displays quick select buttons for recent items', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken', donatedAt: '2024-01-15T12:00:00Z' }),
                createDonationRecord({ itemName: 'Beef', donatedAt: '2024-01-14T10:00:00Z' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.getByText('Quick Select')).toBeInTheDocument();
            const quickSelectChicken = screen.getByRole('button', { name: 'Chicken' });
            const quickSelectBeef = screen.getByRole('button', { name: 'Beef' });

            expect(quickSelectChicken).toBeInTheDocument();
            expect(quickSelectBeef).toBeInTheDocument();
        });

        it('fills item name input when quick select button is clicked', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken', donatedAt: '2024-01-15T12:00:00Z' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const quickSelectButton = screen.getByRole('button', { name: 'Chicken' });
            const itemNameInput = screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement;

            expect(itemNameInput.value).toBe('');

            await act(async () => {
                fireEvent.click(quickSelectButton);
            });

            expect(itemNameInput.value).toBe('Chicken');
        });

        it('auto-populates donor name when quick select button is clicked', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken', donor: 'LinkedIn', donatedAt: '2024-01-15T12:00:00Z' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const quickSelectButton = screen.getByRole('button', { name: 'Chicken' });
            const donorInput = screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement;

            expect(donorInput.value).toBe('');

            await act(async () => {
                fireEvent.click(quickSelectButton);
            });

            expect(donorInput.value).toBe('LinkedIn');
        });

        it('does not show quick select when no recent items exist', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.queryByText('Quick Select')).not.toBeInTheDocument();
        });

        it('highlights currently selected quick select button', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Item A' }),
                createDonationRecord({ itemName: 'Item B' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const itemAButton = screen.getByRole('button', { name: 'Item A' });
            await act(async () => {
                fireEvent.click(itemAButton);
            });

            expect(itemAButton).toHaveClass('bg-emerald-100');
        });

        it('limits quick select to 6 recent items', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Item 1', donatedAt: '2024-01-15T10:00:00Z' }),
                createDonationRecord({ itemName: 'Item 2', donatedAt: '2024-01-15T09:00:00Z' }),
                createDonationRecord({ itemName: 'Item 3', donatedAt: '2024-01-15T08:00:00Z' }),
                createDonationRecord({ itemName: 'Item 4', donatedAt: '2024-01-15T07:00:00Z' }),
                createDonationRecord({ itemName: 'Item 5', donatedAt: '2024-01-15T06:00:00Z' }),
                createDonationRecord({ itemName: 'Item 6', donatedAt: '2024-01-15T05:00:00Z' }),
                createDonationRecord({ itemName: 'Item 7', donatedAt: '2024-01-15T04:00:00Z' }),
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const quickSelectButtons = screen.getAllByRole('button').filter(btn =>
                btn.textContent?.startsWith('Item ')
            );
            expect(quickSelectButtons).toHaveLength(6);
            expect(screen.queryByRole('button', { name: 'Item 7' })).not.toBeInTheDocument();
        });
    });

    describe('LASD quick add', () => {
        it('renders a tile for each LASD item', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            const expectedImages: Record<string, string> = {
                Apples: '/images/donations/apples.webp',
                Bananas: '/images/donations/bananas.webp',
                Peaches: '/images/donations/peaches.webp',
                Pears: '/images/donations/pears.webp',
                Oranges: '/images/donations/oranges.webp',
                Carrots: '/images/donations/carrots.webp',
                'Mixed Veggies': '/images/donations/mixed-veggies.webp',
                Milk: '/images/donations/milk.webp',
                'School Lunches': '/images/donations/school-lunches.webp',
            };
            for (const [name, src] of Object.entries(expectedImages)) {
                const button = screen.getByRole('button', { name: `Quick add ${name} from LASD` });
                expect(button).toBeInTheDocument();
                expect(button.querySelector('img')).toHaveAttribute('src', src);
            }
            expect(screen.getByText('LASD Quick Add')).toBeInTheDocument();
        });

        it('prefills the item, donor, and Fruit type in one tap', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Quick add Apples from LASD' }));
            });

            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('Apples');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('LASD');
            expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('Fruit');
        });

        it('prefills carrots under Fruit and Mixed Veggies under Vegetables', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Quick add Carrots from LASD' }));
            });
            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('Carrots');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('LASD');
            expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('Fruit');

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Quick add Mixed Veggies from LASD' }));
            });
            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('Mixed Veggies');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('LASD');
            expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('Vegetables');
        });

        it('prefills milk under Protein with its custom carton image', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            const milkButton = screen.getByRole('button', { name: 'Quick add Milk from LASD' });
            expect(milkButton.querySelector('img')).toHaveAttribute('src', '/images/donations/milk.webp');

            await act(async () => {
                fireEvent.click(milkButton);
            });

            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('Milk');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('LASD');
            expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('Protein');
        });

        it('prefills school lunches under the School Lunch type', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Quick add School Lunches from LASD' }));
            });

            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('School Lunches');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('LASD');
            expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('School Lunch');
        });

        it('saves the prefilled values as a LASD donation', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Quick add Oranges from LASD' }));
            });

            await act(async () => {
                fireEvent.change(screen.getByPlaceholderText('0.0'), { target: { value: '12' } });
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Save Record/ }));
            });

            expect(mockDonationsStore.addDonation).toHaveBeenCalledWith(expect.objectContaining({
                item_name: 'Oranges',
                donor: 'LASD',
                donation_type: 'Fruit',
                weight_lbs: 12,
            }));
        });

        it('hides the quick-add tiles while editing an existing record', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'edit-1', itemName: 'Chicken', donor: 'Waymo' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByLabelText('Edit entry'));
            });

            expect(screen.queryByText('LASD Quick Add')).not.toBeInTheDocument();
        });
    });

    describe('Card Expansion', () => {
        it('expands grouped card to show individual entries', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Chicken', weightLbs: 5, donor: 'LinkedIn' }),
                createDonationRecord({ id: '2', itemName: 'Chicken', weightLbs: 3, donor: 'LinkedIn' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const expandButton = screen.getByLabelText('Expand entries');
            expect(expandButton).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(expandButton);
            });

            // Expanded entries show individual weights
            expect(screen.getByText('5.0 lbs')).toBeInTheDocument();
            expect(screen.getByText('3.0 lbs')).toBeInTheDocument();
        });

        it('shows edit/delete buttons for single entry groups', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Unique Item' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const editButtons = screen.getAllByLabelText('Edit entry');
            const deleteButtons = screen.getAllByLabelText('Delete entry');

            expect(editButtons.length).toBeGreaterThan(0);
            expect(deleteButtons.length).toBeGreaterThan(0);
        });

        it('auto-expands single entry groups', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Solo Item', donor: 'Donor1' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.queryByLabelText('Expand entries')).not.toBeInTheDocument();
            expect(screen.queryByLabelText('Collapse entries')).not.toBeInTheDocument();
        });

        it('toggles expansion on header click for multi-entry groups', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Grouped', weightLbs: 7, donor: 'SameDonor' }),
                createDonationRecord({ id: '2', itemName: 'Grouped', weightLbs: 4, donor: 'SameDonor' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            // Initially collapsed (multi-entry item group starts collapsed)
            expect(screen.queryByText('7.0 lbs')).not.toBeInTheDocument();

            // Click to expand
            const expandButton = screen.getByLabelText('Expand entries');
            await act(async () => {
                fireEvent.click(expandButton);
            });

            // Now expanded — individual entry weights visible
            expect(screen.getByText('7.0 lbs')).toBeInTheDocument();
            expect(screen.getByText('4.0 lbs')).toBeInTheDocument();

            // Click to collapse
            const collapseButton = screen.getByLabelText('Collapse entries');
            await act(async () => {
                fireEvent.click(collapseButton);
            });

            // Collapsed again
            expect(screen.queryByText('7.0 lbs')).not.toBeInTheDocument();
        });
    });

    describe('Edit/Delete Operations', () => {
        it('opens a dialog and calls deleteDonation on confirm', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'test-id-1', itemName: 'Test Item' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const deleteButton = screen.getByLabelText('Delete entry');

            await act(async () => {
                fireEvent.click(deleteButton);
            });

            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText('Delete donation?')).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
            });

            expect(mockDonationsStore.deleteDonation).toHaveBeenCalledWith('test-id-1');
        });

        it('does not delete when the dialog is cancelled', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'test-id-1', itemName: 'Test Item' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const deleteButton = screen.getByLabelText('Delete entry');

            await act(async () => {
                fireEvent.click(deleteButton);
            });

            expect(screen.getByRole('dialog')).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            });

            expect(mockDonationsStore.deleteDonation).not.toHaveBeenCalled();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('closes the delete dialog with the Escape key', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'test-id-1', itemName: 'Test Item' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByLabelText('Delete entry'));
            });

            expect(screen.getByRole('dialog')).toBeInTheDocument();

            await act(async () => {
                fireEvent.keyDown(window, { key: 'Escape' });
            });

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(mockDonationsStore.deleteDonation).not.toHaveBeenCalled();
        });

        it('populates form when edit button is clicked', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({
                    id: 'test-id-1',
                    itemName: 'Chicken',
                    type: 'Protein',
                    trays: 3,
                    weightLbs: 7.5,
                    donor: 'Test Donor'
                })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const editButton = screen.getByLabelText('Edit entry');

            await act(async () => {
                fireEvent.click(editButton);
            });

            expect(screen.getByText('Edit Record')).toBeInTheDocument();
            expect(screen.getByDisplayValue('Chicken')).toBeInTheDocument();
            expect(screen.getByDisplayValue('3')).toBeInTheDocument();
            expect(screen.getByDisplayValue('7.5')).toBeInTheDocument();
            expect(screen.getByDisplayValue('Test Donor')).toBeInTheDocument();
        });

        it('shows cancel button and resets form when editing', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'test-id-1', itemName: 'Chicken' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByLabelText('Edit entry'));
            });

            expect(screen.getByText('Cancel')).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByText('Cancel'));
            });

            expect(screen.queryByText('Edit Record')).not.toBeInTheDocument();
            expect(screen.getByText('Log New Item')).toBeInTheDocument();
        });

        it('calls updateDonation when editing existing record', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'edit-id', itemName: 'Original' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByLabelText('Edit entry'));
            });

            const itemNameInput = screen.getByDisplayValue('Original');
            await act(async () => {
                fireEvent.change(itemNameInput, { target: { value: 'Updated' } });
            });

            const updateButton = screen.getByRole('button', { name: /Update Record/ });
            await act(async () => {
                fireEvent.click(updateButton);
            });

            expect(mockDonationsStore.updateDonation).toHaveBeenCalledWith(
                'edit-id',
                expect.objectContaining({
                    item_name: 'Updated'
                })
            );
        });
    });

    describe('Date Navigation', () => {
        it('navigates dates with prev/next buttons', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.getByText(/January 15, 2024/)).toBeInTheDocument();

            const prevButton = screen.getByTitle('Previous day');
            await act(async () => {
                fireEvent.click(prevButton);
            });

            expect(screen.getByText(/January 14, 2024/)).toBeInTheDocument();

            const nextButton = screen.getByTitle('Next day');
            await act(async () => {
                fireEvent.click(nextButton);
            });

            expect(screen.getByText(/January 15, 2024/)).toBeInTheDocument();
        });

        it('shows Today button when not on current date', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByTitle('Previous day'));
            });

            expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Today' }));
            });

            expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
        });
    });

    describe('Form Submission', () => {
        it('submits new donation and calls addDonation', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            const itemNameInput = screen.getByPlaceholderText('e.g. Chicken breast');
            const traysInput = screen.getByPlaceholderText('0');
            const weightInput = screen.getByPlaceholderText('0.0');

            await act(async () => {
                fireEvent.change(itemNameInput, { target: { value: 'Test Food' } });
                fireEvent.change(traysInput, { target: { value: '2' } });
                fireEvent.change(weightInput, { target: { value: '5' } });
            });

            const submitButton = screen.getByRole('button', { name: /Save Record/ });

            await act(async () => {
                fireEvent.click(submitButton);
            });

            expect(mockDonationsStore.addDonation).toHaveBeenCalledWith(
                expect.objectContaining({
                    item_name: 'Test Food',
                    trays: 2,
                    weight_lbs: 5,
                    donation_type: 'Protein'
                })
            );
        });
    });

    describe('Daily Totals Calculation', () => {
        it('calculates correct totals for multiple records', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ weightLbs: 10.5, trays: 3, servings: 50 }),
                createDonationRecord({ weightLbs: 5.5, trays: 2, servings: 25 }),
                createDonationRecord({ weightLbs: 4.0, trays: 1, servings: 15 })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.getByText('20.0')).toBeInTheDocument();
            expect(screen.getByText('$39.40')).toBeInTheDocument();
            expect(screen.getByText('donation value')).toBeInTheDocument();
            expect(screen.getByText('6')).toBeInTheDocument();
            expect(screen.getByText('~90')).toBeInTheDocument();
        });

        it('shows unique items count in daily totals', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken', type: 'Protein' }),
                createDonationRecord({ itemName: 'Chicken', type: 'Protein' }),
                createDonationRecord({ itemName: 'Rice', type: 'Carbs' }),
                createDonationRecord({ itemName: 'Bread', type: 'Carbs' })
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            expect(screen.getByText('3')).toBeInTheDocument();
            expect(screen.getByText('unique items')).toBeInTheDocument();
        });
    });

    describe('Search and Type Filters', () => {
        it('filters the list by donor search and shows a match count', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Chicken', donor: 'Waymo' }),
                createDonationRecord({ id: '2', itemName: 'Rice', donor: 'LinkedIn' }),
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const search = screen.getByLabelText('Search donations');
            await act(async () => {
                fireEvent.change(search, { target: { value: 'waymo' } });
            });

            expect(screen.getByText('Showing 1 of 2 records')).toBeInTheDocument();
            expect(screen.getAllByText('Chicken').length).toBeGreaterThanOrEqual(1);
            expect(screen.queryByRole('heading', { name: 'Rice' })).not.toBeInTheDocument();
        });

        it('shows an empty-filter state with a clear action', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Chicken', donor: 'Waymo' }),
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.change(screen.getByLabelText('Search donations'), { target: { value: 'no-such-donor' } });
            });

            expect(screen.getByText('No donations match these filters')).toBeInTheDocument();

            const clearButtons = screen.getAllByRole('button', { name: 'Clear filters' });
            await act(async () => {
                fireEvent.click(clearButtons[clearButtons.length - 1]);
            });

            expect(screen.getAllByText('Chicken').length).toBeGreaterThanOrEqual(1);
        });

        it('filters the list by donation type', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Chicken', type: 'Protein' }),
                createDonationRecord({ id: '2', itemName: 'Rice', type: 'Carbs' }),
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Carbs' }));
            });

            expect(screen.queryByRole('heading', { name: 'Chicken' })).not.toBeInTheDocument();
            expect(screen.getAllByText('Rice').length).toBeGreaterThanOrEqual(1);
        });

        it('donor group headers expose aria-expanded for keyboard users', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: '1', itemName: 'Chicken', donor: 'Waymo' }),
            ];

            await act(async () => {
                render(<DonationsSection />);
            });

            const toggle = screen.getByLabelText('Collapse donor group');
            expect(toggle).toHaveAttribute('aria-expanded', 'true');

            await act(async () => {
                fireEvent.click(toggle);
            });

            expect(screen.getByLabelText('Expand donor group')).toHaveAttribute('aria-expanded', 'false');
        });
    });

    describe('Form Validation', () => {
        it('blocks submit when both trays and weight are empty', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.change(screen.getByPlaceholderText('e.g. Chicken breast'), { target: { value: 'Test Food' } });
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Save Record/ }));
            });

            expect(screen.getByRole('alert')).toBeInTheDocument();
            expect(mockDonationsStore.addDonation).not.toHaveBeenCalled();
        });

        it('blocks submit when trays are negative', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });

            await act(async () => {
                fireEvent.change(screen.getByPlaceholderText('e.g. Chicken breast'), { target: { value: 'Test Food' } });
                fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '-2' } });
                fireEvent.change(screen.getByPlaceholderText('0.0'), { target: { value: '5' } });
            });

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Save Record/ }));
            });

            expect(screen.getByRole('alert')).toBeInTheDocument();
            expect(mockDonationsStore.addDonation).not.toHaveBeenCalled();
        });
    });

    describe('appendFahrenheit', () => {
        it('appends the symbol once and never duplicates it', async () => {
            const { appendFahrenheit } = await import('../DonationsSection');
            expect(appendFahrenheit('165')).toBe('165°F');
            expect(appendFahrenheit('165°F')).toBe('165°F');
            expect(appendFahrenheit('')).toBe('');
        });
    });

    describe('Normalized keys', () => {
        it('groups whitespace/case variants of the same item together', () => {
            const records: DonationRecord[] = [
                createDonationRecord({ type: 'Protein', itemName: 'Chicken Breast', weightLbs: 5 }),
                createDonationRecord({ type: 'Protein', itemName: 'chicken   breast ', weightLbs: 3 }),
                createDonationRecord({ type: 'Protein', itemName: '  CHICKEN BREAST', weightLbs: 4 }),
            ];
            const grouped = groupDonationsByItem(records);
            expect(grouped).toHaveLength(1);
            expect(grouped[0].entries).toHaveLength(3);
            expect(grouped[0].totalWeight).toBe(12);
        });

        it('groups donors with extra whitespace together', () => {
            const records: DonationRecord[] = [
                createDonationRecord({ donor: 'Waymo', weightLbs: 5 }),
                createDonationRecord({ donor: '  waymo   ', weightLbs: 3 }),
            ];
            const groups = groupDonationsByDonor(records);
            expect(groups).toHaveLength(1);
            expect(groups[0].entries).toHaveLength(2);
        });

        it('getRecentItemNames dedupes whitespace variants', () => {
            const records: DonationRecord[] = [
                createDonationRecord({ itemName: 'Chicken Breast', donatedAt: '2024-01-15T12:00:00Z' }),
                createDonationRecord({ itemName: 'chicken   breast ', donatedAt: '2024-01-15T11:00:00Z' }),
            ];
            expect(getRecentItemNames(records, 5)).toHaveLength(1);
        });
    });

    describe('Item autocomplete', () => {
        it('offers canonical item names in a datalist, deduped by normalized key', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken Breast', donor: 'Waymo', donatedAt: '2024-01-15T12:00:00Z' }),
                createDonationRecord({ itemName: 'chicken   breast ', donor: 'waymo', donatedAt: '2024-01-14T10:00:00Z' }),
                createDonationRecord({ itemName: 'Rice', donor: 'LinkedIn', donatedAt: '2024-01-13T10:00:00Z' }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            const itemInput = screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement;
            expect(itemInput.getAttribute('list')).toBe('donation-item-list');
            const options = Array.from(document.querySelectorAll('#donation-item-list option')).map((o) => o.getAttribute('value'));
            expect(options).toContain('Chicken Breast');
            expect(options).toContain('Rice');
            expect(options.filter((v) => (v || '').toLowerCase() === 'chicken breast')).toHaveLength(1);
            // Typing a fragment keeps the typed value; the datalist still holds canonical names
            await act(async () => {
                fireEvent.change(itemInput, { target: { value: 'chick' } });
            });
            expect(itemInput.value).toBe('chick');
            expect(Array.from(document.querySelectorAll('#donation-item-list option')).map((o) => o.getAttribute('value'))).toContain('Chicken Breast');
        });
    });

    describe('Add-another (keep last entry)', () => {
        it('keeps item and donor loaded after saving so staff can add another batch', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });
            const itemNameInput = screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement;
            const traysInput = screen.getByPlaceholderText('0') as HTMLInputElement;
            const weightInput = screen.getByPlaceholderText('0.0') as HTMLInputElement;
            const donorInput = screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement;
            await act(async () => {
                fireEvent.change(itemNameInput, { target: { value: 'Chicken Breast' } });
                fireEvent.change(traysInput, { target: { value: '3' } });
                fireEvent.change(weightInput, { target: { value: '7.5' } });
                fireEvent.change(donorInput, { target: { value: 'Waymo' } });
            });
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Save Record/ }));
            });
            expect(mockDonationsStore.addDonation).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Chicken Breast' }));
            expect(itemNameInput.value).toBe('Chicken Breast');
            expect(donorInput.value).toBe('Waymo');
            expect(traysInput.value).toBe('3');
            expect(weightInput.value).toBe('7.5');
        });
    });

    describe('Trays and weight steppers', () => {
        it('increments and decrements trays and weight without typing', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });
            const traysInput = screen.getByPlaceholderText('0') as HTMLInputElement;
            const weightInput = screen.getByPlaceholderText('0.0') as HTMLInputElement;
            expect(traysInput.value).toBe('');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Increase trays'));
            });
            expect(traysInput.value).toBe('1');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Increase trays'));
            });
            expect(traysInput.value).toBe('2');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Decrease trays'));
            });
            expect(traysInput.value).toBe('1');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Decrease trays'));
                fireEvent.click(screen.getByLabelText('Decrease trays'));
            });
            expect(traysInput.value).toBe('0');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Increase weight'));
            });
            expect(weightInput.value).toBe('0.5');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Increase weight'));
            });
            expect(weightInput.value).toBe('1');
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Decrease weight'));
            });
            expect(weightInput.value).toBe('0.5');
        });
    });

    describe('Duplicate entry', () => {
        it('re-logs the same entry to the selected date', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'dup-1', itemName: 'Chicken Breast', type: 'Protein', trays: 4, weightLbs: 9.5, donor: 'Waymo' }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            const duplicateButtons = screen.getAllByLabelText('Duplicate entry');
            expect(duplicateButtons.length).toBeGreaterThan(0);
            await act(async () => {
                fireEvent.click(duplicateButtons[0]);
            });
            expect(mockDonationsStore.addDonation).toHaveBeenCalledWith(expect.objectContaining({
                item_name: 'Chicken Breast',
                trays: 4,
                weight_lbs: 9.5,
                donation_type: 'Protein',
                donor: 'Waymo',
                date_key: '2024-01-15',
            }));
        });

        it('shows a duplicate button on each expanded row of a grouped card', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'e1', itemName: 'Chicken', donor: 'Waymo', weightLbs: 5 }),
                createDonationRecord({ id: 'e2', itemName: 'Chicken', donor: 'Waymo', weightLbs: 3 }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            await act(async () => {
                fireEvent.click(screen.getByLabelText('Expand entries'));
            });
            const duplicateButtons = screen.getAllByLabelText('Duplicate entry');
            // Header duplicate (latest) + one per expanded row
            expect(duplicateButtons.length).toBe(3);
            await act(async () => {
                fireEvent.click(duplicateButtons[1]);
            });
            expect(mockDonationsStore.addDonation).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Chicken' }));
        });

        it('shows an Undo action in the success toast after duplicating', async () => {
            const toastModule = await import('react-hot-toast');
            mockDonationsStore.addDonation.mockResolvedValue({ id: 'dup-new-id' });
            mockDonationsStore.donationRecords = [
                createDonationRecord({ id: 'dup-2', itemName: 'Rice', type: 'Carbs', trays: 1, weightLbs: 2 }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            await act(async () => {
                fireEvent.click(screen.getAllByLabelText('Duplicate entry')[0]);
            });
            expect((toastModule.default.custom as any).mock ?? toastModule.default.custom).toBeDefined();
            expect((toastModule.default.custom as any).mock?.calls?.length ?? 0).toBeGreaterThan(0);
        });
    });

    describe('Mobile fast entry', () => {
        it('toggles Details to reveal type/density/temp on small screens', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });
            const toggle = screen.getByRole('button', { name: /Details|Hide details/ });
            expect(toggle).toHaveAttribute('aria-expanded', 'false');
            await act(async () => {
                fireEvent.click(toggle);
            });
            expect(screen.getByRole('button', { name: /Details|Hide details/ })).toHaveAttribute('aria-expanded', 'true');
        });

        it('quick select fills the full last template (type/density/temp/amounts)', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Beans', type: 'Carbs', density: 'high', temperature: 'Hot', trays: 3, weightLbs: 7.5, donor: 'Bakery', donatedAt: '2024-01-15T12:00:00Z' }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Beans' }));
            });
            expect((screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement).value).toBe('Beans');
            expect((screen.getByPlaceholderText('e.g., Waymo, LinkedIn, Anonymous') as HTMLInputElement).value).toBe('Bakery');
            expect((screen.getByPlaceholderText('0') as HTMLInputElement).value).toBe('3');
            expect((screen.getByPlaceholderText('0.0') as HTMLInputElement).value).toBe('7.5');
            // Temperature lives inside Details; still present in the DOM
            expect((screen.getByPlaceholderText(/165/) as HTMLInputElement).value).toBe('Hot');
        });

        it('Enter in Item advances focus to Trays and Trays to Weight', async () => {
            await act(async () => {
                render(<DonationsSection />);
            });
            const itemInput = screen.getByPlaceholderText('e.g. Chicken breast') as HTMLInputElement;
            const traysInput = screen.getByPlaceholderText('0') as HTMLInputElement;
            const weightInput = screen.getByPlaceholderText('0.0') as HTMLInputElement;
            itemInput.focus();
            await act(async () => {
                fireEvent.keyDown(itemInput, { key: 'Enter' });
            });
            expect(document.activeElement).toBe(traysInput);
            await act(async () => {
                fireEvent.keyDown(traysInput, { key: 'Enter' });
            });
            expect(document.activeElement).toBe(weightInput);
        });

        it('shows yesterday total hint in the date bar and swipes to change day', async () => {
            mockDonationsStore.donationRecords = [
                createDonationRecord({ itemName: 'Chicken', weightLbs: 10, dateKey: '2024-01-15' }),
                createDonationRecord({ itemName: 'Rice', weightLbs: 6, dateKey: '2024-01-14' }),
                createDonationRecord({ itemName: 'Bread', weightLbs: 4, dateKey: '2024-01-14' }),
            ];
            await act(async () => {
                render(<DonationsSection />);
            });
            expect(screen.getByText('Yesterday: 10.0 lbs')).toBeInTheDocument();
            // Swipe left (dx < 0) goes to next day
            const dateBar = screen.getByText(/January 15, 2024/).closest('div');
            const swipeTarget = dateBar?.parentElement ?? dateBar!;
            await act(async () => {
                fireEvent.touchStart(swipeTarget, { touches: [{ clientX: 200 }] });
            });
            await act(async () => {
                fireEvent.touchEnd(swipeTarget, { changedTouches: [{ clientX: 0 }] });
            });
            expect(screen.getByText(/January 16, 2024/)).toBeInTheDocument();
        });
    });
});
