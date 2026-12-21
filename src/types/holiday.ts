export type HolidayLanguage = 'en' | 'es' | 'zh';

export type HolidayHousingStatus =
    | 'house_apartment'
    | 'vehicle_rv_camper'
    | 'temp_shelter_motel'
    | 'outside';

export type HolidayIncomeRange =
    | '0_40k'
    | '41_65k'
    | '66_90k'
    | 'over_90k';

export type HolidayAgeGroup =
    | 'infant'
    | 'toddler'
    | 'child'
    | 'teen_13'
    | 'teen_14'
    | 'teen_15'
    | 'teen_16_18';

export type HolidayRegistrationStatus =
    | 'registered'
    | 'waitlisted'
    | 'checked_in'
    | 'cancelled'
    | 'no_show';

export type HolidayReviewStatus =
    | 'none'
    | 'needs_review'
    | 'approved'
    | 'rejected';

export type HolidayFraudFlagCode =
    | 'prior_year_birthdate_mismatch'
    | 'prior_year_too_many_new_children'
    | 'prior_year_older_unlisted_child'
    | 'shared_child_across_families'
    | 'duplicate_same_year_phone'
    | 'impossible_sibling_gap'
    | 'same_birthdate'
    | 'birthdates_within_year'
    | 'infant_with_school'
    | 'duplicate_child_name';

export interface HolidayFraudFlag {
    code: HolidayFraudFlagCode;
    severity: 'high' | 'medium';
    message: string;
    priorYear?: number;
    relatedTicketNumber?: number;
}

export interface HolidayChild {
    id: string;
    registrationId?: string;
    name: string;
    birthdate?: string;
    age: number;
    school?: string;
    gender?: string;
    ageGroup: HolidayAgeGroup;
    createdAt?: string;
}

export interface HolidayGiftCardSummary {
    kind: HolidayCardKind;
    brand: HolidayCardBrand | null;
    brandName?: string;
    amount: number;
}

export interface HolidayRegistration {
    id: string;
    ticketNumber: number;
    eventYear: number;
    parentName: string;
    phone: string;
    city: string;
    housingStatus: HolidayHousingStatus;
    incomeRange: HolidayIncomeRange;
    timeSlot: string;
    language: HolidayLanguage;
    status: HolidayRegistrationStatus;
    groceryCards: number;
    teenCards: number;
    recordedCardCount?: number;
    cardsCompleted?: boolean;
    reviewStatus?: HolidayReviewStatus;
    fraudFlags?: HolidayFraudFlag[];
    reviewedAt?: string;
    reviewedBy?: string;
    giftCards?: HolidayGiftCardSummary[];
    notes?: string;
    checkedInAt?: string;
    checkedInBy?: string;
    children?: HolidayChild[];
    ticketToken?: string;
    shopperToken?: string;
    qrCodeDataUrl?: string;
    createdAt: string;
    updatedAt: string;
}

export type HolidayCardKind = 'grocery' | 'teen';
/** 'custom' is any other store. Its name and amount are in HolidayCardNumbers.custom. */
export type HolidayCardBrand = 'walmart' | 'target' | 'safeway' | 'custom';

export interface HolidayCustomCard {
    name: string;
    /** Whole dollars. */
    amount: number;
}

export interface HolidayCardNumbers {
    grocery: string[];
    teen: string[];
    /** Store for each serial, by the same index. Omitted when no store is recorded. */
    brands?: Record<HolidayCardKind, (HolidayCardBrand | null)[]>;
    /** Name and amount for each 'custom' store, by the same index. Null for listed stores. */
    custom?: Record<HolidayCardKind, (HolidayCustomCard | null)[]>;
}

export interface HolidayCardRecord {
    id: string;
    ticketNumber: number;
    parentName: string;
    updatedAt: string;
    groceryCards: number;
    teenCards: number;
    eligibleGrocery?: number;
    eligibleTeen?: number;
    cardNumbers: HolidayCardNumbers;
}

export type HolidayCheckInResult = Pick<HolidayRegistration,
    'status' | 'checkedInAt' | 'checkedInBy' | 'groceryCards' | 'teenCards' |
    'recordedCardCount' | 'cardsCompleted' | 'giftCards' | 'notes' | 'updatedAt'
>;

export interface HolidayCheckInDetails {
    cardNumbers?: HolidayCardNumbers;
    groceryCards?: number;
    teenCards?: number;
    cardsCompleted?: boolean;
    notes?: string;
    editing?: boolean;
    expectedUpdatedAt: string;
}

export interface HolidayRegistrationInput {
    parentName: string;
    phone: string;
    city: string;
    housingStatus: HolidayHousingStatus;
    incomeRange: HolidayIncomeRange;
    timeSlot?: string;
    language: HolidayLanguage;
    children: Array<{
        name: string;
        birthdate?: string;
        age: number;
        school?: string;
        gender?: string;
    }>;
}


export interface HolidayTimeSlotInfo {
    slot: string;
    label: string;
    bookedCount: number;
    maxCapacity: number;
    remaining: number;
    isFull: boolean;
}

export interface HolidaySummaryMetrics {
    totalRegistrations: number;
    checkedInCount: number;
    pendingCount: number;
    infantsCount: number;
    toddlersCount: number;
    childrenCount: number;
    teen13Count: number;
    teen14Count: number;
    teen15Count: number;
    teen16To18Count: number;
    totalChildrenCount: number;
    teen14PlusCount: number;
    groceryCardsCount: number;
    teenCardsCount: number;
    totalGiftsCount: number;
    /** Toys plus teen cards. Grocery cards are tracked separately. */
    giftsHandedOutCount: number;
    /** Toys allocated by age for all checked-in children. */
    toysHandedOutCount: number;
    /** Checked-in teens ages 14–18. */
    teen14PlusCheckedInCount: number;
    /** Grocery cards handed out to checked-in families. */
    checkedInGroceryCardsCount: number;
    /** Teen 14+ gift cards handed out to checked-in families. */
    checkedInTeenCardsCount: number;
    checkedInInfantsCount: number;
    checkedInToddlersCount: number;
    checkedInChildrenCount: number;
    checkedInTeen13Count: number;
    checkedInTeen14Count: number;
    checkedInTeen15Count: number;
    checkedInTeen16To18Count: number;
}
