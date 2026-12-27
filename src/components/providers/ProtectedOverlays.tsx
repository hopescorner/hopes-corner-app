'use client';

import { useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { getAnniversaryDetails, getYearInReviewDetails, subscribeToPacificDate } from '@/lib/seasonal';
import { todayPacificDateString } from '@/lib/utils/date';

const ModalContainer = dynamic(
    () => import('@/components/modals/ModalContainer').then((module) => module.ModalContainer),
    { ssr: false },
);

const AnniversaryPinata = dynamic(
    () => import('@/components/seasonal/AnniversaryPinata').then((module) => module.AnniversaryPinata),
    { ssr: false },
);

const YearInReview = dynamic(
    () => import('@/components/seasonal/YearInReview').then((module) => module.YearInReview),
    { ssr: false },
);

export function ProtectedOverlays() {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const anniversary = getAnniversaryDetails(date);
    const yearInReview = getYearInReviewDetails(date);

    return (
        <>
            <ModalContainer />
            {anniversary && <AnniversaryPinata key={anniversary.year} />}
            {yearInReview && <YearInReview key={yearInReview.year} />}
        </>
    );
}
