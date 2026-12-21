'use client';

import { useState } from 'react';
import {
    Download,
    Database,
    Users,
    Utensils,
    ShowerHead,
    WashingMachine,
    Bike,
    FileText,
    ClipboardList,
    Loader2,
    Package
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import toast from 'react-hot-toast';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { useMealsStore } from '@/stores/useMealsStore';
import { useServicesStore } from '@/stores/useServicesStore';
import { useDonationsStore } from '@/stores/useDonationsStore';
import { todayPacificDateString } from '@/lib/utils/date';
import { createClient } from '@/lib/supabase/client';
import { calculateDonationLineItemValue, deriveDonationDateKey, formatDonationCurrency } from '@/lib/utils/donationUtils';

// Helper to convert data to CSV and trigger download.
// Returns true when a file was generated, false when there was no data.
function exportToCSV(data: Record<string, unknown>[], filename: string): boolean {
    if (!data.length) {
        toast.error('No data to export');
        return false;
    }

    const headers = Object.keys(data[0]);
    const csvContent = [
        headers.join(','),
        ...data.map(row =>
            headers.map(header => {
                const value = row[header];
                // Escape quotes and wrap in quotes if contains comma or newline
                if (value === null || value === undefined) return '';
                const stringValue = String(value);
                if (stringValue.includes(',') || stringValue.includes('\n') || stringValue.includes('"')) {
                    return `"${stringValue.replace(/"/g, '""')}"`;
                }
                return stringValue;
            }).join(',')
        )
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
}

const EXPORT_OPTIONS = [
    { id: 'guests', label: 'Guest Roster', icon: Users, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Complete record of all registered guests including housing status and demographics.' },
    { id: 'services', label: 'Service History', icon: ClipboardList, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'All meals, showers, laundry, bicycles, and haircuts in one CSV.' },
    { id: 'meals', label: 'Meal Logs', icon: Utensils, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Detailed meal distributions including guest meals, extras, RV meals, and family meals.' },
    { id: 'family-meals', label: 'Family Meal Logs', icon: Users, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Household-level family meal program distributions with per-member counts.' },
    { id: 'showers', label: 'Shower History', icon: ShowerHead, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Log of all shower reservations, completions, and waitlist activity.' },
    { id: 'laundry', label: 'Laundry Records', icon: WashingMachine, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Workflow history for all on-site and off-site laundry loads.' },
    { id: 'bicycles', label: 'Bicycle Repairs', icon: Bike, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Historical bicycle repair services and outcomes.' },
    { id: 'donations', label: 'Donations Log', icon: FileText, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'All recorded donations including donor, item, weight, and estimated value.' },
    { id: 'supplies', label: 'Shower Supplies', icon: Package, color: 'text-emerald-700', bg: 'bg-emerald-50', description: 'Items distributed during showers including t-shirts, jackets, sleeping bags, and more.' },
];

export function DataExportSection() {
    const { guests } = useGuestsStore();
    const { mealRecords, familyMealRecords = [] } = useMealsStore();
    const { showerRecords, laundryRecords, bicycleRecords } = useServicesStore();
    const ensureDonationsLoaded = useDonationsStore((state) => state.ensureLoaded);
    const [exporting, setExporting] = useState<string | null>(null);

    const handleExport = async (id: string) => {
        setExporting(id);

        try {
            const today = todayPacificDateString();
            let exportSucceeded = false;

            switch (id) {
                case 'guests':
                    exportSucceeded = exportToCSV(
                        guests.map(g => ({
                            'Guest ID': g.guestId || g.id,
                            'Housing Status': g.housingStatus || '',
                            'Location': g.location || '',
                            'Age': g.age || '',
                            'Gender': g.gender || '',
                            'Registration Date': g.createdAt ? new Date(g.createdAt).toLocaleDateString() : '',
                        })),
                        `hopes-corner-guests-${today}.csv`
                    );
                    break;

                case 'services':
                    const allServices = [
                        ...mealRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            Service: 'Meal',
                            'Guest ID': r.guestId || '-',
                            Quantity: r.count || 1,
                            Type: r.type || 'standard',
                            Details: '-',
                        })),
                        ...familyMealRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            Service: 'Family Meal',
                            'Guest ID': r.primaryGuestId || '-',
                            Quantity: r.count || 0,
                            Type: 'family',
                            Details: `${r.memberCountSnapshot || 0} member${r.memberCountSnapshot === 1 ? '' : 's'} x ${r.mealsPerMember || 0}`,
                        })),
                        ...showerRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            Service: 'Shower',
                            'Guest ID': r.guestId,
                            Quantity: 1,
                            Type: r.status || '-',
                            Details: r.time || '-',
                        })),
                        ...laundryRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            Service: 'Laundry',
                            'Guest ID': r.guestId,
                            Quantity: 1,
                            Type: r.laundryType || '-',
                            Details: r.status || '-',
                        })),
                        ...bicycleRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            Service: 'Bicycle Repair',
                            'Guest ID': r.guestId,
                            Quantity: 1,
                            Type: r.repairType || (r.repairTypes?.join(', ') || '-'),
                            Details: r.status || '-',
                        })),
                    ];
                    exportSucceeded = exportToCSV(allServices, `hopes-corner-services-${today}.csv`);
                    break;

                case 'meals':
                    exportSucceeded = exportToCSV(
                        [
                            ...mealRecords.map(r => ({
                                Date: new Date(r.date).toLocaleDateString(),
                                'Guest ID': r.guestId || '-',
                                'Meal Type': r.type || 'standard',
                                Count: r.count || 1,
                                'Meals Per Member': '',
                                'Member Count Snapshot': '',
                            })),
                            ...familyMealRecords.map(r => ({
                                Date: new Date(r.date).toLocaleDateString(),
                                'Guest ID': r.primaryGuestId || '-',
                                'Meal Type': 'family',
                                Count: r.count || 0,
                                'Meals Per Member': r.mealsPerMember || 0,
                                'Member Count Snapshot': r.memberCountSnapshot || 0,
                            })),
                        ],
                        `hopes-corner-meals-${today}.csv`
                    );
                    break;

                case 'family-meals':
                    exportSucceeded = exportToCSV(
                        familyMealRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            'Primary Guest ID': r.primaryGuestId || '-',
                            'Family ID': r.familyId || '-',
                            'Meals Per Member': r.mealsPerMember || 0,
                            'Member Count Snapshot': r.memberCountSnapshot || 0,
                            'Total Meals': r.count || 0,
                            Notes: r.notes || '',
                        })),
                        `hopes-corner-family-meals-${today}.csv`
                    );
                    break;

                case 'showers':
                    exportSucceeded = exportToCSV(
                        showerRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            'Guest ID': r.guestId,
                            'Time Slot': r.time || '-',
                            Status: r.status || '-',
                        })),
                        `hopes-corner-showers-${today}.csv`
                    );
                    break;

                case 'laundry':
                    exportSucceeded = exportToCSV(
                        laundryRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            'Guest ID': r.guestId,
                            Type: r.laundryType || '-',
                            'Bag Number': r.bagNumber || '-',
                            Status: r.status || '-',
                        })),
                        `hopes-corner-laundry-${today}.csv`
                    );
                    break;

                case 'bicycles':
                    exportSucceeded = exportToCSV(
                        bicycleRecords.map(r => ({
                            Date: new Date(r.date).toLocaleDateString(),
                            'Guest ID': r.guestId,
                            'Repair Types': r.repairTypes?.join(', ') || r.repairType || '-',
                            Status: r.status || '-',
                            Notes: r.notes?.replace(/\n/g, ' ') || '-',
                        })),
                        `hopes-corner-bicycles-${today}.csv`
                    );
                    break;

                case 'donations': {
                    await ensureDonationsLoaded();
                    const donationRecords = useDonationsStore.getState().donationRecords || [];
                    exportSucceeded = exportToCSV(
                        donationRecords.map(r => {
                            const lineItemValue = calculateDonationLineItemValue(r);
                            return {
                                Date: deriveDonationDateKey(r) || '',
                                Type: r.type || '-',
                                Item: r.itemName || '-',
                                Trays: r.trays || '-',
                                'Weight (lbs)': r.weightLbs || '-',
                                'Donation Value': lineItemValue === null ? '' : formatDonationCurrency(lineItemValue),
                                Donor: r.donor || '-',
                            };
                        }),
                        `hopes-corner-donations-${today}.csv`
                    );
                    break;
                }

                case 'supplies': {
                    const supabase = createClient();
                    const { data: supplyData, error: supplyError } = await supabase
                        .from('items_distributed')
                        .select('id, guest_id, item_key, distributed_at, created_at')
                        .order('distributed_at', { ascending: false });

                    if (supplyError) throw supplyError;

                    const ITEM_LABELS: Record<string, string> = {
                        tshirt: 'T-Shirt',
                        jacket: 'Jacket',
                        tent: 'Tent',
                        sleeping_bag: 'Sleeping Bag',
                        backpack: 'Backpack',
                        flipflops: 'Flip Flops',
                        flip_flops: 'Flip Flops',
                        shoes: 'Shoes',
                        blanket: 'Blanket',
                        sweatpants: 'Sweatpants',
                    };

                    exportSucceeded = exportToCSV(
                        (supplyData || []).map((r: { distributed_at: string; guest_id: string; item_key: string }) => ({
                            Date: new Date(r.distributed_at).toLocaleDateString(),
                            'Guest ID': r.guest_id,
                            Item: ITEM_LABELS[r.item_key] || r.item_key.replace(/_/g, ' '),
                            'Item Key': r.item_key,
                        })),
                        `hopes-corner-shower-supplies-${today}.csv`
                    );
                    break;
                }

                default:
                    toast.error('Unknown export type');
            }

            if (exportSucceeded) {
                toast.success(`${id.charAt(0).toUpperCase() + id.slice(1)} export downloaded!`);
            }
        } catch (error) {
            console.error('Export error:', error);
            toast.error('Export failed. Please try again.');
        } finally {
            setExporting(null);
        }
    };

    return (
        <div className="space-y-8">
            {/* Header */}
            <div className="bg-gradient-to-br from-emerald-800 to-emerald-900 rounded-3xl p-8 text-white shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-full h-full opacity-10 pointer-events-none">
                    <Database className="absolute -right-16 -top-16 w-72 h-72" />
                </div>

                <div className="relative z-10">
                    <h2 className="text-2xl font-extrabold tracking-tight mb-2 flex items-center gap-3">
                        <Download /> Data Export Center
                    </h2>
                    <p className="text-emerald-100/80 font-medium max-w-lg">
                        Generate CSV reports for audits, grants, or operational reviews. All exports are sanitized for compliance.
                    </p>
                </div>
            </div>

            {/* Export Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {EXPORT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isExporting = exporting === opt.id;
                    return (
                        <div
                            key={opt.id}
                            className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm hover:shadow-lg transition-all group flex flex-col"
                        >
                            <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center mb-4", opt.bg, opt.color)}>
                                <Icon size={24} />
                            </div>
                            <h3 className="text-lg font-extrabold text-slate-900 mb-1">{opt.label}</h3>
                            <p className="text-xs text-slate-500 font-medium leading-relaxed mb-6 flex-1">
                                {opt.description}
                            </p>

                            <button
                                onClick={() => handleExport(opt.id)}
                                disabled={isExporting}
                                className="w-full py-3 rounded-xl bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isExporting ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Exporting...
                                    </>
                                ) : (
                                    <>
                                        <Download size={14} />
                                        Download CSV
                                    </>
                                )}
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* Stats Bar */}
            <div className="bg-slate-50 rounded-2xl p-6 flex flex-wrap items-center justify-center gap-4 md:gap-8 text-center">
                <div>
                    <div className="text-2xl font-extrabold text-slate-900">{guests.length.toLocaleString()}</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Guests</div>
                </div>
                <div className="w-px h-8 bg-slate-200" />
                <div>
                    <div className="text-2xl font-extrabold text-slate-900">{(mealRecords.length + familyMealRecords.length).toLocaleString()}</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Meal Records</div>
                </div>
                <div className="w-px h-8 bg-slate-200" />
                <div>
                    <div className="text-2xl font-extrabold text-slate-900">{showerRecords.length.toLocaleString()}</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Showers</div>
                </div>
                <div className="w-px h-8 bg-slate-200" />
                <div>
                    <div className="text-2xl font-extrabold text-slate-900">{laundryRecords.length.toLocaleString()}</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Laundry</div>
                </div>
                <div className="w-px h-8 bg-slate-200" />
                <div>
                    <div className="text-2xl font-extrabold text-slate-900">{bicycleRecords.length.toLocaleString()}</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Bicycles</div>
                </div>
            </div>
        </div>
    );
}
