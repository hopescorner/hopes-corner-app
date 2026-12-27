'use client';

import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Minus,
    Plus,
    QrCode,
    RotateCcw,
    Ticket,
    X,
} from 'lucide-react';
import {
    HolidayCardNumbers,
    HolidayCheckInDetails,
    HolidayCheckInResult,
    HolidayHousingStatus,
    HolidayIncomeRange,
    HolidayLanguage,
    HolidayRegistration,
    HolidayRegistrationInput,
} from '@/types/holiday';
import {
    HOLIDAY_CITIES,
    HOLIDAY_NO_SCHOOL_VALUE,
    HOLIDAY_TIME_SLOTS,
    HOLIDAY_WAITLIST_TIME_SLOT,
    MAX_PARENTS_PER_HOLIDAY_SLOT,
    getNextAvailableHolidaySlot,
} from '@/lib/holiday/constants';
import {
    calculateAge,
    calculateRecommendedCards,
    formatAgeGroupLabel,
    isFutureHolidayBirthdate,
    isValidHolidayBirthdate,
    resolveHolidayChildAge,
    resolveHolidayChildAgeGroup,
} from '@/lib/holiday/ageGroups';
import { MAX_HOLIDAY_CARD_COUNT, MAX_HOLIDAY_NOTES_LENGTH, isValidHolidayCardCount } from '@/lib/holiday/validation';
import { formatHolidayPhone, normalizeHolidayPhoneDigits } from '@/lib/holiday/phone';
import { normalizeHolidayChildName } from '@/lib/holiday/childName';
import { formatHolidaySchoolLabel } from '@/lib/holiday/display';
import { analyzeHolidayChildrenSuspicion } from '@/lib/holiday/suspiciousEntries';
import { todayPacificDateString } from '@/lib/utils/date';
import toast from 'react-hot-toast';
import { DuplicateHolidayCardError } from '@/stores/useHolidayStore';
import { cardNumberError, holidayAllocationDate, holidayToyCount } from '@/lib/holiday/distribution';
import { CardNumberFields, compactNumbers, loadCardRecords } from './HolidayGiftCards';

interface WalkInChildFormState {
    id: string;
    name: string;
    birthdate: string;
    age: number;
    school: string;
    notInSchool: boolean;
    gender: string;
}

interface EditChildFormState {
    id: string;
    name: string;
    age: number | '';
    birthdate: string;
    school: string;
    gender: string;
}

