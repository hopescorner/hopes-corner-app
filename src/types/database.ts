// Database type definitions matching Supabase schema

// Enums
export type GenderEnum = 'Male' | 'Female' | 'Unknown' | 'Non-binary';
export type AgeGroupEnum = 'Adult 18-59' | 'Senior 60+' | 'Child 0-17';
export type HousingStatusEnum = 'Unhoused' | 'Housed' | 'Temp. shelter' | 'RV or vehicle';
export type LaundryStatusEnum = 'waiting' | 'washer' | 'dryer' | 'done' | 'picked_up' | 'pending' | 'transported' | 'returned' | 'offsite_picked_up' | 'cancelled' | 'no_show' | 'waitlisted';
export type BicycleRepairStatusEnum = 'pending' | 'in_progress' | 'done';
export type DonationTypeEnum = 'Protein' | 'Carbs' | 'Vegetables' | 'Fruit' | 'Veggie Protein' | 'Deli Foods' | 'Pastries' | 'School Lunch';
export type LaPlazaCategoryEnum = 'Bakery' | 'Beverages' | 'Dairy' | 'Meat' | 'Mix' | 'Nonfood' | 'Prepared/Perishable' | 'Produce';
export type MealTypeEnum = 'guest' | 'extra' | 'rv' | 'shelter' | 'united_effort' | 'day_worker' | 'lunch_bag';
export type ShowerStatusEnum = 'booked' | 'waitlisted' | 'done' | 'cancelled' | 'no_show';
export type HaircutStatusEnum = 'assigned' | 'waiting' | 'done' | 'cancelled' | 'no_show';
export type DailyNoteServiceType = 'meals' | 'showers' | 'laundry' | 'general';

// Core types
export interface Guest {
    id: string;
    external_id: string;
    first_name: string;
    last_name: string;
    full_name: string;
    preferred_name?: string;
    housing_status: HousingStatusEnum;
    age_group: AgeGroupEnum;
    gender: GenderEnum;
    location: string;
    notes?: string;
    bicycle_description?: string;
    ban_reason?: string;
    banned_at?: string;
    banned_until?: string;
    banned_from_meals?: boolean;
    banned_from_shower?: boolean;
    banned_from_laundry?: boolean;
    banned_from_bicycle?: boolean;
    shelter_guest?: boolean;
    created_at: string;
    updated_at: string;
}

export interface MealAttendance {
    id: string;
    guest_id?: string;
    picked_up_by_guest_id?: string;
    meal_type: MealTypeEnum;
    quantity: number;
    served_on: string;
    recorded_at: string;
    notes?: string;
    created_at: string;
    updated_at: string;
}

export interface GuestFamily {
    id: string;
    primary_guest_id: string;
    enrolled_in_family_meal: boolean;
    created_at: string;
    updated_at: string;
}

export interface GuestFamilyMember {
    id: string;
    family_id: string;
    guest_id: string;
    created_at: string;
}

export interface FamilyMealDistribution {
    id: string;
    family_id: string;
    meals_per_member: number;
    member_count_snapshot: number;
    total_meals: number;
    served_on: string;
    recorded_at: string;
    notes?: string;
    created_at: string;
    updated_at: string;
}

export interface ShowerReservation {
    id: string;
    guest_id: string;
    scheduled_for: string;
    scheduled_time?: string;
    status: ShowerStatusEnum;
    waitlist_position?: number;
    note?: string;
    created_at: string;
    updated_at: string;
}

export interface LaundryBooking {
    id: string;
    guest_id: string;
    scheduled_for: string;
    slot_label?: string;
    laundry_type: 'onsite' | 'offsite';
    bag_number?: string;
    status: LaundryStatusEnum;
    note?: string;
    created_at: string;
    updated_at: string;
}

export interface BicycleRepair {
    id: string;
    guest_id?: string;
    requested_at: string;
    repair_type?: string;
    repair_types: string[];
    completed_repairs: string[];
    notes?: string;
    status: BicycleRepairStatusEnum;
    priority: number;
    completed_at?: string;
    updated_at: string;
}

export interface HolidayVisit {
    id: string;
    guest_id: string;
    served_at: string;
    created_at: string;
}

export interface HaircutVisit {
    id: string;
    guest_id: string;
    served_at: string;
    service_date?: string;
    slot_time?: string;
    stylist_name?: string;
    status: HaircutStatusEnum;
    notes?: string | null;
    photo_waiver_signed_at?: string | null;
    before_photo_captured?: boolean;
    after_photo_captured?: boolean;
    created_at: string;
    updated_at?: string;
}

