'use client';

import dynamic from 'next/dynamic';
import { useModalStore } from '@/stores/useModalStore';

const ShowerBookingModal = dynamic(() => import('@/components/modals/ShowerBookingModal').then((m) => m.ShowerBookingModal));
const LaundryBookingModal = dynamic(() => import('@/components/modals/LaundryBookingModal').then((m) => m.LaundryBookingModal));
const BicycleRepairBookingModal = dynamic(() => import('@/components/modals/BicycleRepairBookingModal').then((m) => m.BicycleRepairBookingModal));
const HaircutBookingModal = dynamic(() => import('@/components/modals/HaircutBookingModal').then((m) => m.HaircutBookingModal));
const DailyNoteModal = dynamic(() => import('@/components/modals/DailyNoteModal').then((m) => m.DailyNoteModal));

export function ModalContainer() {
    const { showerPickerGuest, laundryPickerGuest, bicyclePickerGuest, haircutPickerGuest, notePickerContext } = useModalStore();

    return (
        <>
            {showerPickerGuest && <ShowerBookingModal />}
            {laundryPickerGuest && <LaundryBookingModal />}
            {bicyclePickerGuest && <BicycleRepairBookingModal />}
            {haircutPickerGuest && <HaircutBookingModal />}
            {notePickerContext && <DailyNoteModal />}
        </>
    );
}
