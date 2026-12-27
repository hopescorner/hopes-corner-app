'use client';

import { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { X, UserPlus, Loader2, Home, MapPin, User, Users, Info, AlertCircle, UserCheck } from 'lucide-react';
import { useGuestsStore, type Guest } from '@/stores/useGuestsStore';
import { HOUSING_STATUSES, AGE_GROUPS, GENDERS } from '@/lib/constants/constants';
import toast from 'react-hot-toast';
import { findPotentialDuplicates } from '@/lib/utils/duplicateDetection';

interface GuestCreateModalProps {
    onClose: () => void;
    initialName?: string;
    defaultLocation?: string;
    onCreated?: (guest: Guest) => void | Promise<void>;
    onSelectExisting?: (guest: Guest) => void;
}

const BAY_AREA_CITIES = [
    'Campbell', 'Cupertino', 'Gilroy', 'Los Altos Hills', 'Los Altos', 'Los Gatos',
    'Milpitas', 'Monte Sereno', 'Morgan Hill', 'Mountain View', 'Palo Alto',
    'San Jose', 'Santa Clara', 'Saratoga', 'Sunnyvale', 'Outside Santa Clara County'
];

export function GuestCreateModal({ onClose, initialName = '', defaultLocation = '', onCreated, onSelectExisting }: GuestCreateModalProps) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [duplicateWarning, setDuplicateWarning] = useState('');
    const [duplicateMatches, setDuplicateMatches] = useState<any[]>([]);
    const prefersReducedMotion = useReducedMotion();

    const { guests, guestFamilies, guestFamilyMembers, addGuest } = useGuestsStore();

    const nameParts = useMemo(() => initialName.trim().split(/\s+/), [initialName]);
    const initialFirstName = nameParts[0] || '';
    const initialLastName = nameParts.slice(1).join(' ') || '';

    const [formData, setFormData] = useState({
        firstName: initialFirstName,
        lastName: initialLastName,
        preferredName: '',
        housingStatus: 'Unhoused',
        age: 'Adult 18-59',
        gender: 'Unknown',
        location: defaultLocation || '',
        notes: '',
        bicycleDescription: '',
        enrollInFamilyMeal: false,
        shelterGuest: false,
        familyId: '',
    });
    const [familyMode, setFamilyMode] = useState<'primary' | 'member'>('primary');

    const toTitleCase = (str: string) => {
        return str.replace(/\b\w/g, char => char.toUpperCase());
    };

    // Check for duplicates
    useEffect(() => {
        const { firstName, lastName } = formData;
        if (!firstName || !lastName || firstName.length < 2 || lastName.length < 2) {
            setDuplicateWarning('');
            setDuplicateMatches([]);
            return;
        }

        const timer = setTimeout(() => {
            const duplicates = findPotentialDuplicates(firstName, lastName, guests);
            if (duplicates.length > 0) {
                setDuplicateMatches(duplicates);
                const topMatch = duplicates[0];
                const matchName = `${topMatch.guest.firstName} ${topMatch.guest.lastName}`;
                const preferred = topMatch.guest.preferredName ? ` "${topMatch.guest.preferredName}"` : "";
                setDuplicateWarning(`Possible duplicate: ${matchName}${preferred} (${topMatch.reason})`);
            } else {
                setDuplicateMatches([]);
                setDuplicateWarning('');
            }
        }, 500);

        return () => clearTimeout(timer);
    }, [formData.firstName, formData.lastName, guests]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;

        setIsSubmitting(true);
        try {
            if (formData.enrollInFamilyMeal && familyMode === 'member' && !formData.familyId) {
                toast.error('Please select a family household');
                return;
            }
            if (formData.enrollInFamilyMeal && familyMode === 'member' && !(guestFamilies || []).some((f) => f.id === formData.familyId)) {
                toast.error('The selected household no longer exists. Please choose another household.');
                return;
            }

            const guest = await addGuest({
                ...formData,
                enrollInFamilyMeal: formData.enrollInFamilyMeal && familyMode === 'primary',
                familyId: formData.enrollInFamilyMeal && familyMode === 'member' ? formData.familyId : '',
                shelterGuest: formData.shelterGuest,
            });
            await onCreated?.(guest);
            toast.success('Guest added successfully');
            onClose();
        } catch (error: any) {
            toast.error(error.message || 'Failed to add guest');
        } finally {
            setIsSubmitting(false);
        }
    };

    const familyOptions = useMemo(() => {
        return (guestFamilies || [])
            .filter((family) => family.enrolledInFamilyMeal)
            .map((family) => {
                const primaryGuest = guests.find((guest) => guest.id === family.primaryGuestId);
                const name = primaryGuest
                    ? (primaryGuest.preferredName || primaryGuest.name || `${primaryGuest.firstName || ''} ${primaryGuest.lastName || ''}`.trim())
                    : 'Unknown Primary';
                const memberIds = new Set(
                    (guestFamilyMembers || []).filter((m) => m.familyId === family.id).map((m) => m.guestId),
                );
                if (family.primaryGuestId) memberIds.add(family.primaryGuestId);
                return { id: family.id, name: `${name} (${memberIds.size} member${memberIds.size === 1 ? '' : 's'})` };
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [guestFamilies, guests, guestFamilyMembers]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
                initial={prefersReducedMotion ? false : { scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={prefersReducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col"
            >
                {/* Header */}
                <div className="shrink-0 p-4 sm:p-6 border-b border-slate-100 bg-emerald-50/50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                            <UserPlus size={24} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-900">Add New Guest</h2>
                            <p className="text-sm text-slate-500">Create a new guest record in the system</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Name Section */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                                <User size={14} /> Name Information
                            </h3>

                            {duplicateMatches.length > 0 && (
                                <div className="space-y-2 p-3.5 bg-amber-50 rounded-2xl border border-amber-200">
                                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 uppercase tracking-wider">
                                        <AlertCircle size={15} className="text-amber-600 shrink-0" />
                                        <span>Possible Existing Profile Found</span>
                                    </div>
                                    {duplicateMatches.slice(0, 2).map((match) => {
                                        const matchGuest = match.guest;
                                        const matchName = `${matchGuest.firstName} ${matchGuest.lastName}`;
                                        const matchPreferred = matchGuest.preferredName ? ` "${matchGuest.preferredName}"` : '';
                                        return (
                                            <div key={matchGuest.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-white rounded-xl border border-amber-100 shadow-xs">
                                                <div>
                                                    <p className="font-bold text-slate-900 text-sm">{matchName}{matchPreferred}</p>
                                                    <p className="text-xs text-slate-500 font-medium">
                                                        {matchGuest.housingStatus || 'Unhoused'} · {matchGuest.location || 'Unknown location'} · {match.reason}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        onSelectExisting?.(matchGuest);
                                                        toast.success(`Selected existing guest: ${matchName}`);
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all active:scale-95 shrink-0 touch-manipulation"
                                                >
                                                    <UserCheck size={14} />
                                                    <span>Check In Instead</span>
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-semibold text-slate-700 ml-1">First Name *</label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.firstName}
                                        onChange={(e) => setFormData({ ...formData, firstName: toTitleCase(e.target.value) })}
                                        placeholder="e.g. John"
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-sm font-semibold text-slate-700 ml-1">Last Name *</label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.lastName}
                                        onChange={(e) => setFormData({ ...formData, lastName: toTitleCase(e.target.value) })}
                                        placeholder="e.g. Smith"
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-sm font-semibold text-slate-700 ml-1">Preferred Name</label>
                                <input
                                    type="text"
                                    value={formData.preferredName}
                                    onChange={(e) => setFormData({ ...formData, preferredName: e.target.value })}
                                    placeholder="The name they want us to call them"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                                />
                            </div>
                        </div>

                        {/* Status Section */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                                <Home size={14} /> Status & Background
                            </h3>

                            <div className="space-y-1.5">
                                <label className="text-sm font-semibold text-slate-700 ml-1">Housing Status</label>
                                <select
                                    value={formData.housingStatus}
                                    onChange={(e) => setFormData({ ...formData, housingStatus: e.target.value })}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none bg-white"
                                >
                                    {HOUSING_STATUSES.map(status => (
                                        <option key={status} value={status}>{status}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-semibold text-slate-700 ml-1">Age Group</label>
                                    <select
                                        value={formData.age}
                                        onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none bg-white"
                                    >
                                        {AGE_GROUPS.map(group => (
                                            <option key={group} value={group}>{group}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-sm font-semibold text-slate-700 ml-1">Gender</label>
                                    <select
                                        value={formData.gender}
                                        onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none bg-white"
                                    >
                                        {GENDERS.map(gender => (
                                            <option key={gender} value={gender}>{gender}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Location & Utilities */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                                <MapPin size={14} /> Location
                            </h3>
                            <div className="space-y-1.5">
                                <label className="text-sm font-semibold text-slate-700 ml-1">Primary Location</label>
                                <select
                                    value={formData.location}
                                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none bg-white"
                                >
                                    <option value="">Select city</option>
                                    {BAY_AREA_CITIES.map((city) => (
                                        <option key={city} value={city}>{city}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-cyan-700 uppercase tracking-wider flex items-center gap-2">
                                <Home size={14} /> Shelter Guest
                            </h3>
                            <div className="rounded-2xl border border-cyan-100 bg-cyan-50/50 p-4 space-y-3">
                                <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                                    <input
                                        type="checkbox"
                                        checked={formData.shelterGuest}
                                        onChange={(e) => setFormData({ ...formData, shelterGuest: e.target.checked })}
                                        className="mt-0.5 h-4 w-4 rounded border-cyan-300 text-cyan-600"
                                    />
                                    <span>
                                        Enroll as Shelter Guest
                                        <span className="block text-xs font-medium text-slate-500">Shower and laundry services are provided at shelter.</span>
                                    </span>
                                </label>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-teal-700 uppercase tracking-wider flex items-center gap-2">
                                <Users size={14} /> Family Meal Program
                            </h3>
                            <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-4 space-y-3">
                                <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                                    <input
                                        type="checkbox"
                                        checked={formData.enrollInFamilyMeal}
                                        onChange={(e) => setFormData({ ...formData, enrollInFamilyMeal: e.target.checked })}
                                        className="mt-0.5 h-4 w-4 rounded border-teal-300 text-teal-600"
                                    />
                                    <span>
                                        Enroll in Family Meal Program
                                        <span className="block text-xs font-medium text-slate-500">Household meals are tracked separately from check-in buddies.</span>
                                    </span>
                                </label>

                                {formData.enrollInFamilyMeal && (
                                    <div className="space-y-3">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setFamilyMode('primary')}
                                                className={`rounded-xl border px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider transition-all ${familyMode === 'primary' ? 'border-teal-500 bg-white text-teal-700' : 'border-teal-100 bg-white/70 text-slate-500'}`}
                                            >
                                                New Household Primary
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFamilyMode('member')}
                                                className={`rounded-xl border px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider transition-all ${familyMode === 'member' ? 'border-teal-500 bg-white text-teal-700' : 'border-teal-100 bg-white/70 text-slate-500'}`}
                                            >
                                                Add to Existing Family
                                            </button>
                                        </div>

                                        {familyMode === 'member' && (
                                            <select
                                                value={formData.familyId}
                                                onChange={(e) => setFormData({ ...formData, familyId: e.target.value })}
                                                className="w-full px-4 py-2.5 rounded-xl border border-teal-200 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all outline-none bg-white text-[16px] font-semibold"
                                                aria-label="Family household"
                                            >
                                                <option value="">Select household</option>
                                                {familyOptions.map((family) => (
                                                    <option key={family.id} value={family.id}>{family.name} Household</option>
                                                ))}
                                            </select>
                                        )}
                                        {familyMode === 'member' && familyOptions.length === 0 && (
                                            <p className="text-xs font-semibold text-teal-800 bg-teal-100/60 rounded-xl px-3 py-2">
                                                No enrolled households yet. To start one, use New Household Primary instead — then add members to it.
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-sm font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                                <Info size={14} /> Other Details
                            </h3>
                            <div className="space-y-1.5">
                                <label className="text-sm font-semibold text-slate-700 ml-1">Notes</label>
                                <textarea
                                    value={formData.notes}
                                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                    placeholder="Any important information staff should know..."
                                    rows={2}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none resize-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-sm font-semibold text-slate-700 ml-1">Bicycle Description</label>
                                <input
                                    type="text"
                                    value={formData.bicycleDescription}
                                    onChange={(e) => setFormData({ ...formData, bicycleDescription: e.target.value })}
                                    placeholder="Color, brand, distinguishing features..."
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                                />
                            </div>
                        </div>
                    </div>
                </form>

                {/* Footer */}
                <div className="shrink-0 p-4 sm:p-6 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-6 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 transition-all"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSubmit}
                        disabled={isSubmitting}
                        className="px-8 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold shadow-lg shadow-emerald-200 hover:bg-emerald-700 hover:shadow-emerald-300 transition-all flex items-center gap-2 disabled:opacity-50"
                    >
                        {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
                        Create Guest
                    </button>
                </div>
            </motion.div>
        </div>
    );
}