export interface HaircutPhotoWaiver {
    id: string;
    haircut_visit_id: string;
    guest_id: string;
    guest_printed_name: string;
    consent_version: string;
    consent_text: string;
    signature_data_url: string;
    signed_at: string;
    before_photo_data_url?: string | null;
    before_photo_filename?: string | null;
    before_photo_captured_at?: string | null;
    after_photo_data_url?: string | null;
    after_photo_filename?: string | null;
    after_photo_captured_at?: string | null;
    recorded_by?: string | null;
    created_at: string;
    updated_at: string;
}

export interface ItemDistributed {
    id: string;
    guest_id: string;
    item_key: string;
    distributed_at: string;
    created_at: string;
}

export interface Donation {
    id: string;
    donation_type: DonationTypeEnum;
    item_name: string;
    trays: number;
    weight_lbs: number;
    density?: 'light' | 'medium' | 'high';
    servings?: number;
    temperature?: string;
    donor: string;
    donated_at: string;
    date_key?: string;
    created_at: string;
    updated_at: string;
}

export interface LaPlazaDonation {
    id: string;
    category: LaPlazaCategoryEnum;
    weight_lbs: number;
    notes?: string;
    received_at: string;
    date_key?: string;
    created_at: string;
    updated_at: string;
}

export interface ServiceWaiver {
    id: string;
    guest_id: string;
    service_type: 'shower' | 'laundry';
    signed_at: string;
    dismissed_at?: string;
    dismissed_by_user_id?: string;
    dismissed_reason?: string;
    created_at: string;
    updated_at: string;
}

export type ReminderServiceType = 'shower' | 'laundry' | 'bicycle' | 'all';

export interface GuestReminder {
    id: string;
    guest_id: string;
    message: string;
    applies_to: ReminderServiceType[];
    created_by?: string;
    dismissed_at?: string;
    dismissed_by?: string;
    created_at: string;
    updated_at: string;
}

export interface GuestWarning {
    id: string;
    guest_id: string;
    warning_text: string;
    severity: 'low' | 'medium' | 'high';
    created_by?: string;
    created_at: string;
    expires_at?: string;
}

