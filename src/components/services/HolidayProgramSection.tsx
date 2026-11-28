'use client';

import { useState, useEffect, useMemo, useId } from 'react';
import {
    Gift,
    Clock,
    Search,
    UserCheck,
    Users,
    Download,
    Plus,
    CheckCircle2,
    RotateCcw,
    MapPin,
    Phone,
    Share2,
    X,
    Filter,
    Edit3,
    FileSpreadsheet,
    QrCode,
    ShoppingBag,
    AlertTriangle,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import {
    useHolidayStore,
    selectHolidayMetrics,
    selectSlotCounts,
    selectFilteredHolidayRegistrations,
} from '@/stores/useHolidayStore';
import {
    HolidayRegistration,
    HolidayRegistrationInput,
    HolidayHousingStatus,
    HolidayIncomeRange,
    HolidayLanguage,
} from '@/types/holiday';
import {
    HOLIDAY_TIME_SLOTS,
    MAX_PARENTS_PER_HOLIDAY_SLOT,
    HOLIDAY_CITIES,
    HOLIDAY_NO_SCHOOL_VALUE,
} from '@/lib/holiday/constants';
import {
    formatAgeGroupLabel,
    calculateRecommendedCards,
    calculateAge,
    isFutureHolidayBirthdate,
    isValidHolidayBirthdate,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
} from '@/lib/holiday/ageGroups';
import { formatHolidayPhone, normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import { formatHolidaySchoolLabel } from '@/lib/holiday/display';
import { analyzeHolidayChildrenSuspicion } from '@/lib/holiday/suspiciousEntries';
import { todayPacificDateString } from '@/lib/utils/date';
import { HolidayQRScannerModal } from '@/components/services/HolidayQRScannerModal';
import { HolidayShopperQRModal } from '@/components/services/HolidayShopperQRModal';
import toast from 'react-hot-toast';

function todayIsoDate(): string {
    return todayPacificDateString();
}

export function HolidayProgramSection() {
    const searchInputId = useId();
    const walkinParentNameId = useId();
    const walkinPhoneId = useId();
    const walkinCityId = useId();
    const walkinHousingId = useId();
    const walkinIncomeId = useId();
    const walkinTimeSlotId = useId();
    const walkinLanguageId = useId();
    const checkinGroceryCardsId = useId();
    const checkinTeenCardsId = useId();
    const checkinNotesId = useId();
    const editParentNameId = useId();
    const editPhoneId = useId();
    const editCityId = useId();
    const editHousingId = useId();
    const editIncomeId = useId();

    const { data: session } = useSession();
    const staffName = session?.user?.name || session?.user?.email || 'Staff';

    const {
        registrations,
        isLoading,
        isLoaded,
        ensureLoaded,
        loadFromSupabase,
        selectedSlotFilter,
        searchQuery,
        statusFilter,
        setSelectedSlotFilter,
        setSearchQuery,
        setStatusFilter,
        checkInRegistration,
        undoCheckIn,
        addWalkInRegistration,
        updateFamilyRegistration,
    } = useHolidayStore();

    useEffect(() => {
        void ensureLoaded();
    }, [ensureLoaded]);

    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState === 'visible') void loadFromSupabase();
        };
        const onVisibilityChange = () => refresh();

        window.addEventListener('online', refresh);
        document.addEventListener('visibilitychange', onVisibilityChange);
        const interval = window.setInterval(refresh, 30_000);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener('online', refresh);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [loadFromSupabase]);

    // Active modals
    const [checkInModalReg, setCheckInModalReg] = useState<HolidayRegistration | null>(null);
    const [checkInGroceryCards, setCheckInGroceryCards] = useState<number>(1);
    const [checkInTeenCards, setCheckInTeenCards] = useState<number>(0);
    const [checkInNotes, setCheckInNotes] = useState<string>('');

    const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
    const [isShareModalOpen, setIsShareModalOpen] = useState(false);
    const [isScanModalOpen, setIsScanModalOpen] = useState(false);
    const [shopperQRModalReg, setShopperQRModalReg] = useState<HolidayRegistration | null>(null);
    const [flaggedOnly, setFlaggedOnly] = useState(false);

    // Walk-in form state
    const [walkInParentName, setWalkInParentName] = useState('');
    const [walkInPhone, setWalkInPhone] = useState('');
    const [walkInCity, setWalkInCity] = useState('Mountain View');
    const [walkInHousing, setWalkInHousing] = useState<HolidayHousingStatus>('house_apartment');
    const [walkInIncome, setWalkInIncome] = useState<HolidayIncomeRange>('0_40k');
    const [walkInSlot, setWalkInSlot] = useState<string>(HOLIDAY_TIME_SLOTS[0].id);
    const [walkInLanguage, setWalkInLanguage] = useState<HolidayLanguage>('en');
    const [walkInChildren, setWalkInChildren] = useState<
        Array<{ name: string; birthdate: string; age: number; school: string; notInSchool: boolean }>
    >([{ name: '', birthdate: '', age: 0, school: '', notInSchool: false }]);

    const metrics = useMemo(() => selectHolidayMetrics(registrations), [registrations]);
    const slotCounts = useMemo(() => selectSlotCounts(registrations), [registrations]);
    const suspicionByRegId = useMemo(() => {
        const map = new Map<string, ReturnType<typeof analyzeHolidayChildrenSuspicion>>();
        for (const reg of registrations) {
            if (reg.status === 'cancelled') continue;
            map.set(reg.id, analyzeHolidayChildrenSuspicion(reg.children));
        }
        return map;
    }, [registrations]);
    const flaggedCount = useMemo(() => {
        let count = 0;
        for (const report of suspicionByRegId.values()) {
            if (report.isSuspicious) count++;
        }
        return count;
    }, [suspicionByRegId]);
    const filteredRegistrations = useMemo(() => {
        const base = selectFilteredHolidayRegistrations(
            registrations,
            searchQuery,
            selectedSlotFilter,
            statusFilter
        );
        if (!flaggedOnly) return base;
        return base.filter((reg) => suspicionByRegId.get(reg.id)?.isSuspicious);
    }, [registrations, searchQuery, selectedSlotFilter, statusFilter, flaggedOnly, suspicionByRegId]);

    const openCheckInModal = (reg: HolidayRegistration) => {
        setCheckInModalReg(reg);
        const rec = calculateRecommendedCards(reg.children || []);
        setCheckInGroceryCards(
            reg.status === 'checked_in'
                ? reg.groceryCards
                : Math.max(reg.groceryCards || 0, rec.groceryCards)
        );
        setCheckInTeenCards(
            reg.status === 'checked_in'
                ? reg.teenCards
                : Math.max(reg.teenCards ?? 0, rec.teenCards)
        );
        setCheckInNotes(reg.notes || '');
    };

    const handleConfirmCheckIn = async () => {
        if (!checkInModalReg) return;
        const success = await checkInRegistration(checkInModalReg.id, {
            groceryCards: checkInGroceryCards,
            teenCards: checkInTeenCards,
            notes: checkInNotes,
            checkedInBy: staffName,
        });

        if (success) {
            toast.success(`Checked in Ticket #${checkInModalReg.ticketNumber} (${checkInModalReg.parentName})`);
            setCheckInModalReg(null);
        } else {
            toast.error('Failed to check in registration');
        }
    };

    const handleFastCheckIn = async (reg: HolidayRegistration): Promise<boolean> => {
        const rec = calculateRecommendedCards(reg.children || []);
        const grocery = Math.max(reg.groceryCards || 0, rec.groceryCards) || 1;
        const teen = Math.max(reg.teenCards ?? 0, rec.teenCards);
        return checkInRegistration(reg.id, {
            groceryCards: grocery,
            teenCards: teen,
            notes: reg.notes || '',
            checkedInBy: staffName,
        });
    };

    const handleUndoCheckIn = async (reg: HolidayRegistration) => {
        const success = await undoCheckIn(reg.id);
        if (success) {
            toast.success(`Check-in undone for Ticket #${reg.ticketNumber}`);
        } else {
            toast.error('Failed to undo check-in');
        }
    };

    const handleAddWalkInChild = () => {
        setWalkInChildren((prev) => [
            ...prev,
            { name: '', birthdate: '', age: 0, school: '', notInSchool: false },
        ]);
    };

    const handleRemoveWalkInChild = (idx: number) => {
        if (walkInChildren.length <= 1) return;
        setWalkInChildren((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleWalkInSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!walkInParentName.trim()) {
            toast.error('Please enter parent name');
            return;
        }
        const phoneDigits = normalizeHolidayPhoneDigits(walkInPhone);
        if (!phoneDigits || phoneDigits.length !== 10) {
            toast.error('Please enter a valid 10-digit phone number');
            return;
        }
        for (const [index, child] of walkInChildren.entries()) {
            if (!child.name.trim()) {
                toast.error(`Please enter the name for child ${index + 1}`);
                return;
            }
            if (!child.birthdate) {
                toast.error(`Please enter the birthdate for child ${index + 1}`);
                return;
            }
            if (!isValidHolidayBirthdate(child.birthdate) || isFutureHolidayBirthdate(child.birthdate)) {
                toast.error(`Please enter a valid birthdate for child ${index + 1}`);
                return;
            }
            if (!child.school.trim() && !child.notInSchool) {
                toast.error(`Please enter the school name for child ${index + 1}`);
                return;
            }
            const computedAge = calculateAge(child.birthdate, undefined, 120);
            if (computedAge > 18) {
                toast.error(`Child ${index + 1} is older than 18 and is not eligible`);
                return;
            }
        }

        const input: HolidayRegistrationInput = {
            parentName: walkInParentName.trim(),
            phone: walkInPhone.trim(),
            city: walkInCity,
            housingStatus: walkInHousing,
            incomeRange: walkInIncome,
            timeSlot: walkInSlot,
            language: walkInLanguage,
            children: walkInChildren.map((c) => ({
                name: c.name.trim(),
                birthdate: c.birthdate,
                age: calculateAge(c.birthdate, undefined, 120),
                school: c.notInSchool ? HOLIDAY_NO_SCHOOL_VALUE : c.school.trim(),
            })),
        };

        const res = await addWalkInRegistration(input);
        if (res) {
            toast.success(`Registered Ticket #${res.ticketNumber} for ${res.parentName}`);
            setIsWalkInModalOpen(false);
            setWalkInParentName('');
            setWalkInPhone('');
            setWalkInChildren([{ name: '', birthdate: '', age: 0, school: '', notInSchool: false }]);
        } else {
            toast.error('Failed to add walk-in registration');
        }
    };

    // Edit-registration form state (prefilled when the modal opens)
    const [editModalReg, setEditModalReg] = useState<HolidayRegistration | null>(null);
    const [editParentName, setEditParentName] = useState('');
    const [editPhone, setEditPhone] = useState('');
    const [editCity, setEditCity] = useState('Mountain View');
    const [editHousing, setEditHousing] = useState<HolidayHousingStatus>('house_apartment');
    const [editIncome, setEditIncome] = useState<HolidayIncomeRange>('0_40k');
    const [editChildren, setEditChildren] = useState<
        Array<{ name: string; age: number | ''; birthdate: string; school: string }>
    >([{ name: '', age: '', birthdate: '', school: '' }]);

    const editSuspicion = useMemo(
        () => analyzeHolidayChildrenSuspicion(editChildren),
        [editChildren]
    );
    const walkInSuspicion = useMemo(
        () => analyzeHolidayChildrenSuspicion(walkInChildren),
        [walkInChildren]
    );
    const checkInSuspicion = useMemo(
        () => (checkInModalReg ? analyzeHolidayChildrenSuspicion(checkInModalReg.children) : null),
        [checkInModalReg]
    );

    const openEditModal = (reg: HolidayRegistration) => {
        if (reg.status !== 'registered') {
            toast.error('Only registrations waiting for check-in can be edited');
            return;
        }
        setEditModalReg(reg);
        setEditParentName(reg.parentName);
        setEditPhone(reg.phone);
        setEditCity(reg.city);
        setEditHousing(reg.housingStatus);
        setEditIncome(reg.incomeRange);
        setEditChildren(
            (reg.children || []).map((c) => ({
                name: c.name,
                age: resolveHolidayChildAge(c),
                birthdate: c.birthdate || '',
                school: c.school || '',
            }))
        );
    };

    const handleAddEditChild = () => {
        setEditChildren((prev) => [...prev, { name: '', age: '', birthdate: '', school: '' }]);
    };

    const handleRemoveEditChild = (idx: number) => {
        if (editChildren.length <= 1) return;
        setEditChildren((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleEditSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editModalReg) return;
        if (!editParentName.trim()) {
            toast.error('Please enter parent name');
            return;
        }
        const phoneDigits = normalizeHolidayPhoneDigits(editPhone);
        if (!phoneDigits || phoneDigits.length !== 10) {
            toast.error('Please enter a valid 10-digit phone number');
            return;
        }

        for (const [index, child] of editChildren.entries()) {
            if (!child.name.trim()) {
                toast.error(`Please enter the name for child ${index + 1}`);
                return;
            }
            if (child.birthdate) {
                if (!isValidHolidayBirthdate(child.birthdate) || isFutureHolidayBirthdate(child.birthdate)) {
                    toast.error(`Please enter a valid birthdate for child ${index + 1}`);
                    return;
                }
                const computedAge = calculateAge(child.birthdate, undefined, 120);
                if (computedAge > 18) {
                    toast.error(`Child ${index + 1} is older than 18 and is not eligible`);
                    return;
                }
            } else if (
                child.age === '' ||
                !Number.isInteger(child.age) ||
                child.age < 0 ||
                child.age > 18
            ) {
                toast.error(`Please enter a valid age (0–18) or birthdate for child ${index + 1}`);
                return;
            }
        }

        const input: HolidayRegistrationInput = {
            parentName: editParentName.trim(),
            phone: editPhone.trim(),
            city: editCity,
            housingStatus: editHousing,
            incomeRange: editIncome,
            timeSlot: editModalReg.timeSlot,
            language: editModalReg.language,
            children: editChildren.map((c) => ({
                name: c.name.trim(),
                birthdate: c.birthdate || undefined,
                age: c.birthdate ? calculateAge(c.birthdate, undefined, 120) : Number(c.age),
                school: c.school.trim() || undefined,
            })),
        };

        const res = await updateFamilyRegistration(editModalReg.id, input);
        if (res) {
            toast.success(`Updated Ticket #${res.ticketNumber} (${res.parentName})`);
            setEditModalReg(null);
        } else {
            toast.error('Failed to update registration');
        }
    };

    const handleExportCSV = () => {
        if (registrations.length === 0) {
            toast.error('No registrations to export');
            return;
        }

        const headers = [
            'Ticket #',
            'Parent / Guardian Name',
            'Phone',
            'City',
            'Housing Status',
            'Income Range',
            'Time Slot',
            '# of Infant (0-1)',
            '# of Toddler (1-4)',
            '# of child (5-12)',
            '# of Teen (13)',
            '# of Teen (14)',
            '# of Teen (15)',
            '# of Teen (16-18)',
            'Total Children',
            'Grocery Card',
            'Teen 14+ Cards',
            'Status',
            'Checked In At',
            'Checked In By',
            'Notes',
        ];

        const rows = registrations.map((r) => {
            const children = r.children || [];
            let infants = 0;
            let toddlers = 0;
            let childCount = 0;
            let t13 = 0;
            let t14 = 0;
            let t15 = 0;
            let t16_18 = 0;

            for (const c of children) {
                switch (resolveHolidayChildAgeGroup(c)) {
                    case 'infant':
                        infants++;
                        break;
                    case 'toddler':
                        toddlers++;
                        break;
                    case 'child':
                        childCount++;
                        break;
                    case 'teen_13':
                        t13++;
                        break;
                    case 'teen_14':
                        t14++;
                        break;
                    case 'teen_15':
                        t15++;
                        break;
                    case 'teen_16_18':
                        t16_18++;
                        break;
                }
            }

            const effectiveTeenCards =
                r.status === 'checked_in'
                    ? r.teenCards || 0
                    : Math.max(r.teenCards || 0, calculateRecommendedCards(children).teenCards);

            return [
                r.ticketNumber,
                `"${(r.parentName || '').replace(/"/g, '""')}"`,
                `"${r.phone || ''}"`,
                `"${r.city || ''}"`,
                `"${r.housingStatus || ''}"`,
                `"${r.incomeRange || ''}"`,
                `"${r.timeSlot || ''}"`,
                infants,
                toddlers,
                childCount,
                t13,
                t14,
                t15,
                t16_18,
                children.length,
                r.groceryCards || 0,
                effectiveTeenCards,
                r.status,
                r.checkedInAt ? new Date(r.checkedInAt).toLocaleString() : '',
                `"${(r.checkedInBy || '').replace(/"/g, '""')}"`,
                `"${(r.notes || '').replace(/"/g, '""')}"`,
            ].join(',');
        });

        const csvContent = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute(
            'download',
            `hopes_corner_holiday_toy_distribution_${todayIsoDate()}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Holiday distribution spreadsheet exported');
    };

    return (
        <div className="space-y-6">
            {/* Top Hub Banner */}
            <div className="relative overflow-hidden bg-emerald-950 rounded-2xl border border-emerald-800/40 shadow-sm">
                <div
                    className="absolute inset-0 bg-gradient-to-br from-emerald-900/50 via-emerald-950/0 to-slate-900/60 pointer-events-none"
                    aria-hidden="true"
                />
                <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5 px-5 sm:px-7 py-6">
                    <div className="max-w-xl space-y-1.5">
                        <div className="flex items-center gap-2 text-emerald-300/80">
                            <Gift className="w-3.5 h-3.5" />
                            <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
                                Holiday Toy &amp; Gift Distribution Program
                            </span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
                            Staff Event Management Hub
                        </h1>
                        <p className="text-sm text-emerald-100/60 leading-relaxed">
                            Manage parent check-ins, distribute grocery &amp; teen gift cards, and track toy inventory.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        <button
                            type="button"
                            onClick={() => setIsScanModalOpen(true)}
                            className="inline-flex items-center justify-center gap-2 bg-white hover:bg-emerald-50 text-emerald-950 text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors"
                            title="Scan guest ticket QR code with camera or barcode scanner"
                        >
                            <QrCode className="w-4 h-4" />
                            <span>Scan Ticket QR</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsWalkInModalOpen(true)}
                            className="inline-flex items-center justify-center gap-2 bg-emerald-400/15 hover:bg-emerald-400/25 text-emerald-100 border border-emerald-300/20 text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Add Walk-In</span>
                        </button>
                        <div className="hidden sm:block w-px h-6 bg-white/10 mx-1" aria-hidden="true" />
                        <button
                            type="button"
                            onClick={handleExportCSV}
                            className="inline-flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-emerald-100/80 hover:text-white border border-white/10 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
                            title="Download distribution spreadsheet matching reporting format"
                        >
                            <Download className="w-4 h-4" />
                            <span>Export CSV</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsShareModalOpen(true)}
                            className="inline-flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-emerald-100/80 hover:text-white border border-white/10 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
                            title="Share public sign-up link & QR code"
                        >
                            <Share2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Public Link</span>
                            <span className="sm:hidden">Share</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Live Stats Bar matching Image 2 breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        Registered Families
                    </span>
                    <div className="text-2xl font-black text-slate-900 mt-1">
                        {metrics.totalRegistrations}
                    </div>
                    <span className="text-xs text-emerald-600 font-semibold">
                        {metrics.checkedInCount} Checked In ({metrics.pendingCount} Pending)
                    </span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        Total Children
                    </span>
                    <div className="text-2xl font-black text-purple-900 mt-1">
                        {metrics.totalChildrenCount}
                    </div>
                    <span className="text-xs text-purple-600 font-semibold">
                        {metrics.teen14PlusCount} Teens (14–18)
                    </span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        Grocery Cards
                    </span>
                    <div className="text-2xl font-black text-emerald-900 mt-1">
                        {metrics.groceryCardsCount}
                    </div>
                    <span className="text-xs text-emerald-700 font-semibold">Allocated / Logged</span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        Teen 14+ Gift Cards
                    </span>
                    <div className="text-2xl font-black text-amber-900 mt-1">
                        {metrics.teenCardsCount}
                    </div>
                    <span className="text-xs text-amber-700 font-semibold">Allocated / Logged</span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm col-span-2 sm:col-span-4 lg:col-span-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Children Age Breakdown
                    </span>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1 text-center">
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Infant (0-1)</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.infantsCount}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Toddler (1-4)</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.toddlersCount}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Child (5-12)</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.childrenCount}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Teen 13</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.teen13Count}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Teen 14</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.teen14Count}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Teen 15</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.teen15Count}</span>
                        </div>
                        <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Teen 16-18</span>
                            <span className="font-bold text-xs text-slate-900">{metrics.teen16To18Count}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Time Slot Filter Pills */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        Time Slots (9:00 AM – 2:00 PM)
                    </span>
                    {selectedSlotFilter && (
                        <button
                            type="button"
                            onClick={() => setSelectedSlotFilter(null)}
                            className="text-emerald-700 hover:text-emerald-800 text-xs font-semibold lowercase"
                        >
                            clear slot filter
                        </button>
                    )}
                </div>
                <div className="flex items-center md:flex-wrap gap-2 overflow-x-auto md:overflow-visible pb-1 md:pb-0 scrollbar-thin">
                    <button
                        type="button"
                        onClick={() => setSelectedSlotFilter(null)}
                        className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${selectedSlotFilter === null
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                    >
                        All Slots ({metrics.totalRegistrations})
                    </button>
                    {HOLIDAY_TIME_SLOTS.map((s) => {
                        const count = slotCounts[s.id] || 0;
                        const isSelected = selectedSlotFilter === s.id;
                        const isFull = count >= MAX_PARENTS_PER_HOLIDAY_SLOT;

                        return (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => setSelectedSlotFilter(s.id)}
                                className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 border ${isSelected
                                    ? 'bg-emerald-800 text-white border-emerald-900 shadow-sm'
                                    : isFull
                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                            >
                                <span>{s.label}</span>
                                <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${isSelected
                                        ? 'bg-white/20 text-white'
                                        : isFull
                                            ? 'bg-rose-200 text-rose-900 font-extrabold'
                                            : 'bg-slate-200 text-slate-700'
                                        }`}
                                >
                                    {count}/{MAX_PARENTS_PER_HOLIDAY_SLOT}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Search & Filter Controls */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Search Input & Quick Scan Button */}
                <div className="flex items-center gap-2 w-full lg:max-w-md xl:max-w-lg min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                        <label htmlFor={searchInputId} className="sr-only">
                            Search by ticket number, parent, phone, child, or city
                        </label>
                        <input
                            id={searchInputId}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by ticket #, parent, phone, child, city..."
                            className="w-full min-h-10 pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Clear search"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsScanModalOpen(true)}
                        className="min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shadow-2xs shrink-0"
                        title="Scan Ticket QR code"
                    >
                        <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Scan QR</span>
                    </button>
                </div>

                {/* Status Tabs & Suspicious Entry Filter */}
                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-between sm:justify-end">
                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
                        {(['all', 'registered', 'checked_in'] as const).map((st) => (
                            <button
                                key={st}
                                type="button"
                                onClick={() => setStatusFilter(st)}
                                className={`min-h-9 px-3 py-1.5 rounded-md text-xs font-bold transition-all ${statusFilter === st
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                    }`}
                            >
                                {st === 'all' ? 'All' : st === 'registered' ? 'Registered / Waiting' : 'Checked In'}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        aria-pressed={flaggedOnly}
                        onClick={() => setFlaggedOnly((prev) => !prev)}
                        className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            flaggedOnly
                                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                : flaggedCount > 0
                                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Flagged ({flaggedCount})</span>
                    </button>
                </div>
            </div>

            {/* Registrations List / Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                {isLoading && !isLoaded ? (
                    <div className="py-12 text-center text-slate-400 text-sm animate-pulse">
                        Loading registrations...
                    </div>
                ) : filteredRegistrations.length === 0 ? (
                    <div className="py-16 text-center text-slate-500 space-y-2 px-4">
                        <Users className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="font-semibold text-sm">No registrations match your search / filter</p>
                        <p className="text-xs text-slate-400">Try changing the time slot, status, or search terms.</p>
                    </div>
                ) : (
                    <>
                        {/* Desktop & iPad Landscape Consolidated Table — 5 columns, zero horizontal scroll */}
                        <div className="hidden lg:block">
                            <table className="w-full table-fixed text-left text-sm">
                                <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                                    <tr>
                                        <th scope="col" className="py-3 px-4 w-44">Ticket &amp; Arrival</th>
                                        <th scope="col" className="py-3 px-4 w-52">Family &amp; Contact</th>
                                        <th scope="col" className="py-3 px-4">Children &amp; Notes</th>
                                        <th scope="col" className="py-3 px-3 w-28">Cards</th>
                                        <th scope="col" className="py-3 px-4 w-52 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredRegistrations.map((reg) => {
                                        const isCheckedIn = reg.status === 'checked_in';
                                        const children = reg.children || [];
                                        const suspicion = suspicionByRegId.get(reg.id);
                                        const displayTeenCards = isCheckedIn
                                            ? reg.teenCards
                                            : Math.max(reg.teenCards || 0, calculateRecommendedCards(children).teenCards);

                                        return (
                                            <tr
                                                key={reg.id}
                                                className={`align-top hover:bg-slate-50/80 transition-colors ${isCheckedIn ? 'bg-emerald-50/30' : ''}`}
                                            >
                                                {/* Col 1: Ticket #, Status & Time Slot */}
                                                <td className="py-3.5 px-4 space-y-1.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono font-black text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                                            #{reg.ticketNumber}
                                                        </span>
                                                        {isCheckedIn ? (
                                                            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold text-[11px] px-2 py-0.5 rounded-full border border-emerald-200">
                                                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                                                                <span>Checked In</span>
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 font-semibold text-[11px] px-2 py-0.5 rounded-full">
                                                                Registered
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md">
                                                        <Clock className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                                                        <span>{reg.timeSlot}</span>
                                                    </div>
                                                    {isCheckedIn && reg.checkedInAt && (
                                                        <div className="text-[10px] text-slate-500 leading-tight">
                                                            {new Date(reg.checkedInAt).toLocaleTimeString([], {
                                                                hour: 'numeric',
                                                                minute: '2-digit',
                                                            })}
                                                            {reg.checkedInBy ? ` · ${reg.checkedInBy}` : ''}
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Col 2: Parent Name, Phone & City */}
                                                <td className="py-3.5 px-4 space-y-1 min-w-0">
                                                    <div className="font-bold text-slate-900 leading-snug wrap-break-word">
                                                        {reg.parentName}
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-xs text-slate-700">
                                                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                        <a
                                                            href={`tel:${reg.phone}`}
                                                            className="hover:text-emerald-700 hover:underline"
                                                        >
                                                            {reg.phone}
                                                        </a>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                                                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                        <span className="wrap-break-word">{reg.city}</span>
                                                    </div>
                                                </td>

                                                {/* Col 3: Children Details, Suspicion Reasons & Notes */}
                                                <td className="py-3.5 px-4 text-xs min-w-0">
                                                    <div className="space-y-1.5">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {children.map((child, cIdx) => {
                                                                const isFlaggedChild = suspicion?.flaggedChildIndices.has(cIdx);
                                                                const childAge = resolveHolidayChildAge(child);
                                                                const schoolLabel = child.school
                                                                    ? formatHolidaySchoolLabel(child.school)
                                                                    : '';
                                                                return (
                                                                    <span
                                                                        key={child.id || cIdx}
                                                                        className={`inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-md font-medium text-[11px] border ${
                                                                            isFlaggedChild
                                                                                ? 'bg-amber-50 text-amber-950 border-amber-300'
                                                                                : 'bg-purple-50 text-purple-900 border-purple-200'
                                                                        }`}
                                                                        title={`${child.name} (Age ${childAge})${schoolLabel ? ` - ${schoolLabel}` : ''}`}
                                                                    >
                                                                        {isFlaggedChild && (
                                                                            <AlertTriangle
                                                                                className="w-3 h-3 text-amber-600 shrink-0"
                                                                                aria-hidden="true"
                                                                            />
                                                                        )}
                                                                        <span>{child.name}</span>
                                                                        <span
                                                                            className={`font-bold ${
                                                                                isFlaggedChild ? 'text-amber-700' : 'text-purple-600'
                                                                            }`}
                                                                        >
                                                                            ({childAge}y)
                                                                        </span>
                                                                        {schoolLabel && (
                                                                            <span
                                                                                className={`text-[10px] pl-1 border-l ${
                                                                                    isFlaggedChild
                                                                                        ? 'text-amber-800/90 border-amber-300'
                                                                                        : 'text-purple-700/80 border-purple-200'
                                                                                }`}
                                                                            >
                                                                                {schoolLabel}
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                        {suspicion?.isSuspicious && (
                                                            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] leading-snug text-amber-950 space-y-0.5 wrap-break-word">
                                                                {suspicion.reasons.map((reason, rIdx) => (
                                                                    <div key={rIdx} className="flex items-start gap-1.5">
                                                                        <AlertTriangle
                                                                            className="w-3 h-3 text-amber-600 shrink-0 mt-0.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span>{reason.message}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                        {reg.notes && (
                                                            <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-snug text-slate-700 wrap-break-word">
                                                                <span className="font-semibold text-slate-500">Note: </span>
                                                                {reg.notes}
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Col 4: Cards */}
                                                <td className="py-3.5 px-3 text-xs">
                                                    <div className="flex flex-col items-start gap-1">
                                                        <span className="inline-block bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                                            {reg.groceryCards} Grocery
                                                        </span>
                                                        {displayTeenCards > 0 && (
                                                            <span className="inline-block bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                                                {displayTeenCards} Teen
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Col 5: Consolidated Actions */}
                                                <td className="py-3.5 px-4 text-right">
                                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShopperQRModalReg(reg)}
                                                            className="min-h-9 inline-flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs active:scale-95"
                                                            title="Volunteer Shopper QR Code (Non-PII)"
                                                        >
                                                            <ShoppingBag className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                                                            <span>Shopper QR</span>
                                                        </button>
                                                        {isCheckedIn ? (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openCheckInModal(reg)}
                                                                    aria-label={`Edit cards or notes for Ticket #${reg.ticketNumber}`}
                                                                    className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-600 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                                                    title="Edit cards or notes"
                                                                >
                                                                    <Edit3 className="w-4 h-4" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleUndoCheckIn(reg)}
                                                                    aria-label={`Undo check-in for Ticket #${reg.ticketNumber}`}
                                                                    className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                                                                    title="Undo Check-In"
                                                                >
                                                                    <RotateCcw className="w-4 h-4" />
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditModal(reg)}
                                                                    aria-label={`Edit registration for Ticket #${reg.ticketNumber}`}
                                                                    className="min-h-9 min-w-9 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-600 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                                                    title="Edit registration (add or remove children)"
                                                                >
                                                                    <Edit3 className="w-4 h-4" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openCheckInModal(reg)}
                                                                    className="min-h-9 inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition-all active:scale-95"
                                                                >
                                                                    <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                                                    <span>Check In</span>
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* First-Class iPad (2-col grid) & Mobile (1-col stack) Touch Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 bg-slate-50/60 lg:hidden">
                            {filteredRegistrations.map((reg) => {
                                const isCheckedIn = reg.status === 'checked_in';
                                const children = reg.children || [];
                                const suspicion = suspicionByRegId.get(reg.id);
                                const displayTeenCards = isCheckedIn
                                    ? reg.teenCards
                                    : Math.max(reg.teenCards || 0, calculateRecommendedCards(children).teenCards);

                                return (
                                    <div
                                        key={reg.id}
                                        data-testid={`mobile-reg-card-${reg.ticketNumber}`}
                                        className={`flex flex-col justify-between rounded-2xl border p-4 space-y-3 shadow-2xs transition-colors ${
                                            isCheckedIn
                                                ? 'bg-emerald-50/40 border-emerald-200/80'
                                                : suspicion?.isSuspicious
                                                    ? 'bg-white border-amber-300'
                                                    : 'bg-white border-slate-200'
                                        }`}
                                    >
                                        <div className="space-y-3">
                                            {/* Card Header: Ticket #, Parent Name & Status */}
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-start gap-2.5 min-w-0">
                                                    <span className="font-mono font-black text-base text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 shrink-0">
                                                        #{reg.ticketNumber}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-slate-900 text-sm sm:text-base leading-snug wrap-break-word">
                                                            {reg.parentName}
                                                        </div>
                                                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mt-0.5">
                                                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                            <span>{reg.timeSlot}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    {isCheckedIn ? (
                                                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold text-[11px] px-2.5 py-1 rounded-full border border-emerald-200">
                                                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                                                            <span>Checked In</span>
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 font-semibold text-[11px] px-2.5 py-1 rounded-full">
                                                            Registered
                                                        </span>
                                                    )}
                                                    {isCheckedIn && reg.checkedInAt && (
                                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                                            {new Date(reg.checkedInAt).toLocaleTimeString([], {
                                                                hour: 'numeric',
                                                                minute: '2-digit',
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Contact & Location Strip */}
                                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                                                <a
                                                    href={`tel:${reg.phone}`}
                                                    className="min-h-7 inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-emerald-700 underline decoration-slate-300"
                                                >
                                                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                    <span>{reg.phone}</span>
                                                </a>
                                                <div className="inline-flex items-center gap-1 text-slate-600 min-w-0">
                                                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                    <span className="wrap-break-word">{reg.city}</span>
                                                </div>
                                            </div>

                                            {/* Children, Inline School Labels & Gift Card Summary */}
                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                                        Children ({children.length})
                                                    </span>
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                                            {reg.groceryCards} Grocery
                                                        </span>
                                                        {displayTeenCards > 0 && (
                                                            <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                                                                {displayTeenCards} Teen
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {children.map((child, cIdx) => {
                                                        const isFlaggedChild = suspicion?.flaggedChildIndices.has(cIdx);
                                                        const childAge = resolveHolidayChildAge(child);
                                                        const schoolLabel = child.school
                                                            ? formatHolidaySchoolLabel(child.school)
                                                            : '';
                                                        return (
                                                            <span
                                                                key={child.id || cIdx}
                                                                className={`inline-flex flex-wrap items-center gap-1 px-2.5 py-1 rounded-lg font-medium text-xs border ${
                                                                    isFlaggedChild
                                                                        ? 'bg-amber-50 text-amber-950 border-amber-300'
                                                                        : 'bg-purple-50 text-purple-900 border-purple-200'
                                                                }`}
                                                                title={`${child.name} (Age ${childAge})${schoolLabel ? ` - ${schoolLabel}` : ''}`}
                                                            >
                                                                {isFlaggedChild && (
                                                                    <AlertTriangle
                                                                        className="w-3.5 h-3.5 text-amber-600 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                )}
                                                                <span>{child.name}</span>
                                                                <span
                                                                    className={`font-bold ${
                                                                        isFlaggedChild ? 'text-amber-700' : 'text-purple-600'
                                                                    }`}
                                                                >
                                                                    ({childAge}y)
                                                                </span>
                                                                {schoolLabel && (
                                                                    <span
                                                                        className={`text-[11px] pl-1 border-l ${
                                                                            isFlaggedChild
                                                                                ? 'text-amber-800/90 border-amber-300'
                                                                                : 'text-purple-700/80 border-purple-200'
                                                                        }`}
                                                                    >
                                                                        {schoolLabel}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                                {suspicion?.isSuspicious && (
                                                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs leading-snug text-amber-950 space-y-1 wrap-break-word">
                                                        {suspicion.reasons.map((reason, rIdx) => (
                                                            <div key={rIdx} className="flex items-start gap-1.5">
                                                                <AlertTriangle
                                                                    className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>{reason.message}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                                {reg.notes && (
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-snug text-slate-700 wrap-break-word">
                                                        <span className="font-semibold text-slate-500">Note: </span>
                                                        {reg.notes}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Touch-Friendly Action Bar (44px min-height targets) */}
                                        <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                                            <button
                                                type="button"
                                                onClick={() => setShopperQRModalReg(reg)}
                                                className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-3 py-2.5 rounded-xl text-xs font-bold transition-all shadow-2xs active:scale-95"
                                                title="View Volunteer Shopper QR Code (Non-PII)"
                                            >
                                                <ShoppingBag className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                                                <span>Shopper QR</span>
                                            </button>

                                            {isCheckedIn ? (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openCheckInModal(reg)}
                                                        aria-label={`Edit cards or notes for Ticket #${reg.ticketNumber}`}
                                                        className="min-h-11 min-w-11 inline-flex items-center justify-center p-2.5 rounded-xl text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors"
                                                        title="Edit cards or notes"
                                                    >
                                                        <Edit3 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleUndoCheckIn(reg)}
                                                        aria-label={`Undo check-in for Ticket #${reg.ticketNumber}`}
                                                        className="min-h-11 min-w-11 inline-flex items-center justify-center p-2.5 rounded-xl text-rose-600 border border-rose-200 hover:bg-rose-50 transition-colors"
                                                        title="Undo Check-In"
                                                    >
                                                        <RotateCcw className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex flex-1 items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(reg)}
                                                        aria-label={`Edit registration for Ticket #${reg.ticketNumber}`}
                                                        className="min-h-11 min-w-11 inline-flex items-center justify-center p-2.5 rounded-xl text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors"
                                                        title="Edit registration (add or remove children)"
                                                    >
                                                        <Edit3 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openCheckInModal(reg)}
                                                        className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-2.5 rounded-xl shadow-sm transition-all active:scale-95"
                                                    >
                                                        <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                                                        <span>Check In</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>

            {/* Check-In Modal Dialog */}
            {checkInModalReg && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-150">
                        <div className="bg-emerald-800 text-white p-6 flex items-center justify-between">
                            <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                                    Event Day Check-In
                                </div>
                                <h2 className="text-xl font-black mt-0.5">
                                    Ticket #{checkInModalReg.ticketNumber} – {checkInModalReg.parentName}
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setCheckInModalReg(null)}
                                className="text-emerald-200 hover:text-white p-1 rounded-lg"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            {/* Children Summary */}
                            <div className="space-y-2">
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                                    Registered Children ({checkInModalReg.children?.length || 0})
                                </span>
                                {checkInSuspicion?.isSuspicious && (
                                    <div
                                        role="status"
                                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
                                    >
                                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                                            <span>Possible birthdate / age issue (review only)</span>
                                        </div>
                                        <ul className="list-disc pl-5 space-y-0.5 text-[11px] leading-snug text-amber-900">
                                            {checkInSuspicion.reasons.map((reason, rIdx) => (
                                                <li key={rIdx}>{reason.message}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-40 overflow-y-auto bg-slate-50">
                                    {checkInModalReg.children?.map((c, i) => {
                                        const resolvedAge = resolveHolidayChildAge(c);
                                        const resolvedAgeGroup = resolveHolidayChildAgeGroup(c);
                                        return (
                                            <div key={c.id || i} className="p-2.5 flex items-center justify-between text-xs">
                                                <div>
                                                    <span className="font-bold text-slate-800">{c.name}</span>
                                                    {c.school && <span className="text-[10px] text-slate-500 block">{formatHolidaySchoolLabel(c.school)}</span>}
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full text-[10px]">
                                                        {formatAgeGroupLabel(resolvedAgeGroup)}
                                                    </span>
                                                    <span className="text-slate-600 font-semibold">Age {resolvedAge}</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Card Distribution Controls */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label htmlFor={checkinGroceryCardsId} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                                        Grocery Cards
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            id={checkinGroceryCardsId}
                                            type="number"
                                            min={0}
                                            max={10}
                                            value={checkInGroceryCards}
                                            onChange={(e) => setCheckInGroceryCards(parseInt(e.target.value, 10) || 0)}
                                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-center font-bold text-base text-slate-900 focus:ring-2 focus:ring-emerald-500"
                                        />
                                    </div>
                                    <span className="text-[10px] text-slate-500">1 per family</span>
                                </div>

                                <div className="space-y-1.5">
                                    <label htmlFor={checkinTeenCardsId} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                                        Teen 14+ Cards
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            id={checkinTeenCardsId}
                                            type="number"
                                            min={0}
                                            max={10}
                                            value={checkInTeenCards}
                                            onChange={(e) => setCheckInTeenCards(parseInt(e.target.value, 10) || 0)}
                                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-center font-bold text-base text-slate-900 focus:ring-2 focus:ring-emerald-500"
                                        />
                                    </div>
                                    <span className="text-[10px] text-slate-500">1 per teen (ages 14-18)</span>
                                </div>
                            </div>

                            {/* Event Day Notes */}
                            <div className="space-y-1.5">
                                <label htmlFor={checkinNotesId} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                                    Event Day Notes / Card Serial Numbers
                                </label>
                                <textarea
                                    id={checkinNotesId}
                                    rows={3}
                                    value={checkInNotes}
                                    onChange={(e) => setCheckInNotes(e.target.value)}
                                    placeholder="Enter notes, gift card numbers, jacket pickup, or proxy details..."
                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            {/* Dialog Actions */}
                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setCheckInModalReg(null)}
                                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmCheckIn}
                                    className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2"
                                >
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Complete Check-In</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Walk-In Registration Modal */}
            {isWalkInModalOpen && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-150">
                        <div className="bg-emerald-900 text-white p-6 flex items-center justify-between">
                            <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                                    In-Person Walk-In
                                </div>
                                <h2 className="text-xl font-black mt-0.5">Register Family On-Site</h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsWalkInModalOpen(false)}
                                className="text-emerald-200 hover:text-white p-1 rounded-lg"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleWalkInSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={walkinParentNameId} className="block text-xs font-bold uppercase text-slate-600">
                                        Parent Name *
                                    </label>
                                    <input
                                        id={walkinParentNameId}
                                        type="text"
                                        required
                                        value={walkInParentName}
                                        onChange={(e) => setWalkInParentName(e.target.value)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={walkinPhoneId} className="block text-xs font-bold uppercase text-slate-600">
                                        Phone *
                                    </label>
                                    <input
                                        id={walkinPhoneId}
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={20}
                                        required
                                        value={walkInPhone}
                                        onChange={(e) => setWalkInPhone(formatHolidayPhone(e.target.value))}
                                        placeholder="e.g. (650) 555-0123"
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={walkinCityId} className="block text-xs font-bold uppercase text-slate-600">City</label>
                                    <select
                                        id={walkinCityId}
                                        value={walkInCity}
                                        onChange={(e) => setWalkInCity(e.target.value)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        {HOLIDAY_CITIES.map((c) => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={walkinHousingId} className="block text-xs font-bold uppercase text-slate-600">Housing</label>
                                    <select
                                        id={walkinHousingId}
                                        value={walkInHousing}
                                        onChange={(e) => setWalkInHousing(e.target.value as HolidayHousingStatus)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        <option value="house_apartment">House / Apartment</option>
                                        <option value="vehicle_rv_camper">Vehicle / RV / Camper</option>
                                        <option value="temp_shelter_motel">Temp Shelter / Motel</option>
                                        <option value="outside">Outside / Unhoused</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={walkinIncomeId} className="block text-xs font-bold uppercase text-slate-600">Income</label>
                                    <select
                                        id={walkinIncomeId}
                                        value={walkInIncome}
                                        onChange={(e) => setWalkInIncome(e.target.value as HolidayIncomeRange)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        <option value="0_40k">$0 - $40,000</option>
                                        <option value="41_65k">$41,000 - $65,000</option>
                                        <option value="66_90k">$66,000 - $90,000</option>
                                        <option value="over_90k">Over $90,000</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={walkinTimeSlotId} className="block text-xs font-bold uppercase text-slate-600">Time Slot</label>
                                    <select
                                        id={walkinTimeSlotId}
                                        value={walkInSlot}
                                        onChange={(e) => setWalkInSlot(e.target.value)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        {HOLIDAY_TIME_SLOTS.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={walkinLanguageId} className="block text-xs font-bold uppercase text-slate-600">Language</label>
                                    <select
                                        id={walkinLanguageId}
                                        value={walkInLanguage}
                                        onChange={(e) => setWalkInLanguage(e.target.value as HolidayLanguage)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        <option value="en">English</option>
                                        <option value="es">Español</option>
                                        <option value="zh">中文 (Mandarin)</option>
                                    </select>
                                </div>
                            </div>

                            {/* Children */}
                            <div className="space-y-2 pt-2 border-t border-slate-100">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase text-slate-700">Children</span>
                                    <button
                                        type="button"
                                        onClick={handleAddWalkInChild}
                                        className="text-xs font-bold text-emerald-700 hover:text-emerald-800"
                                    >
                                        + Add Child
                                    </button>
                                </div>
                                {walkInChildren.map((c, i) => (
                                    <div key={i} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                Child {i + 1}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
                                                    {isValidHolidayBirthdate(c.birthdate)
                                                        ? `Age ${calculateAge(c.birthdate, undefined, 120)}`
                                                        : 'Age —'}
                                                </span>
                                                {walkInChildren.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveWalkInChild(i)}
                                                        className="text-slate-400 hover:text-rose-600 p-1"
                                                        title="Remove child"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <input
                                                type="text"
                                                placeholder="Child Name"
                                                required
                                                value={c.name}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setWalkInChildren((prev) => {
                                                        const n = [...prev];
                                                        n[i] = { ...n[i], name: val };
                                                        return n;
                                                    });
                                                }}
                                                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                                            />
                                            <input
                                                type="date"
                                                title="Birthdate"
                                                aria-label={`Child ${i + 1} birthdate`}
                                                required
                                                max={todayIsoDate()}
                                                value={c.birthdate}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setWalkInChildren((prev) => {
                                                        const n = [...prev];
                                                        n[i] = {
                                                            ...n[i],
                                                            birthdate: val,
                                                            age: isValidHolidayBirthdate(val)
                                                                ? calculateAge(val, undefined, 120)
                                                                : 0,
                                                        };
                                                        return n;
                                                    });
                                                }}
                                                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                                            />
                                            <div className="sm:col-span-2 space-y-1">
                                                <input
                                                    type="text"
                                                    placeholder="School Name"
                                                    required={!c.notInSchool}
                                                    disabled={c.notInSchool}
                                                    value={c.notInSchool ? '' : c.school}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setWalkInChildren((prev) => {
                                                            const n = [...prev];
                                                            n[i] = { ...n[i], school: val };
                                                            return n;
                                                        });
                                                    }}
                                                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                                                />
                                                <label className="flex items-center gap-2 text-[11px] text-slate-600">
                                                    <input
                                                        type="checkbox"
                                                        checked={c.notInSchool}
                                                        onChange={(e) => {
                                                            const checked = e.target.checked;
                                                            setWalkInChildren((prev) => {
                                                                const n = [...prev];
                                                                n[i] = {
                                                                    ...n[i],
                                                                    notInSchool: checked,
                                                                    school: checked ? HOLIDAY_NO_SCHOOL_VALUE : '',
                                                                };
                                                                return n;
                                                            });
                                                        }}
                                                        className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                                                    />
                                                    Not in school yet
                                                </label>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                                {walkInSuspicion.isSuspicious && (
                                    <div
                                        role="status"
                                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
                                    >
                                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                                            <span>Possible birthdate / age issue (review only — will not block saving)</span>
                                        </div>
                                        <ul className="list-disc pl-5 space-y-0.5 text-[11px] leading-snug text-amber-900">
                                            {walkInSuspicion.reasons.map((reason, rIdx) => (
                                                <li key={rIdx}>{reason.message}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsWalkInModalOpen(false)}
                                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md"
                                >
                                    Save Walk-In
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Edit Registration Modal */}
            {editModalReg && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-150">
                        <div className="bg-emerald-900 text-white p-6 flex items-center justify-between">
                            <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                                    Edit Registration
                                </div>
                                <h2 className="text-xl font-black mt-0.5">
                                    Ticket #{editModalReg.ticketNumber} – {editModalReg.timeSlot}
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setEditModalReg(null)}
                                className="text-emerald-200 hover:text-white p-1 rounded-lg"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleEditSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={editParentNameId} className="block text-xs font-bold uppercase text-slate-600">
                                        Parent Name *
                                    </label>
                                    <input
                                        id={editParentNameId}
                                        type="text"
                                        required
                                        value={editParentName}
                                        onChange={(e) => setEditParentName(e.target.value)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={editPhoneId} className="block text-xs font-bold uppercase text-slate-600">
                                        Phone *
                                    </label>
                                    <input
                                        id={editPhoneId}
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={20}
                                        required
                                        value={editPhone}
                                        onChange={(e) => setEditPhone(formatHolidayPhone(e.target.value))}
                                        placeholder="e.g. (650) 555-0123"
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={editCityId} className="block text-xs font-bold uppercase text-slate-600">City</label>
                                    <select
                                        id={editCityId}
                                        value={HOLIDAY_CITIES.includes(editCity as (typeof HOLIDAY_CITIES)[number]) ? editCity : 'Other'}
                                        onChange={(e) => setEditCity(e.target.value)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        {HOLIDAY_CITIES.map((c) => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor={editHousingId} className="block text-xs font-bold uppercase text-slate-600">Housing</label>
                                    <select
                                        id={editHousingId}
                                        value={editHousing}
                                        onChange={(e) => setEditHousing(e.target.value as HolidayHousingStatus)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        <option value="house_apartment">House / Apartment</option>
                                        <option value="vehicle_rv_camper">Vehicle / RV / Camper</option>
                                        <option value="temp_shelter_motel">Temp Shelter / Motel</option>
                                        <option value="outside">Outside / Unhoused</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor={editIncomeId} className="block text-xs font-bold uppercase text-slate-600">Income</label>
                                    <select
                                        id={editIncomeId}
                                        value={editIncome}
                                        onChange={(e) => setEditIncome(e.target.value as HolidayIncomeRange)}
                                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                                    >
                                        <option value="0_40k">$0 - $40,000</option>
                                        <option value="41_65k">$41,000 - $65,000</option>
                                        <option value="66_90k">$66,000 - $90,000</option>
                                        <option value="over_90k">Over $90,000</option>
                                    </select>
                                </div>
                            </div>

                            {/* Children */}
                            <div className="space-y-2 pt-2 border-t border-slate-100">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase text-slate-700">Children</span>
                                    <button
                                        type="button"
                                        onClick={handleAddEditChild}
                                        className="text-xs font-bold text-emerald-700 hover:text-emerald-800"
                                    >
                                        + Add Child
                                    </button>
                                </div>
                                {editChildren.map((c, i) => {
                                    const hasBirthdate = isValidHolidayBirthdate(c.birthdate);
                                    const displayedAge = hasBirthdate
                                        ? calculateAge(c.birthdate, undefined, 120)
                                        : c.age;
                                    return (
                                        <div key={i} className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                placeholder="Child Name"
                                                required
                                                value={c.name}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setEditChildren((prev) =>
                                                        prev.map((item, idx) =>
                                                            idx === i ? { ...item, name: val } : item
                                                        )
                                                    );
                                                }}
                                                className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                                            />
                                            <input
                                                type="number"
                                                placeholder="Age"
                                                min={0}
                                                max={18}
                                                required={!hasBirthdate}
                                                readOnly={hasBirthdate}
                                                tabIndex={hasBirthdate ? -1 : undefined}
                                                title={
                                                    hasBirthdate
                                                        ? 'Calculated automatically from birthdate'
                                                        : 'Child age (0–18)'
                                                }
                                                value={displayedAge}
                                                onChange={(e) => {
                                                    if (hasBirthdate) return;
                                                    const raw = e.target.value;
                                                    const parsed = raw === '' ? '' : parseInt(raw, 10);
                                                    setEditChildren((prev) =>
                                                        prev.map((item, idx) =>
                                                            idx === i
                                                                ? {
                                                                      ...item,
                                                                      age:
                                                                          parsed === '' || Number.isNaN(parsed)
                                                                              ? ''
                                                                              : parsed,
                                                                  }
                                                                : item
                                                        )
                                                    );
                                                }}
                                                className={`w-16 border rounded-lg px-2 py-1.5 text-xs text-center ${
                                                    hasBirthdate
                                                        ? 'border-slate-200 bg-slate-100 font-semibold text-slate-700 select-none cursor-not-allowed'
                                                        : 'border-slate-300 text-slate-900'
                                                }`}
                                            />
                                            <input
                                                type="date"
                                                title="Birthdate"
                                                aria-label={`Child ${i + 1} birthdate`}
                                                max={todayIsoDate()}
                                                value={c.birthdate}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setEditChildren((prev) =>
                                                        prev.map((item, idx) =>
                                                            idx === i
                                                                ? {
                                                                      ...item,
                                                                      birthdate: val,
                                                                      age: isValidHolidayBirthdate(val)
                                                                          ? calculateAge(val, undefined, 120)
                                                                          : '',
                                                                  }
                                                                : item
                                                        )
                                                    );
                                                }}
                                                className={`border rounded-lg px-2 py-1.5 text-xs text-slate-900 ${
                                                    editSuspicion.flaggedChildIndices.has(i)
                                                        ? 'border-amber-400 bg-amber-50/60'
                                                        : 'border-slate-300'
                                                }`}
                                            />
                                            {editChildren.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveEditChild(i)}
                                                    className="text-slate-400 hover:text-rose-600 p-1"
                                                    title="Remove child"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                                {editSuspicion.isSuspicious && (
                                    <div
                                        role="status"
                                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
                                    >
                                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                                            <span>Possible birthdate / age issue (review only — will not block saving)</span>
                                        </div>
                                        <ul className="list-disc pl-5 space-y-0.5 text-[11px] leading-snug text-amber-900">
                                            {editSuspicion.reasons.map((reason, rIdx) => (
                                                <li key={rIdx}>{reason.message}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <p className="text-[11px] text-slate-500">
                                    Ticket #{editModalReg.ticketNumber} and the arrival time stay the same. Gift cards update automatically.
                                </p>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setEditModalReg(null)}
                                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md"
                                >
                                    Save Changes
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Share Public Form Modal */}
            {isShareModalOpen && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 text-center space-y-4 border border-slate-200 animate-in fade-in zoom-in duration-150">
                        <div className="inline-flex p-3 bg-emerald-50 text-emerald-700 rounded-2xl">
                            <QrCode className="w-8 h-8" />
                        </div>
                        <h2 className="text-xl font-bold text-slate-900">Public Registration Link</h2>
                        <p className="text-xs text-slate-600 leading-relaxed">
                            Share this link with parents or print it out. The registration form is available in English, Spanish, and Mandarin.
                        </p>
                        <div className="bg-slate-100 p-3 rounded-xl font-mono text-xs text-slate-800 break-all select-all border border-slate-200">
                            {typeof window !== 'undefined' ? `${window.location.origin}/holiday` : '/holiday'}
                        </div>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    if (typeof window !== 'undefined') {
                                        navigator.clipboard.writeText(`${window.location.origin}/holiday`);
                                        toast.success('Registration link copied to clipboard!');
                                    }
                                }}
                                className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold py-2.5 rounded-xl transition-all"
                            >
                                Copy Link
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsShareModalOpen(false)}
                                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Holiday Ticket QR Scanner Modal */}
            <HolidayQRScannerModal
                isOpen={isScanModalOpen}
                onClose={() => setIsScanModalOpen(false)}
                onSelectRegistration={openCheckInModal}
                onFastCheckIn={handleFastCheckIn}
            />

            {/* Volunteer Shopper QR Modal */}
            <HolidayShopperQRModal
                isOpen={Boolean(shopperQRModalReg)}
                onClose={() => setShopperQRModalReg(null)}
                registration={shopperQRModalReg}
            />
        </div>
    );
}