const HOLIDAY_CHILD_GENDER_OPTIONS = [
    { value: 'girl', label: 'Girl' },
    { value: 'boy', label: 'Boy' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
] as const;

function nextLocalId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyWalkInChild(id = nextLocalId()): WalkInChildFormState {
    return { id, name: '', birthdate: '', age: 0, school: '', notInSchool: false, gender: '' };
}

interface WalkInChildRowProps {
    child: WalkInChildFormState;
    index: number;
    canRemove: boolean;
    maxBirthdate: string;
    onNameChange: (index: number, value: string) => void;
    onBirthdateChange: (index: number, value: string) => void;
    onSchoolChange: (index: number, value: string) => void;
    onNotInSchoolChange: (index: number, checked: boolean) => void;
    onGenderChange: (index: number, value: string) => void;
    onRemove: (index: number) => void;
}

const WalkInChildRow = memo(function WalkInChildRow({
    child,
    index,
    canRemove,
    maxBirthdate,
    onNameChange,
    onBirthdateChange,
    onSchoolChange,
    onNotInSchoolChange,
    onGenderChange,
    onRemove,
}: WalkInChildRowProps) {
    const validBirthdate = isValidHolidayBirthdate(child.birthdate);
    const displayedAge = validBirthdate ? calculateAge(child.birthdate, undefined, 120) : null;

    return (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Child {index + 1}
                </span>
                <div className="flex items-center gap-2">
                    <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
                        {displayedAge !== null ? `Age ${displayedAge}` : 'Age —'}
                    </span>
                    {canRemove && (
                        <button
                            type="button"
                            onClick={() => onRemove(index)}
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
                    value={child.name}
                    onChange={(e) => onNameChange(index, e.target.value)}
                    onBlur={() => onNameChange(index, normalizeHolidayChildName(child.name))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[16px] text-slate-900"
                />
                <input
                    type="date"
                    title="Birthdate"
                    aria-label={`Child ${index + 1} birthdate`}
                    required
                    max={maxBirthdate}
                    value={child.birthdate}
                    onChange={(e) => onBirthdateChange(index, e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[16px] text-slate-900"
                />
                <div className="sm:col-span-2 space-y-1">
                    <input
                        type="text"
                        placeholder="School Name"
                        required={!child.notInSchool}
                        disabled={child.notInSchool}
                        value={child.notInSchool ? '' : child.school}
                        onChange={(e) => onSchoolChange(index, e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[16px] text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <label className="flex items-center gap-2 text-[11px] text-slate-600">
                        <input
                            type="checkbox"
                            checked={child.notInSchool}
                            onChange={(e) => onNotInSchoolChange(index, e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        Not in school yet
                    </label>
                </div>
                <select
                    aria-label={`Child ${index + 1} gender`}
                    value={child.gender}
                    onChange={(e) => onGenderChange(index, e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[16px] text-slate-900"
                >
                    <option value="">Select gender</option>
                    {HOLIDAY_CHILD_GENDER_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                    {child.gender &&
                        !HOLIDAY_CHILD_GENDER_OPTIONS.some((option) => option.value === child.gender) && (
                            <option value={child.gender}>{child.gender}</option>
                        )}
                </select>
            </div>
        </div>
    );
});

export interface HolidayCheckInModalProps {
    registration: HolidayRegistration;
    onShowShopperQR: (registration: HolidayRegistration) => void;
    onClose: () => void;
    onCheckIn: (
        id: string,
        data: HolidayCheckInDetails
    ) => Promise<HolidayCheckInResult | false>;
    onUndoCheckIn?: (registration: HolidayRegistration) => Promise<boolean>;
}

type CheckoutCardTone = 'neutral' | 'info' | 'remaining' | 'done' | 'over';

const CHECKOUT_TONE_STYLES: Record<CheckoutCardTone, {
    tile: string;
    badge: string;
    bar: string;
    input: string;
    caption: string;
}> = {
    neutral: {
        tile: 'border-slate-200 bg-slate-50',
        badge: 'bg-slate-200 text-slate-700',
        bar: 'bg-slate-300',
        input: 'border-slate-300 bg-slate-50 text-slate-900',
        caption: 'text-slate-500',
    },
    info: {
        tile: 'border-sky-200 bg-sky-50',
        badge: 'bg-sky-100 text-sky-900',
        bar: 'bg-sky-500',
        input: 'border-sky-300 bg-sky-50 text-slate-900',
        caption: 'text-sky-800',
    },
    remaining: {
        tile: 'border-sky-200 bg-sky-50/70',
        badge: 'bg-sky-600 text-white',
        bar: 'bg-sky-500',
        input: 'border-slate-300 bg-slate-50 text-slate-900',
        caption: 'text-sky-800 font-semibold',
    },
    done: {
        tile: 'border-emerald-300 bg-emerald-50',
        badge: 'bg-emerald-700 text-white',
        bar: 'bg-emerald-600',
        input: 'border-emerald-400 bg-emerald-50 text-emerald-950',
        caption: 'text-emerald-800 font-semibold',
    },
    over: {
        tile: 'border-rose-300 bg-rose-50',
        badge: 'bg-rose-700 text-white',
        bar: 'bg-rose-600',
        input: 'border-rose-400 bg-rose-50 text-rose-950',
        caption: 'text-rose-800 font-semibold',
    },
};

function getCheckoutCardStatus(
    recorded: number,
    eligible: number,
    isWaitlist: boolean,
    kind: 'grocery' | 'teen'
): { tone: CheckoutCardTone; badge: string; caption: string } {
    if (isWaitlist) {
        return recorded === 0
            ? { tone: 'neutral', badge: 'Not guaranteed', caption: 'Not guaranteed for waitlist' }
            : { tone: 'info', badge: `${recorded} recorded`, caption: 'Waitlist override' };
    }
    if (eligible === 0 && recorded === 0) {
        return {
            tone: 'neutral',
            badge: 'Not eligible',
            caption: kind === 'teen' ? 'No eligible teens (ages 13–18)' : 'Not eligible',
        };
    }
    if (recorded < eligible) {
        const left = eligible - recorded;
        return { tone: 'remaining', badge: `${left} more left`, caption: `${left} more left` };
    }
    if (recorded === eligible) {
        return {
            tone: 'done',
            badge: 'Limit reached',
            caption: `Limit reached (${recorded} of ${eligible})`,
        };
    }
    const over = recorded - eligible;
    return {
        tone: 'over',
        badge: `${over} over limit`,
        caption: `${over} over eligible limit`,
    };
}

function selectInputText(input: HTMLInputElement) {
    input.select();
    if (typeof requestAnimationFrame !== 'function') return;
    // iOS Safari can restore the caret after focus; re-select on the next frame.
    requestAnimationFrame(() => {
        if (document.activeElement === input) input.select();
    });
}

function CardCountField({
    id,
    label,
    caption,
    value,
    tone,
    onChange,
}: {
    id: string;
    label: string;
    caption: string;
    value: string;
    tone: CheckoutCardTone;
    onChange: (next: string) => void;
}) {
    const parsed = Math.floor(Number(value));
    const count = Number.isFinite(parsed)
        ? Math.max(0, Math.min(MAX_HOLIDAY_CARD_COUNT, parsed))
        : 0;
    const setCount = (next: number) =>
        onChange(String(Math.max(0, Math.min(MAX_HOLIDAY_CARD_COUNT, next))));
    const itemName = label.replace(/ Cards$/, ' Card');

    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                {label}
            </label>
            <div className="flex items-stretch gap-1.5">
                <button
                    type="button"
                    aria-label={`Remove one ${itemName}`}
                    onClick={() => setCount(count - 1)}
                    disabled={count <= 0}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors active:bg-slate-100 disabled:opacity-40 disabled:active:bg-white"
                >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                    id={id}
                    type="text"
                    required
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={String(MAX_HOLIDAY_CARD_COUNT).length}
                    autoComplete="off"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onFocus={(e) => selectInputText(e.currentTarget)}
                    onClick={(e) => selectInputText(e.currentTarget)}
                    className={`h-11 min-w-0 flex-1 border rounded-xl px-2 text-center font-bold text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 ${CHECKOUT_TONE_STYLES[tone].input}`}
                />
                <button
                    type="button"
                    aria-label={`Add one ${itemName}`}
                    onClick={() => setCount(count + 1)}
                    disabled={count >= MAX_HOLIDAY_CARD_COUNT}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors active:bg-slate-100 disabled:opacity-40 disabled:active:bg-white"
                >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
            <span className={`block text-[11px] ${CHECKOUT_TONE_STYLES[tone].caption}`}>
                {caption}
            </span>
        </div>
    );
}

export const HolidayCheckInModal = memo(function HolidayCheckInModal({
    registration,
    onShowShopperQR,
    onClose,
    onCheckIn,
    onUndoCheckIn,
}: HolidayCheckInModalProps) {
    const editing = registration.status === 'checked_in';
    const [showShopperQR, setShowShopperQR] = useState(!editing && Boolean(registration.shopperToken));
    const [saveError, setSaveError] = useState('');
    const [scanning, setScanning] = useState(false);
    const [cards, setCards] = useState<HolidayCardNumbers | null>(
        registration.recordedCardCount ? null : { grocery: [], teen: [] }
    );
    useEffect(() => {
        if (!registration.recordedCardCount) return;
        const controller = new AbortController();
        void loadCardRecords(controller.signal, registration.id).then(([record]) => {
            if (!record || record.id !== registration.id || record.updatedAt !== registration.updatedAt ||
                record.cardNumbers.grocery.length + record.cardNumbers.teen.length !== registration.recordedCardCount ||
                cardNumberError(
                    record.cardNumbers,
                    record.cardNumbers.grocery.length,
                    record.cardNumbers.teen.length
                )) {
                throw new Error('Incomplete or stale card list');
            }
            if (!controller.signal.aborted) setCards(record.cardNumbers);
        }).catch(() => {
            if (!controller.signal.aborted) setSaveError('Could not verify saved cards. Refresh the roster and reopen this ticket.');
        });
        return () => controller.abort();
    }, [registration]);
    const checkinGroceryCardsId = useId();
    const checkinTeenCardsId = useId();
    const checkinNotesId = useId();

    const allocationDate = holidayAllocationDate(registration);
    const isWaitlist = registration.status === 'waitlisted' || registration.timeSlot === HOLIDAY_WAITLIST_TIME_SLOT;
    const eligible = useMemo(
        () => (isWaitlist ? { groceryCards: 0, teenCards: 0 } : calculateRecommendedCards(registration.children || [], allocationDate)),
        [isWaitlist, registration.children, allocationDate]
    );
    const initialCards = useMemo(() => {
        if (editing) {
            let savedGrocery = registration.groceryCards;
            let savedTeen = registration.teenCards;
            if (Array.isArray(registration.giftCards)) {
                savedGrocery = 0;
                savedTeen = 0;
                for (const card of registration.giftCards) {
                    if (card.kind === 'grocery') savedGrocery += 1;
                    else savedTeen += 1;
                }
            }
            if (registration.recordedCardCount) {
                return { grocery: savedGrocery, teen: savedTeen };
            }
            return {
                grocery: eligible.groceryCards,
                teen: eligible.teenCards,
            };
        }
        return {
            grocery: eligible.groceryCards,
            teen: eligible.teenCards,
        };
    }, [editing, eligible, registration]);

    const [checkInGroceryCards, setCheckInGroceryCards] = useState(String(initialCards.grocery));
    const [checkInTeenCards, setCheckInTeenCards] = useState(String(initialCards.teen));
    const [checkInNotes, setCheckInNotes] = useState<string>(registration.notes || '');
    const [markComplete, setMarkComplete] = useState(Boolean(registration.cardsCompleted));
    const [cardValidationError, setCardValidationError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const checkInSuspicion = useMemo(
        () => analyzeHolidayChildrenSuspicion(registration.children),
        [registration.children]
    );

    const resolvedChildren = useMemo(
        () =>
            (registration.children || []).map((c, idx) => ({
                key: c.id || String(idx),
                name: c.name,
                schoolLabel: c.school ? formatHolidaySchoolLabel(c.school) : '',
                age: resolveHolidayChildAge(c, allocationDate),
                ageGroupLabel: formatAgeGroupLabel(resolveHolidayChildAgeGroup(c, allocationDate)),
            })),
        [registration.children, allocationDate]
    );

    const compactedCards = useMemo(
        () => (cards ? compactNumbers(cards) : { grocery: [], teen: [] }),
        [cards]
    );
    const recordedGrocery = compactedCards.grocery.length;
    const recordedTeen = compactedCards.teen.length;
    const grocerySlots = Math.max(0, Math.floor(Number(checkInGroceryCards) || 0));
    const teenSlots = Math.max(0, Math.floor(Number(checkInTeenCards) || 0));
    const openGrocerySlots = Math.max(0, grocerySlots - recordedGrocery);
    const openTeenSlots = Math.max(0, teenSlots - recordedTeen);
    const groceryStatus = getCheckoutCardStatus(recordedGrocery, eligible.groceryCards, isWaitlist, 'grocery');
    const teenStatus = getCheckoutCardStatus(recordedTeen, eligible.teenCards, isWaitlist, 'teen');
    const totalEligible = eligible.groceryCards + eligible.teenCards;
    const totalRecorded = recordedGrocery + recordedTeen;
    const totalRemaining =
        Math.max(0, eligible.groceryCards - recordedGrocery) +
        Math.max(0, eligible.teenCards - recordedTeen);
    const isOverLimit = !isWaitlist && (recordedGrocery > eligible.groceryCards || recordedTeen > eligible.teenCards);
    const eligibleSummary = `${eligible.groceryCards} Grocery ($50)${eligible.teenCards > 0 ? ` · ${eligible.teenCards} Teen ($25)` : ''}`;
    const cardTiles = [
        {
            key: 'grocery',
            testId: 'gc-status-grocery',
            label: 'Grocery ($50)',
            recorded: recordedGrocery,
            eligible: eligible.groceryCards,
            openSlots: openGrocerySlots,
            status: groceryStatus,
        },
        {
            key: 'teen',
            testId: 'gc-status-teen',
            label: 'Teen 13+ ($25)',
            recorded: recordedTeen,
            eligible: eligible.teenCards,
            openSlots: openTeenSlots,
            status: teenStatus,
        },
    ];

    const handleConfirmCheckIn = async () => {
        if (isSubmitting || scanning || !cards) return;
        if (checkInGroceryCards === '' || checkInTeenCards === '') return;
        const groceryCount = Number(checkInGroceryCards);
        const teenCount = Number(checkInTeenCards);
        if (!isValidHolidayCardCount(groceryCount) || !isValidHolidayCardCount(teenCount)) return;
        const cardNumbers = compactNumbers(cards);
        if (cardNumberError(cardNumbers, groceryCount, teenCount)) return;
        const missingGrocerySlots = groceryCount - cardNumbers.grocery.length;
        const missingTeenSlots = teenCount - cardNumbers.teen.length;
        // Initial check-in happens before the GC station; missing serials are validated when editing cards later.
        if (editing && (missingGrocerySlots > 0 || missingTeenSlots > 0)) {
            const missingParts = [
                missingGrocerySlots > 0
                    ? `${missingGrocerySlots} grocery card${missingGrocerySlots === 1 ? '' : 's'}`
                    : null,
                missingTeenSlots > 0
                    ? `${missingTeenSlots} teen card${missingTeenSlots === 1 ? '' : 's'}`
                    : null,
            ].filter(Boolean).join(' and ');
            setCardValidationError(
                `Enter or scan a serial number for the ${missingParts} still missing, or use − to remove cards you are not handing out.`
            );
            return;
        }
        setCardValidationError('');
        setIsSubmitting(true);
        setSaveError('');
        try {
            const success = await onCheckIn(registration.id, {
                groceryCards: cardNumbers.grocery.length,
                teenCards: cardNumbers.teen.length,
                cardNumbers,
                notes: checkInNotes,
                editing,
                expectedUpdatedAt: registration.updatedAt,
                ...(markComplete !== Boolean(registration.cardsCompleted) ? { cardsCompleted: markComplete } : {}),
            });

            if (success) {
                toast.success(editing
                    ? `Saved changes for Ticket #${registration.ticketNumber}`
                    : `Checked in Ticket #${registration.ticketNumber} (${registration.parentName})`);
                onClose();
                if (!editing && showShopperQR && registration.shopperToken) onShowShopperQR({ ...registration, ...success });
            } else {
                setSaveError('Couldn’t confirm the save. Check the roster and reopen this ticket before trying again.');
            }
        } catch (error) {
            setSaveError(error instanceof DuplicateHolidayCardError
                ? 'A card is already assigned to another family. Check the numbers and try again.'
                : 'Could not save. Check the roster and reopen this ticket.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleUndo = async () => {
        if (isSubmitting || !onUndoCheckIn) return;
        setIsSubmitting(true);
        try {
            const success = await onUndoCheckIn(registration);
            if (success) onClose();
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    void handleConfirmCheckIn();
                }}
                className="holiday-panel-contain bg-white rounded-3xl shadow-xl max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain border border-slate-200 animate-in fade-in zoom-in duration-150"
            >
                <div className="bg-emerald-800 text-white p-6 flex items-center justify-between">
                    <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                            {editing ? 'Edit Cards and Notes' : 'Event Day Check-In'}
                        </div>
                        <h2 className="text-xl font-extrabold mt-0.5">
                            Ticket #{registration.ticketNumber} – {registration.parentName}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label="Close check-in"
                        className="text-emerald-200 hover:text-white p-1 rounded-lg"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <fieldset disabled={isSubmitting} className="min-w-0 p-4 sm:p-6 space-y-4">
                    <div className="space-y-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                            Registered Children ({resolvedChildren.length})
                        </span>
                        {registration.reviewStatus === 'needs_review' && (registration.fraudFlags?.length ?? 0) > 0 && (
                            <div
                                role="alert"
                                className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-1.5"
                            >
                                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                                    <span>Verification Required Before Distribution</span>
                                </div>
                                <p className="text-[11px] text-rose-900">
                                    Confirm child IDs and birthdates with the family before handing out toys or gift cards.
                                </p>
                                <ul className="list-disc pl-5 space-y-0.5 text-[11px] leading-snug text-rose-900">
                                    {registration.fraudFlags!.map((flag, fIdx) => (
                                        <li key={fIdx}>{flag.message}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {checkInSuspicion.isSuspicious && registration.reviewStatus !== 'needs_review' && (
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
                            {resolvedChildren.map((c) => (
                                <div key={c.key} className="p-2.5 flex items-center justify-between text-xs">
                                    <div>
                                        <span className="font-bold text-slate-800">{c.name}</span>
                                        {c.schoolLabel && (
                                            <span className="text-[10px] text-slate-500 block">{c.schoolLabel}</span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full text-[10px]">
                                            {c.ageGroupLabel}
                                        </span>
                                        <span className="text-slate-600 font-semibold">Age {c.age}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                        Check-in counts <strong>{holidayToyCount(registration)} toys</strong> from the shopper list
                        plus the cards below. Shopper progress stays on their device.
                    </p>
                    <div data-testid="gift-card-checkout-status" className="space-y-2.5">
                        {isWaitlist ? (
                            <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                                <span>
                                    Waitlist families are not guaranteed gift cards.{' '}
                                    {totalRecorded > 0
                                        ? `${totalRecorded} card${totalRecorded === 1 ? '' : 's'} recorded.`
                                        : 'Only cards with a serial number are counted.'}
                                </span>
                            </p>
                        ) : isOverLimit ? (
                            <p role="status" className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm font-bold text-rose-950">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                                <span>
                                    Over eligible limit — check cards before handing out. Eligible: {eligibleSummary}.
                                </span>
                            </p>
                        ) : totalRemaining === 0 && totalEligible > 0 ? (
                            <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-bold text-emerald-950">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                                <span>
                                    Limit reached — all {totalEligible} eligible gift card{totalEligible === 1 ? '' : 's'} recorded. Eligible: {eligibleSummary}.
                                </span>
                            </p>
                        ) : (
                            <p role="status" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm font-semibold text-sky-950">
                                {totalRemaining} more gift card{totalRemaining === 1 ? '' : 's'} left to scan · Eligible: {eligibleSummary}. Only cards with a serial number are counted.
                            </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {cardTiles.map((tile) => {
                                const styles = CHECKOUT_TONE_STYLES[tile.status.tone];
                                const percent = isWaitlist || tile.eligible === 0
                                    ? (tile.recorded > 0 ? 100 : 0)
                                    : Math.min(100, Math.round((tile.recorded / tile.eligible) * 100));
                                return (
                                    <div
                                        key={tile.key}
                                        data-testid={tile.testId}
                                        className={`rounded-xl border p-3 space-y-1.5 ${styles.tile}`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-bold text-slate-800">{tile.label}</span>
                                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${styles.badge}`}>
                                                {tile.status.tone === 'done' && <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                                {tile.status.tone === 'over' && <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                                <span>{tile.status.badge}</span>
                                            </span>
                                        </div>
                                        <div className="text-xl font-extrabold tabular-nums text-slate-900">
                                            {isWaitlist ? tile.recorded : `${tile.recorded} / ${tile.eligible}`}
                                        </div>
                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                                            <div
                                                className={`h-full rounded-full transition-all ${styles.bar}`}
                                                style={{ width: `${percent}%` }}
                                            />
                                        </div>
                                        {tile.openSlots > 0 && (
                                            <p className="text-[11px] font-medium text-slate-700">
                                                {tile.openSlots} open — scan or type serial to count
                                            </p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                        <CardCountField
                            id={checkinGroceryCardsId}
                            label="Grocery Cards"
                            caption={groceryStatus.caption}
                            tone={groceryStatus.tone}
                            value={checkInGroceryCards}
                            onChange={(next) => {
                                setCheckInGroceryCards(next);
                                setCardValidationError('');
                            }}
                        />
                        <CardCountField
                            id={checkinTeenCardsId}
                            label="Teen 13+ Cards"
                            caption={teenStatus.caption}
                            tone={teenStatus.tone}
                            value={checkInTeenCards}
                            onChange={(next) => {
                                setCheckInTeenCards(next);
                                setCardValidationError('');
                            }}
                        />
                    </div>

                    {editing && registration.shopperToken && checkInTeenCards !== '' &&
                        Number(checkInTeenCards) > 0 && Number(checkInTeenCards) !== eligible.teenCards && (
                        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                            The shopper checklist uses 1 card for ages 13–14 and 2 cards for ages 15–18. Tell the shopper about this change.
                        </p>
                    )}

                    {cards ? (
                        <CardNumberFields cards={cards} grocery={Number(checkInGroceryCards)} teen={Number(checkInTeenCards)}
                            eligibleGrocery={eligible.groceryCards}
                            eligibleTeen={eligible.teenCards}
                            isWaitlist={isWaitlist}
                            showMissingSerialErrors={Boolean(cardValidationError)}
                            onScanningChange={setScanning}
                            onChange={next => {
                                setCards(next);
                                setSaveError('');
                                setCardValidationError('');
                            }} />
                    ) : !saveError && <p role="status">Loading card numbers…</p>}

                    <div className="space-y-1.5">
                        <label htmlFor={checkinNotesId} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            Event Day Notes
                        </label>
                        <textarea
                            id={checkinNotesId}
                            rows={3}
                            maxLength={MAX_HOLIDAY_NOTES_LENGTH}
                            value={checkInNotes}
                            onChange={(e) => setCheckInNotes(e.target.value)}
                            placeholder="Enter notes, jacket pickup, or proxy details..."
                            className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-[16px] text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                    </div>

                    {editing && (totalRemaining > 0 || markComplete || (isWaitlist && totalRecorded === 0)) && (
                        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950">
                            <input
                                type="checkbox"
                                checked={markComplete}
                                onChange={(e) => setMarkComplete(e.target.checked)}
                                className="mt-0.5 size-5 shrink-0 accent-emerald-700"
                            />
                            <span className="leading-snug">
                                <span className="block font-bold">Mark complete</span>
                                <span className="block text-xs text-emerald-800">
                                    Move to Completed even if fewer gift cards were given.
                                </span>
                            </span>
                        </label>
                    )}
                    {!editing && registration.shopperToken && (
                        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm font-semibold text-emerald-900">
                            <input type="checkbox" checked={showShopperQR}
                                onChange={(e) => setShowShopperQR(e.target.checked)} className="size-5 accent-emerald-700" />
                            Show Shopper QR after check-in
                        </label>
                    )}
                    {scanning && <p role="status" className="text-sm text-slate-700">Finish scanning or close the camera before saving.</p>}
                    {cardValidationError && (
                        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-900">
                            {cardValidationError}
                        </p>
                    )}
                    {saveError && (
                        <p role="alert" className="text-sm text-rose-800">
                            {saveError}
                        </p>
                    )}
                    <div className={`flex flex-wrap items-center gap-2 pt-2 ${editing && onUndoCheckIn ? 'justify-between' : 'justify-end'}`}>
                        {editing && onUndoCheckIn && (
                            <button
                                type="button"
                                onClick={() => void handleUndo()}
                                disabled={isSubmitting}
                                className="px-4 py-2 text-sm font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-xl flex items-center gap-1.5 disabled:opacity-50"
                            >
                                <RotateCcw className="w-4 h-4" />
                                <span>Undo Check-In</span>
                            </button>
                        )}
                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting || scanning || !cards}
                                className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
                            >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>{isSubmitting ? 'Saving…' : editing ? 'Save Changes' : 'Complete Check-In'}</span>
                            </button>
                        </div>
                    </div>
                </fieldset>
            </form>
        </div>
    );
});

export const WALK_IN_CONFIRMATION_AUTO_CLOSE_MS = 2_000;

export interface HolidayWalkInModalProps {
    mode?: 'walk_in' | 'waitlist';
    slotCounts: Record<string, number>;
    latestTicketNumber: number;
    onClose: () => void;
    onAddWalkIn: (input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
}

export const HolidayWalkInModal = memo(function HolidayWalkInModal({
    mode = 'walk_in',
    slotCounts,
    latestTicketNumber,
    onClose,
    onAddWalkIn,
}: HolidayWalkInModalProps) {
    const walkinParentNameId = useId();
    const walkinPhoneId = useId();
    const walkinCityId = useId();
    const walkinHousingId = useId();
    const walkinIncomeId = useId();
    const walkinTimeSlotId = useId();
    const walkinLanguageId = useId();

    const nextAvailableSlot = useMemo(
        () => getNextAvailableHolidaySlot(slotCounts),
        [slotCounts]
    );
    const isWaitlistMode = mode === 'waitlist';
    const hasOpenSlot = nextAvailableSlot !== null;

    const [walkInParentName, setWalkInParentName] = useState('');
    const [walkInPhone, setWalkInPhone] = useState('');
    const [walkInCity, setWalkInCity] = useState('Mountain View');
    const [walkInHousing, setWalkInHousing] = useState<HolidayHousingStatus>('house_apartment');
    const [walkInIncome, setWalkInIncome] = useState<HolidayIncomeRange>('0_40k');
    const [walkInSlot, setWalkInSlot] = useState<string>(
        () => nextAvailableSlot ?? HOLIDAY_TIME_SLOTS[0].id
    );
    const [walkInLanguage, setWalkInLanguage] = useState<HolidayLanguage>('en');
    const [walkInChildren, setWalkInChildren] = useState<WalkInChildFormState[]>(() => [
        createEmptyWalkInChild('1'),
    ]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [savedRegistration, setSavedRegistration] = useState<HolidayRegistration | null>(null);
    const [keepConfirmationOpen, setKeepConfirmationOpen] = useState(false);

    useEffect(() => {
        if (!savedRegistration || keepConfirmationOpen) return;
        const timer = window.setTimeout(() => {
            onClose();
        }, WALK_IN_CONFIRMATION_AUTO_CLOSE_MS);
        return () => window.clearTimeout(timer);
    }, [savedRegistration, keepConfirmationOpen, onClose]);

    const handleRegisterAnother = useCallback(() => {
        setSavedRegistration(null);
        setKeepConfirmationOpen(false);
        setWalkInParentName('');
        setWalkInPhone('');
        setWalkInCity('Mountain View');
        setWalkInHousing('house_apartment');
        setWalkInIncome('0_40k');
        setWalkInSlot(getNextAvailableHolidaySlot(slotCounts) ?? HOLIDAY_TIME_SLOTS[0].id);
        setWalkInLanguage('en');
        setWalkInChildren([createEmptyWalkInChild('1')]);
    }, [slotCounts]);

    const selectedSlotBooked = slotCounts[walkInSlot] || 0;
    const selectedSlotFull = !isWaitlistMode && selectedSlotBooked >= MAX_PARENTS_PER_HOLIDAY_SLOT;

    const todayIso = todayPacificDateString();

    const walkInSuspicion = useMemo(
        () => analyzeHolidayChildrenSuspicion(walkInChildren),
        [walkInChildren]
    );

    const handleAddWalkInChild = useCallback(() => {
        setWalkInChildren((prev) => [...prev, createEmptyWalkInChild()]);
    }, []);

    const handleRemoveWalkInChild = useCallback((idx: number) => {
        setWalkInChildren((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    }, []);

    const handleChildNameChange = useCallback((idx: number, val: string) => {
        setWalkInChildren((prev) => {
            const current = prev[idx];
            if (!current || current.name === val) return prev;
            const next = [...prev];
            next[idx] = { ...current, name: val };
            return next;
        });
    }, []);

    const handleChildBirthdateChange = useCallback((idx: number, val: string) => {
        setWalkInChildren((prev) => {
            const current = prev[idx];
            if (!current || current.birthdate === val) return prev;
            const next = [...prev];
            next[idx] = {
                ...current,
                birthdate: val,
                age: isValidHolidayBirthdate(val) ? calculateAge(val, undefined, 120) : 0,
            };
            return next;
        });
    }, []);

    const handleChildSchoolChange = useCallback((idx: number, val: string) => {
        setWalkInChildren((prev) => {
            const current = prev[idx];
            if (!current || current.school === val) return prev;
            const next = [...prev];
            next[idx] = { ...current, school: val };
            return next;
        });
    }, []);

    const handleChildNotInSchoolChange = useCallback((idx: number, checked: boolean) => {
        setWalkInChildren((prev) => {
            const current = prev[idx];
            if (!current || current.notInSchool === checked) return prev;
            const next = [...prev];
            next[idx] = {
                ...current,
                notInSchool: checked,
                school: checked ? HOLIDAY_NO_SCHOOL_VALUE : '',
            };
            return next;
        });
    }, []);

    const handleChildGenderChange = useCallback((idx: number, val: string) => {
        setWalkInChildren((prev) => {
            const current = prev[idx];
            if (!current || current.gender === val) return prev;
            const next = [...prev];
            next[idx] = { ...current, gender: val };
            return next;
        });
    }, []);

    const handleWalkInSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting || selectedSlotFull) return;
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
            timeSlot: isWaitlistMode ? undefined : walkInSlot,
            language: walkInLanguage,
            children: walkInChildren.map((c) => ({
                name: normalizeHolidayChildName(c.name),
                birthdate: c.birthdate,
                age: calculateAge(c.birthdate, undefined, 120),
                school: c.notInSchool ? HOLIDAY_NO_SCHOOL_VALUE : c.school.trim(),
                gender: c.gender.trim() || undefined,
            })),
        };

        setIsSubmitting(true);
        try {
            const res = await onAddWalkIn(input);
            if (res) {
                toast.success(
                    `${isWaitlistMode ? 'Waitlisted' : 'Registered'} Ticket #${res.ticketNumber} (${res.timeSlot}) for ${res.parentName}`,
                    { duration: 5000 }
                );
                setKeepConfirmationOpen(false);
                setSavedRegistration(res);
            } else {
                toast.error(isWaitlistMode ? 'Failed to add waitlist registration' : 'Failed to add walk-in registration');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="holiday-panel-contain bg-white rounded-3xl shadow-xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-150">
                <div className="bg-emerald-900 text-white p-6 flex items-center justify-between">
                    <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                            {savedRegistration
                                ? (isWaitlistMode ? 'Waitlist Entry Saved' : 'Walk-In Registered')
                                : (isWaitlistMode ? 'Holiday Waitlist' : 'In-Person Walk-In')}
                        </div>
                        <h2 className="text-xl font-extrabold mt-0.5">
                            {savedRegistration
                                ? `Ticket #${savedRegistration.ticketNumber} – ${savedRegistration.parentName}`
                                : (isWaitlistMode ? 'Add Family to Waitlist' : 'Register Family On-Site')}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label="Close walk-in modal"
                        className="text-emerald-200 hover:text-white p-1 rounded-lg"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {savedRegistration ? (
                    <div
                        data-testid="walkin-confirmation-view"
                        className="p-6 space-y-5 max-h-[80vh] max-h-[80dvh] overflow-y-auto"
                    >
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3">
                            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                                <CheckCircle2 className="w-6 h-6" />
                            </div>
                            <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                                    Assigned Ticket Number
                                </div>
                                <div
                                    data-testid="walkin-confirmed-ticket"
                                    className="mt-1 font-mono text-5xl font-extrabold tracking-tight text-emerald-950"
                                >
                                    #{savedRegistration.ticketNumber}
                                </div>
                            </div>
                            <div
                                data-testid="walkin-confirmed-slot"
                                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white shadow-xs"
                            >
                                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{savedRegistration.timeSlot}</span>
                            </div>
                            <div className="text-xs font-medium text-emerald-900/80">
                                {savedRegistration.parentName} · {savedRegistration.children?.length || 0}{' '}
                                {(savedRegistration.children?.length || 0) === 1 ? 'Child' : 'Children'} ·{' '}
                                {savedRegistration.status === 'waitlisted' ? (
                                    'No GC guaranteed'
                                ) : (
                                    <>
                                        {savedRegistration.groceryCards} Grocery
                                        {(savedRegistration.teenCards ?? 0) > 0
                                            ? ` · ${savedRegistration.teenCards} Teen`
                                            : ''}
                                    </>
                                )}
                            </div>
                        </div>

                        <p className="text-center text-xs text-slate-500">
                            {keepConfirmationOpen
                                ? 'Staying open until you close.'
                                : 'Closing automatically in 2 seconds so you can note the ticket number.'}
                        </p>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            {!keepConfirmationOpen && (
                                <button
                                    type="button"
                                    onClick={() => setKeepConfirmationOpen(true)}
                                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl border border-slate-200"
                                >
                                    Keep Open
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleRegisterAnother}
                                className="px-4 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl"
                            >
                                Register Another
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                ) : (
                <form onSubmit={handleWalkInSubmit} className="p-6 space-y-4 max-h-[80vh] max-h-[80dvh] overflow-y-auto">
                    {/* Live Ticket & Selected Arrival Window Summary */}
                    <div
                        data-testid="walkin-ticket-slot-preview"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs"
                    >
                        <div className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
                            <Ticket className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                            <span>Est. Next Ticket: #{latestTicketNumber + 1}</span>
                            {latestTicketNumber > 0 && (
                                <span className="font-medium text-emerald-800/75">
                                    (Last #{latestTicketNumber})
                                </span>
                            )}
                        </div>
                        {!isWaitlistMode && (
                            <div
                                className={`inline-flex items-center gap-1.5 font-bold ${
                                    selectedSlotFull ? 'text-rose-700' : 'text-emerald-900'
                                }`}
                            >
                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                    {walkInSlot} ({selectedSlotBooked}/{MAX_PARENTS_PER_HOLIDAY_SLOT}
                                    {selectedSlotFull ? ' · Full' : ''})
                                </span>
                            </div>
                        )}
                    </div>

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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
                            >
                                <option value="0_40k">$0 - $40,000</option>
                                <option value="41_65k">$41,000 - $65,000</option>
                                <option value="66_90k">$66,000 - $90,000</option>
                                <option value="over_90k">Over $90,000</option>
                            </select>
                        </div>
                        {!isWaitlistMode && (
                            <div className="space-y-1">
                                <label htmlFor={walkinTimeSlotId} className="block text-xs font-bold uppercase text-slate-600">Time Slot</label>
                                <select
                                    id={walkinTimeSlotId}
                                    value={walkInSlot}
                                    onChange={(e) => setWalkInSlot(e.target.value)}
                                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
                                >
                                    {HOLIDAY_TIME_SLOTS.map((s) => {
                                        const booked = slotCounts[s.id] || 0;
                                        const isFull = booked >= MAX_PARENTS_PER_HOLIDAY_SLOT;
                                        return (
                                            <option key={s.id} value={s.id} disabled={isFull && hasOpenSlot}>
                                                {s.label} ({booked}/{MAX_PARENTS_PER_HOLIDAY_SLOT}
                                                {isFull ? ' · Full' : ''})
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>
                        )}
                        <div className="space-y-1">
                            <label htmlFor={walkinLanguageId} className="block text-xs font-bold uppercase text-slate-600">Language</label>
                            <select
                                id={walkinLanguageId}
                                value={walkInLanguage}
                                onChange={(e) => setWalkInLanguage(e.target.value as HolidayLanguage)}
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
                            >
                                <option value="en">English</option>
                                <option value="es">Español</option>
                                <option value="zh">中文 (Mandarin)</option>
                            </select>
                        </div>
                    </div>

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
                            <WalkInChildRow
                                key={c.id}
                                child={c}
                                index={i}
                                canRemove={walkInChildren.length > 1}
                                maxBirthdate={todayIso}
                                onNameChange={handleChildNameChange}
                                onBirthdateChange={handleChildBirthdateChange}
                                onSchoolChange={handleChildSchoolChange}
                                onNotInSchoolChange={handleChildNotInSchoolChange}
                                onGenderChange={handleChildGenderChange}
                                onRemove={handleRemoveWalkInChild}
                            />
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

                    {!isWaitlistMode && selectedSlotFull && (
                        <div
                            role="alert"
                            data-testid="walkin-slot-full-warning"
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2"
                        >
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                            <span>
                                {hasOpenSlot
                                    ? 'The selected arrival time slot is now full. Please select an open time slot above.'
                                    : 'All arrival time slots are currently full.'}
                            </span>
                        </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting || selectedSlotFull}
                            className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSubmitting
                                ? (isWaitlistMode ? 'Saving Waitlist...' : 'Saving...')
                                : (isWaitlistMode ? 'Save Waitlist Entry' : 'Save Walk-In')}
                        </button>
                    </div>
                </form>
                )}
            </div>
        </div>
    );
});

interface EditChildRowProps {
    child: EditChildFormState;
    index: number;
    canRemove: boolean;
    isFlagged: boolean;
    maxBirthdate: string;
    onNameChange: (index: number, value: string) => void;
    onAgeChange: (index: number, value: string) => void;
    onBirthdateChange: (index: number, value: string) => void;
    onGenderChange: (index: number, value: string) => void;
    onRemove: (index: number) => void;
}

const EditChildRow = memo(function EditChildRow({
    child,
    index,
    canRemove,
    isFlagged,
    maxBirthdate,
    onNameChange,
    onAgeChange,
    onBirthdateChange,
    onGenderChange,
    onRemove,
}: EditChildRowProps) {
    const hasBirthdate = isValidHolidayBirthdate(child.birthdate);
    const displayedAge = hasBirthdate
        ? calculateAge(child.birthdate, undefined, 120)
        : child.age;

    return (
        <div className="flex items-center gap-2">
            <input
                type="text"
                placeholder="Child Name"
                required
                value={child.name}
                onChange={(e) => onNameChange(index, e.target.value)}
                onBlur={() => onNameChange(index, normalizeHolidayChildName(child.name))}
                className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-[16px] text-slate-900"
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
                    onAgeChange(index, e.target.value);
                }}
                className={`w-16 border rounded-lg px-2 py-1.5 text-[16px] text-center ${
                    hasBirthdate
                        ? 'border-slate-200 bg-slate-100 font-semibold text-slate-700 select-none cursor-not-allowed'
                        : 'border-slate-300 text-slate-900'
                }`}
            />
            <input
                type="date"
                title="Birthdate"
                aria-label={`Child ${index + 1} birthdate`}
                max={maxBirthdate}
                value={child.birthdate}
                onChange={(e) => onBirthdateChange(index, e.target.value)}
                className={`border rounded-lg px-2 py-1.5 text-[16px] text-slate-900 ${
                    isFlagged
                        ? 'border-amber-400 bg-amber-50/60'
                        : 'border-slate-300'
                }`}
            />
            <select
                aria-label={`Child ${index + 1} gender`}
                value={child.gender}
                onChange={(e) => onGenderChange(index, e.target.value)}
                className="w-36 border border-slate-300 rounded-lg px-2 py-1.5 text-[16px] text-slate-900"
            >
                <option value="">Select gender</option>
                {HOLIDAY_CHILD_GENDER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
                {child.gender &&
                    !HOLIDAY_CHILD_GENDER_OPTIONS.some((option) => option.value === child.gender) && (
                        <option value={child.gender}>{child.gender}</option>
                    )}
            </select>
            {canRemove && (
                <button
                    type="button"
                    onClick={() => onRemove(index)}
                    className="text-slate-400 hover:text-rose-600 p-1"
                    title="Remove child"
                >
                    <X className="w-4 h-4" />
                </button>
            )}
        </div>
    );
});

export interface HolidayEditRegistrationModalProps {
    registration: HolidayRegistration;
    onClose: () => void;
    onUpdateFamily: (id: string, input: HolidayRegistrationInput) => Promise<HolidayRegistration | null>;
}

export const HolidayEditRegistrationModal = memo(function HolidayEditRegistrationModal({
    registration,
    onClose,
    onUpdateFamily,
}: HolidayEditRegistrationModalProps) {
    const editParentNameId = useId();
    const editPhoneId = useId();
    const editCityId = useId();
    const editHousingId = useId();
    const editIncomeId = useId();

    const [editParentName, setEditParentName] = useState(registration.parentName);
    const [editPhone, setEditPhone] = useState(registration.phone);
    const [editCity, setEditCity] = useState(registration.city);
    const [editHousing, setEditHousing] = useState<HolidayHousingStatus>(registration.housingStatus);
    const [editIncome, setEditIncome] = useState<HolidayIncomeRange>(registration.incomeRange);
    const [editChildren, setEditChildren] = useState<EditChildFormState[]>(() =>
        (registration.children && registration.children.length > 0
            ? registration.children
            : [{ id: '1', name: '', age: 0, ageGroup: 'infant' as const }]
        ).map((c, idx) => ({
            id: c.id || String(idx + 1),
            name: c.name,
            age: resolveHolidayChildAge(c),
            birthdate: c.birthdate || '',
            school: c.school || '',
            gender: c.gender || '',
        }))
    );
    const [isSubmitting, setIsSubmitting] = useState(false);

    const todayIso = todayPacificDateString();

    const editSuspicion = useMemo(
        () => analyzeHolidayChildrenSuspicion(editChildren),
        [editChildren]
    );

    const handleAddEditChild = useCallback(() => {
        setEditChildren((prev) => [
            ...prev,
            { id: nextLocalId(), name: '', age: '', birthdate: '', school: '', gender: '' },
        ]);
    }, []);

    const handleRemoveEditChild = useCallback((idx: number) => {
        setEditChildren((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    }, []);

    const handleEditChildName = useCallback((idx: number, val: string) => {
        setEditChildren((prev) => {
            const current = prev[idx];
            if (!current || current.name === val) return prev;
            const next = [...prev];
            next[idx] = { ...current, name: val };
            return next;
        });
    }, []);

    const handleEditChildAge = useCallback((idx: number, raw: string) => {
        const parsed = raw === '' ? '' : parseInt(raw, 10);
        const ageVal: number | '' = parsed === '' || Number.isNaN(parsed) ? '' : parsed;
        setEditChildren((prev) => {
            const current = prev[idx];
            if (!current || current.age === ageVal) return prev;
            const next = [...prev];
            next[idx] = { ...current, age: ageVal };
            return next;
        });
    }, []);

    const handleEditChildBirthdate = useCallback((idx: number, val: string) => {
        setEditChildren((prev) => {
            const current = prev[idx];
            if (!current || current.birthdate === val) return prev;
            const next = [...prev];
            next[idx] = {
                ...current,
                birthdate: val,
                age: isValidHolidayBirthdate(val) ? calculateAge(val, undefined, 120) : '',
            };
            return next;
        });
    }, []);

    const handleEditChildGender = useCallback((idx: number, val: string) => {
        setEditChildren((prev) => {
            const current = prev[idx];
            if (!current || current.gender === val) return prev;
            const next = [...prev];
            next[idx] = { ...current, gender: val };
            return next;
        });
    }, []);

    const handleEditSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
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
            timeSlot: registration.timeSlot,
            language: registration.language,
            children: editChildren.map((c) => ({
                name: normalizeHolidayChildName(c.name),
                birthdate: c.birthdate || undefined,
                age: c.birthdate ? calculateAge(c.birthdate, undefined, 120) : Number(c.age),
                school: c.school.trim() || undefined,
                gender: c.gender.trim() || undefined,
            })),
        };

        setIsSubmitting(true);
        try {
            const res = await onUpdateFamily(registration.id, input);
            if (res) {
                toast.success(`Updated Ticket #${res.ticketNumber} (${res.parentName})`);
                onClose();
            } else {
                toast.error('Failed to update registration');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="holiday-panel-contain bg-white rounded-3xl shadow-xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-150">
                <div className="bg-emerald-900 text-white p-6 flex items-center justify-between">
                    <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                            Edit Registration
                        </div>
                        <h2 className="text-xl font-extrabold mt-0.5">
                            Ticket #{registration.ticketNumber} – {registration.timeSlot || 'Waitlist'}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-emerald-200 hover:text-white p-1 rounded-lg"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleEditSubmit} className="p-6 space-y-4 max-h-[80vh] max-h-[80dvh] overflow-y-auto">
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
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
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-[16px] text-slate-900"
                            >
                                <option value="0_40k">$0 - $40,000</option>
                                <option value="41_65k">$41,000 - $65,000</option>
                                <option value="66_90k">$66,000 - $90,000</option>
                                <option value="over_90k">Over $90,000</option>
                            </select>
                        </div>
                    </div>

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
                        {editChildren.map((c, i) => (
                            <EditChildRow
                                key={c.id}
                                child={c}
                                index={i}
                                canRemove={editChildren.length > 1}
                                isFlagged={editSuspicion.flaggedChildIndices.has(i)}
                                maxBirthdate={todayIso}
                                onNameChange={handleEditChildName}
                                onAgeChange={handleEditChildAge}
                                onBirthdateChange={handleEditChildBirthdate}
                                onGenderChange={handleEditChildGender}
                                onRemove={handleRemoveEditChild}
                            />
                        ))}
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
                            {registration.status === 'waitlisted'
                                ? `Ticket #${registration.ticketNumber} stays on the waitlist. Gift cards are not guaranteed and must be entered at the gift card table.`
                                : `Ticket #${registration.ticketNumber} and the arrival time stay the same. Gift cards update automatically.`}
                        </p>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md disabled:opacity-50"
                        >
                            {isSubmitting ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
});

export interface HolidayShareModalProps {
    onClose: () => void;
}

export const HolidayShareModal = memo(function HolidayShareModal({
    onClose,
}: HolidayShareModalProps) {
    const publicUrl = typeof window !== 'undefined' ? `${window.location.origin}/holiday` : '/holiday';

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="holiday-panel-contain bg-white rounded-3xl shadow-xl max-w-md w-full p-6 text-center space-y-4 border border-slate-200 animate-in fade-in zoom-in duration-150">
                <div className="inline-flex p-3 bg-emerald-50 text-emerald-700 rounded-2xl">
                    <QrCode className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold text-slate-900">Public Registration Link</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                    Share this link with parents or print it out. The registration form is available in English, Spanish, and Mandarin.
                </p>
                <div className="bg-slate-100 p-3 rounded-xl font-mono text-xs text-slate-800 break-all select-all border border-slate-200">
                    {publicUrl}
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            if (typeof window !== 'undefined') {
                                void navigator.clipboard.writeText(`${window.location.origin}/holiday`);
                                toast.success('Registration link copied to clipboard!');
                            }
                        }}
                        className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold py-2.5 rounded-xl transition-all"
                    >
                        Copy Link
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
});
