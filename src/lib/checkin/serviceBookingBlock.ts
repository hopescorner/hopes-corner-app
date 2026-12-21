import type { TodayServiceStatus } from '@/stores/selectors/todayStatusSelectors';
import { getGuestBanDetails, type GuestBanInput } from '@/lib/utils/banUtils';
import { formatSlotStartTime } from '@/lib/utils/serviceSlots';

type BookableGuest = GuestBanInput & {
    name?: string;
    firstName?: string;
    preferredName?: string;
    shelterGuest?: boolean;
    shelter_guest?: boolean;
};

const FINISHED_STATUSES = new Set(['done', 'picked_up', 'offsite_picked_up']);

/**
 * Why a guest cannot be booked for a shower or laundry right now, or null when
 * they can. Checks follow the same order as the guest card's buttons.
 */
export function getServiceBookingBlock(
    guest: BookableGuest,
    service: 'shower' | 'laundry',
    status?: TodayServiceStatus,
    laundryLimitReached = false,
): string | null {
    const name = guest.preferredName || guest.firstName || guest.name || 'This guest';
    const isBooked = service === 'shower' ? status?.hasShower : status?.hasLaundry;
    if (isBooked) {
        const record = service === 'shower' ? status?.showerRecord : status?.laundryRecord;
        if (record?.status === 'waitlisted') return `${name} is already on the ${service} waitlist`;
        if (record && FINISHED_STATUSES.has(record.status)) return `${name} already had ${service === 'shower' ? 'a shower' : 'laundry'} today`;
        const time = formatSlotStartTime(record?.time);
        return `${name} already has ${service === 'shower' ? 'a shower' : 'laundry'} booked${time ? ` at ${time}` : ' today'}`;
    }
    if (getGuestBanDetails(guest).programs.find((program) => program.key === service)?.isBanned) {
        return `${name} is banned from ${service === 'shower' ? 'showers' : 'laundry'}`;
    }
    if (guest.shelterGuest || guest.shelter_guest) return 'Shower and laundry services provided at shelter.';
    if (service === 'laundry' && laundryLimitReached) {
        return `${name} has reached this week's laundry limit. They can book again on Monday.`;
    }
    return null;
}
