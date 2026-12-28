export interface YearInReviewStats {
    year: number;
    /** Inclusive start of the reporting range (YYYY-MM-DD, Jan 1). */
    startDate: string;
    /** Inclusive end of the reporting range (YYYY-MM-DD, today Pacific). */
    endDate: string;
    mealsServed: number;
    /** Subset of mealsServed distributed through the Family Meal Program. */
    familyMeals: number;
    familyHouseholds: number;
    showersGiven: number;
    laundryLoads: number;
    bikesRepaired: number;
    haircutsGiven: number;
    holidayToys: number;
    holidayFamilies: number;
    holidayGiftCards: number;
}
