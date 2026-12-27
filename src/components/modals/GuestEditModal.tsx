'use client';

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { X, User, Loader2, Bike, Trash2, Users, Home, UserPlus } from 'lucide-react';
import { useGuestsStore } from '@/stores/useGuestsStore';
import { GuestDeleteWithTransferModal } from './GuestDeleteWithTransferModal';
import { AddFamilyMembersModal } from './AddFamilyMembersModal';
import toast from 'react-hot-toast';

interface GuestEditModalProps {
    guest: any;
    onClose: () => void;
}

import { HOUSING_STATUSES, AGE_GROUPS, GENDERS } from '@/lib/constants/constants';
const BAY_AREA_CITIES = [
    'Campbell', 'Cupertino', 'Gilroy', 'Los Altos Hills', 'Los Altos', 'Los Gatos',
    'Milpitas', 'Monte Sereno', 'Morgan Hill', 'Mountain View', 'Palo Alto',
    'San Jose', 'Santa Clara', 'Saratoga', 'Sunnyvale', 'Outside Santa Clara County'
];

const toTitleCase = (str: string) => {
    if (!str) return '';
    return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase());
};

export function GuestEditModal({ guest, onClose }: GuestEditModalProps) {
    const {
        updateGuest,
        guests,
        guestFamilies,
        guestFamilyMembers,
        createFamilyForPrimary,
        addGuestToFamily,
        setFamilyEnrollment,
        removeGuestFromFamily,
        countHouseholdMeals,
    } = useGuestsStore();
    const currentMembership = useMemo(
        () => (guestFamilyMembers || []).find((member) => member.guestId === guest.id),
        [guestFamilyMembers, guest.id],
    );
    const currentFamily = useMemo(
        () => (guestFamilies || []).find((family) => family.id === currentMembership?.familyId || family.primaryGuestId === guest.id),
        [guestFamilies, currentMembership?.familyId, guest.id],
    );
    const familyOptions = useMemo(() => {
        const memberCountByFamily = new Map<string, number>();
        for (const member of guestFamilyMembers || []) {
            memberCountByFamily.set(member.familyId, (memberCountByFamily.get(member.familyId) || 0) + 1);
        }
        // A guest cannot join their own primary household as a "member".
        const ownPrimaryFamilyId = (guestFamilies || []).find((family) => family.primaryGuestId === guest.id)?.id;
        return (guestFamilies || [])
            .filter((family) => (family.enrolledInFamilyMeal || family.id === currentFamily?.id) && family.id !== ownPrimaryFamilyId)
            .map((family) => {
                const primaryGuest = guests.find((candidate) => candidate.id === family.primaryGuestId);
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
    }, [guestFamilies, guests, guestFamilyMembers, currentFamily?.id, guest.id]);
    const [isPending, setIsPending] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showAddFamilyMembers, setShowAddFamilyMembers] = useState(false);
    const [familyEnrolled, setFamilyEnrolled] = useState(currentFamily?.enrolledInFamilyMeal === true);
    const [shelterGuest, setShelterGuest] = useState(Boolean((guest as any).shelterGuest || (guest as any).shelter_guest));
    const [familyMode, setFamilyMode] = useState<'primary' | 'member'>(
        currentFamily && currentFamily.primaryGuestId !== guest.id ? 'member' : 'primary'
    );
    const [selectedFamilyId, setSelectedFamilyId] = useState(currentFamily?.id || '');
    const currentHouseholdDependents = useMemo(() => {
        if (!currentFamily || currentFamily.primaryGuestId !== guest.id) return [];
        return (guestFamilyMembers || [])
            .filter((member) => member.familyId === currentFamily.id && member.guestId !== guest.id)
            .map((member) => guests.find((candidate) => candidate.id === member.guestId))
            .filter(Boolean) as typeof guests;
    }, [currentFamily, guestFamilyMembers, guests, guest.id]);
    const [formData, setFormData] = useState({
        firstName: guest.firstName || '',
        lastName: guest.lastName || '',
        preferredName: guest.preferredName || '',
        housingStatus: guest.housingStatus || 'Unhoused',
        location: guest.location || '',
        age: guest.age || '',
        gender: guest.gender || '',
        notes: guest.notes || '',
        bicycleDescription: guest.bicycleDescription || '',
    });

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        const transformed =
            name === 'firstName' || name === 'lastName' || name === 'preferredName'
                ? toTitleCase(value)
                : value;
        setFormData((prev) => ({ ...prev, [name]: transformed }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!formData.firstName.trim() || !formData.lastName.trim()) {
            toast.error('Please enter both first and last name');
            return;
        }
        if (!formData.age || !formData.gender) {
            toast.error('Please select age and gender');
            return;
        }
        if (familyEnrolled && familyMode === 'member' && !selectedFamilyId) {
            toast.error('Please select a family household');
            return;
        }
        // A primary with dependents cannot hop households: the move would
        // strand the dependents. A single-member primary with recorded meal
        // history cannot move either: the history belongs to the old
        // household. Validate before saving anything so a failed move never
        // leaves half-saved name changes behind.
        if (familyEnrolled && familyMode === 'member') {
            const ownPrimaryFamily = (guestFamilies || []).find((f) => f.primaryGuestId === guest.id);
            if (ownPrimaryFamily && ownPrimaryFamily.id !== selectedFamilyId) {
                const dependents = (guestFamilyMembers || []).filter(
                    (m) => m.familyId === ownPrimaryFamily.id && m.guestId !== guest.id,
                );
                if (dependents.length > 0) {
                    const names = dependents
                        .map((m) => {
                            const g = guests.find((candidate) => candidate.id === m.guestId);
                            return g ? (g.preferredName || g.name) : null;
                        })
                        .filter(Boolean)
                        .slice(0, 5)
                        .join(', ');
                    toast.error(`${guest.preferredName || guest.name} heads a household with ${dependents.length} dependent${dependents.length === 1 ? '' : 's'}${names ? ` (${names})` : ''}. Delete the dependents first before moving to another household.`);
                    return;
                }
                const historyCount = await countHouseholdMeals(ownPrimaryFamily.id);
                if (historyCount > 0) {
                    toast.error(`${guest.preferredName || guest.name} heads a household with recorded family meals. Resolve that meal history before moving them to another household.`);
                    return;
                }
            }
            if (!(guestFamilies || []).some((f) => f.id === selectedFamilyId)) {
                toast.error('The selected household no longer exists. Please choose another household.');
                return;
            }
        }

        setIsPending(true);
        try {
            const updates = {
                ...formData,
                firstName: toTitleCase(formData.firstName.trim()),
                lastName: toTitleCase(formData.lastName.trim()),
                preferredName: formData.preferredName?.trim() || '',
                bicycleDescription: formData.bicycleDescription?.trim() || '',
                shelterGuest,
                name: `${toTitleCase(formData.firstName.trim())} ${toTitleCase(formData.lastName.trim())}`.trim(),
            };
            const saved = await updateGuest(guest.id, updates);
            if (!saved) {
                throw new Error('Unable to save guest changes.');
            }
            if (familyEnrolled) {
                if (familyMode === 'member') {
                    const oldPrimaryFamily = (guestFamilies || []).find(
                        (f) => f.primaryGuestId === guest.id && f.id !== selectedFamilyId
                    );
                    if (oldPrimaryFamily) {
                        await removeGuestFromFamily(guest.id);
                    }
                    await addGuestToFamily(selectedFamilyId, guest.id);
                    if (!await setFamilyEnrollment(selectedFamilyId, true)) {
                        throw new Error('Household enrollment did not save. Please try again.');
                    }
                } else {
                    if (currentMembership && currentFamily?.primaryGuestId !== guest.id) {
                        await removeGuestFromFamily(guest.id);
                    }
                    const family = currentFamily?.primaryGuestId === guest.id
                        ? currentFamily
                        : await createFamilyForPrimary(guest.id, true);
                    if (!family?.id) throw new Error('Unable to create family household');
                    if (!await setFamilyEnrollment(family.id, true)) {
                        throw new Error('Household enrollment did not save. Please try again.');
                    }
                }
            } else if (currentFamily || currentMembership) {
                // Unchecking enrollment never deletes people: a primary keeps
                // its household (just unenrolled) so dependents and meal
                // history survive, while a member simply leaves the household.
                const primaryHousehold = currentFamily && currentFamily.primaryGuestId === guest.id ? currentFamily : null;
                if (primaryHousehold) {
                    const dependents = (guestFamilyMembers || []).filter(
                        (m) => m.familyId === primaryHousehold.id && m.guestId !== guest.id,
                    );
                    if (dependents.length > 0) {
                        if (!await setFamilyEnrollment(primaryHousehold.id, false)) {
                            throw new Error('Household enrollment did not save. Please try again.');
                        }
                    } else {
                        await removeGuestFromFamily(guest.id);
                    }
                } else {
                    await removeGuestFromFamily(guest.id);
                }
            }
            toast.success('Guest updated');
            onClose();
        } catch (error: any) {
            toast.error(error.message || 'Failed to update guest');
        } finally {
            setIsPending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="shrink-0 p-4 sm:p-6 border-b border-slate-100 bg-emerald-50/50 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md">
                            <User size={24} />
                        </div>
                        <div>
                            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Edit Guest</h2>
                            <p className="text-sm text-slate-500 font-medium break-words">
                                Editing <span className="text-emerald-700 font-bold">{guest.preferredName || guest.name}</span>
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        disabled={isPending}
                        aria-label="Close edit guest"
                        className="min-h-11 min-w-11 shrink-0 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
                    {/* Name Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">First Name *</label>
                            <input
                                type="text"
                                name="firstName"
                                value={formData.firstName}
                                onChange={handleChange}
                                required
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all text-lg font-bold outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Last Name *</label>
                            <input
                                type="text"
                                name="lastName"
                                value={formData.lastName}
                                onChange={handleChange}
                                required
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all text-lg font-bold outline-none"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Preferred Name</label>
                        <input
                            type="text"
                            name="preferredName"
                            value={formData.preferredName}
                            onChange={handleChange}
                            placeholder="Nickname or name they go by"
                            className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium outline-none"
                        />
                    </div>

                    {/* Demographics */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Age Group *</label>
                            <select
                                name="age"
                                value={formData.age}
                                onChange={handleChange}
                                required
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-bold outline-none bg-white"
                            >
                                <option value="">Select age group</option>
                                {AGE_GROUPS.map((age) => (
                                    <option key={age} value={age}>{age}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Gender *</label>
                            <select
                                name="gender"
                                value={formData.gender}
                                onChange={handleChange}
                                required
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-bold outline-none bg-white"
                            >
                                <option value="">Select gender</option>
                                {GENDERS.map((g) => (
                                    <option key={g} value={g}>{g}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Housing & Location */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Housing Status</label>
                            <select
                                name="housingStatus"
                                value={formData.housingStatus}
                                onChange={handleChange}
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-bold outline-none bg-white"
                            >
                                {HOUSING_STATUSES.map((status) => (
                                    <option key={status} value={status}>{status}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Location</label>
                            <select
                                name="location"
                                value={formData.location}
                                onChange={handleChange}
                                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-bold outline-none bg-white"
                            >
                                <option value="">Select city</option>
                                {BAY_AREA_CITIES.map((city) => (
                                    <option key={city} value={city}>{city}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-4 space-y-3">
                        <h3 className="text-xs font-extrabold text-teal-700 uppercase tracking-wider flex items-center gap-2">
                            <Users size={14} />
                            Family Meal Program
                        </h3>
                        <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                            <input
                                type="checkbox"
                                checked={familyEnrolled}
                                onChange={(event) => setFamilyEnrolled(event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-teal-300 text-teal-600"
                            />
                            <span>
                                Enroll household in Family Meal Program
                                <span className="block text-xs font-medium text-slate-500">Separate from check-in buddies and regular guest meals.</span>
                            </span>
                        </label>

                        {familyEnrolled && (
                            <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setFamilyMode('primary')}
                                        className={`rounded-xl border px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider transition-all ${familyMode === 'primary' ? 'border-teal-500 bg-white text-teal-700' : 'border-teal-100 bg-white/70 text-slate-500'}`}
                                    >
                                        Primary Household Member
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFamilyMode('member')}
                                        className={`rounded-xl border px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider transition-all ${familyMode === 'member' ? 'border-teal-500 bg-white text-teal-700' : 'border-teal-100 bg-white/70 text-slate-500'}`}
                                    >
                                        Member of Existing Family
                                    </button>
                                </div>

                                {familyMode === 'member' && (
                                    <select
                                        value={selectedFamilyId}
                                        onChange={(event) => setSelectedFamilyId(event.target.value)}
                                        className="w-full px-4 py-3 rounded-xl border-2 border-teal-100 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 transition-all font-bold outline-none bg-white"
                                        aria-label="Family household"
                                    >
                                        <option value="">Select household</option>
                                        {familyOptions.map((family) => (
                                            <option key={family.id} value={family.id}>{family.name} Household</option>
                                        ))}
                                    </select>
                                )}
                                {familyMode === 'primary' && currentHouseholdDependents.length > 0 && (
                                    <p className="text-xs font-semibold text-teal-800 bg-teal-100/60 rounded-xl px-3 py-2">
                                        Heads a household with {currentHouseholdDependents.length} dependent{currentHouseholdDependents.length === 1 ? '' : 's'}: {currentHouseholdDependents.map((d) => d.preferredName || d.name).slice(0, 5).join(', ')}. The primary cannot be moved or deleted until the dependents are removed.
                                    </p>
                                )}
                            </div>
                        )}

                        {currentFamily && currentFamily.primaryGuestId === guest.id && (
                            <div className="flex flex-col gap-2 rounded-xl border border-teal-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700">Household members</p>
                                    <p className="text-xs font-medium text-slate-500">
                                        {currentHouseholdDependents.length + 1} member{currentHouseholdDependents.length === 0 ? '' : 's'} including the primary
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowAddFamilyMembers(true)}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-teal-700"
                                >
                                    <UserPlus size={14} />
                                    Add members
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="rounded-2xl border border-cyan-100 bg-cyan-50/50 p-4 space-y-3">
                        <h3 className="text-xs font-extrabold text-cyan-700 uppercase tracking-wider flex items-center gap-2">
                            <Home size={14} />
                            Shelter Guest
                        </h3>
                        <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                            <input
                                type="checkbox"
                                checked={shelterGuest}
                                onChange={(event) => setShelterGuest(event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-cyan-300 text-cyan-600"
                            />
                            <span>
                                Enroll as Shelter Guest
                                <span className="block text-xs font-medium text-slate-500">Shower and laundry services are provided at shelter.</span>
                            </span>
                        </label>
                    </div>

                    {/* Notes */}
                    <div>
                        <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">Notes</label>
                        <textarea
                            name="notes"
                            value={formData.notes}
                            onChange={handleChange}
                            rows={3}
                            placeholder="Any special notes about this guest..."
                            className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium outline-none resize-none"
                        />
                    </div>

                    {/* Bicycle Description */}
                    <div>
                        <label className="block text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-2">
                            <Bike size={14} />
                            Bicycle Description
                        </label>
                        <input
                            type="text"
                            name="bicycleDescription"
                            value={formData.bicycleDescription}
                            onChange={handleChange}
                            placeholder="Color, brand, distinguishing features..."
                            className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium outline-none"
                        />
                    </div>
                </form>

                {/* Footer */}
                <div className="shrink-0 p-4 sm:p-6 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={() => setShowDeleteModal(true)}
                        disabled={isPending}
                        className="whitespace-nowrap px-3 sm:px-4 py-2.5 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 border-2 border-red-200 hover:border-red-300 transition-all disabled:opacity-50 flex items-center gap-2"
                    >
                        <Trash2 size={16} />
                        Delete Guest
                    </button>
                    <div className="ml-auto flex items-center gap-2 sm:gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isPending}
                            className="whitespace-nowrap px-4 sm:px-6 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-200 transition-all disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            onClick={handleSubmit}
                            disabled={isPending}
                            className="whitespace-nowrap px-4 sm:px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-all disabled:opacity-50 flex items-center gap-2"
                        >
                            {isPending && <Loader2 size={16} className="animate-spin" />}
                            Save Changes
                        </button>
                    </div>
                </div>
            </motion.div>

            {/* Delete Modal */}
            {showDeleteModal && (
                <GuestDeleteWithTransferModal
                    guest={guest}
                    onClose={() => setShowDeleteModal(false)}
                    onDeleted={onClose}
                />
            )}

            {showAddFamilyMembers && currentFamily && (
                <AddFamilyMembersModal
                    familyId={currentFamily.id}
                    onClose={() => setShowAddFamilyMembers(false)}
                />
            )}
        </div>
    );
}