export interface DailyNote {
    id: string;
    note_date: string;
    note_end_date?: string | null;
    service_type: DailyNoteServiceType;
    note_text: string;
    created_by: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface DailyNoteRow {
    id: string;
    note_date: string;
    note_end_date?: string | null;
    service_type: DailyNoteServiceType;
    note_text: string;
    created_by: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

export type WeatherConditionCategory = 'sunny' | 'cloudy' | 'rain' | 'fog' | 'snow' | 'other';

export interface DailyWeather {
    id: string;
    date: string;
    location: string;
    tempHigh: number;
    tempLow: number;
    tempUnit: string;
    weatherCode: number | null;
    condition: string;
    conditionCategory: WeatherConditionCategory;
    precipitationSum: number;
    hasRain: boolean;
    createdAt?: string;
    updatedAt?: string;
}

export interface DailyWeatherRow {
    id: string;
    date: string;
    location: string;
    temp_high: number | string;
    temp_low: number | string;
    temp_unit: string;
    weather_code: number | null;
    condition: string;
    condition_category: WeatherConditionCategory;
    precipitation_sum: number | string;
    has_rain: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface DailyHeadline {
    id: string;
    date: string;
    rank: number;
    headline: string;
    source: string;
    url: string | null;
    publishedAt: string | null;
    createdAt?: string;
    updatedAt?: string;
}

export interface DailyHeadlineRow {
    id: string;
    date: string;
    rank: number;
    headline: string;
    source: string;
    url: string | null;
    published_at: string | null;
    created_at?: string;
    updated_at?: string;
}

export interface GuestProxy {
    id: string;
    guest_id: string;
    proxy_guest_id: string;
    relationship?: string;
    created_at: string;
}

export interface BlockedSlot {
    id: string;
    slot_type: 'shower' | 'laundry';
    slot_date: string;
    slot_time: string;
    reason?: string;
    created_at: string;
}

export interface AppSettings {
    id: string;
    site_name: string;
    max_onsite_laundry_slots: number;
    enable_offsite_laundry: boolean;
    auto_meal_additions_enabled: boolean;
    ui_density: string;
    show_charts: boolean;
    default_report_days: number;
    donation_autofill: boolean;
    default_donation_type: DonationTypeEnum;
    targets: {
        monthlyMeals: number;
        yearlyMeals: number;
        monthlyShowers: number;
        yearlyShowers: number;
        monthlyLaundry: number;
        yearlyLaundry: number;
        monthlyBicycles: number;
        yearlyBicycles: number;
        monthlyHaircuts: number;
        yearlyHaircuts: number;
        monthlyHolidays: number;
        yearlyHolidays: number;
    };
    created_at: string;
    updated_at: string;
}

// Extended types with relations
export interface GuestWithRelations extends Guest {
    warnings?: GuestWarning[];
    proxies?: GuestProxy[];
    linked_guests?: Guest[];
    reminders?: GuestReminder[];
    family?: GuestFamily;
}

export interface Database {
    public: {
        Tables: {
            shower_reservations: {
                Row: {
                    id: string;
                    guest_id: string;
                    scheduled_for: string | null;
                    scheduled_time: string | null;
                    status: ShowerStatusEnum | null;
                    waitlist_position?: number | null;
                    note?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Insert: {
                    id?: string;
                    guest_id: string;
                    scheduled_for?: string | null;
                    scheduled_time?: string | null;
                    status?: ShowerStatusEnum | null;
                    waitlist_position?: number | null;
                    note?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: Partial<Database['public']['Tables']['shower_reservations']['Insert']>;
            };
            laundry_bookings: {
                Row: {
                    id: string;
                    guest_id: string;
                    scheduled_for: string | null;
                    slot_label: string | null;
                    laundry_type: 'onsite' | 'offsite';
                    bag_number: string | null;
                    status: LaundryStatusEnum;
                    note?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Insert: {
                    id?: string;
                    guest_id: string;
                    scheduled_for?: string | null;
                    slot_label?: string | null;
                    laundry_type: 'onsite' | 'offsite';
                    bag_number?: string | null;
                    status?: LaundryStatusEnum;
                    note?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: Partial<Database['public']['Tables']['laundry_bookings']['Insert']>;
            };
            guests: {
                Row: {
                    id: string;
                    external_id: string;
                    first_name: string | null;
                    last_name: string | null;
                    full_name: string | null;
                    preferred_name?: string | null;
                    housing_status?: string | null;
                    age_group?: string | null;
                    gender?: string | null;
                    location?: string | null;
                    notes?: string | null;
                    bicycle_description?: string | null;
                    ban_reason?: string | null;
                    banned_at?: string | null;
                    banned_until?: string | null;
                    banned_from_meals?: boolean | null;
                    banned_from_shower?: boolean | null;
                    banned_from_laundry?: boolean | null;
                    banned_from_bicycle?: boolean | null;
                    created_at?: string;
                    updated_at?: string;
                };
            };
            meal_attendance: {
                Row: {
                    id: string;
                    guest_id: string;
                    deduplication_key?: string | null;
                    picked_up_by_guest_id?: string | null;
                    meal_type: MealTypeEnum | string;
                    quantity?: number;
                    served_on?: string | null;
                    recorded_at?: string | null;
                    notes?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
            };
            bicycle_repairs: {
                Row: {
                    id: string;
                    guest_id?: string | null;
                    requested_at: string;
                    repair_type?: string | null;
                    repair_types?: string[] | null;
                    completed_repairs?: string[] | null;
                    notes?: string | null;
                    status: BicycleRepairStatusEnum | string;
                    priority?: number | null;
                    completed_at?: string | null;
                    updated_at?: string;
                };
            };
            haircut_visits: {
                Row: {
                    id: string;
                    guest_id: string;
                    served_at: string;
                    service_date?: string | null;
                    slot_time?: string | null;
                    stylist_name?: string | null;
                    status?: HaircutStatusEnum | null;
                    notes?: string | null;
                    photo_waiver_signed_at?: string | null;
                    before_photo_captured?: boolean | null;
                    after_photo_captured?: boolean | null;
                    created_at?: string;
                    updated_at?: string;
                };
            };
            haircut_photo_waivers: {
                Row: HaircutPhotoWaiver;
                Insert: Omit<HaircutPhotoWaiver, 'id' | 'created_at' | 'updated_at'> & {
                    id?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: Partial<Omit<HaircutPhotoWaiver, 'id' | 'created_at' | 'updated_at'>>;
            };
            holiday_visits: {
                Row: {
                    id: string;
                    guest_id: string;
                    served_at: string;
                    created_at?: string;
                };
            };
        };
    };
}

