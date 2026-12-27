'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { YEAR_IN_REVIEW_OPEN_EVENT, getAnniversaryDetails, getYearInReviewDetails, subscribeToPacificDate } from '@/lib/seasonal';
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
    // The recap is click-only: its code and data load on first footer click, never on page load.
    const [yearInReviewRequested, setYearInReviewRequested] = useState(false);

    const yearInReviewYear = yearInReview?.year;
    useEffect(() => {
        if (yearInReviewYear === undefined) return;
        const onOpen = () => setYearInReviewRequested(true);
        window.addEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
        return () => window.removeEventListener(YEAR_IN_REVIEW_OPEN_EVENT, onOpen);
    }, [yearInReviewYear]);

    return (
        <>
            <ModalContainer />
            {anniversary && <AnniversaryPinata key={anniversary.year} />}
            {yearInReview && yearInReviewRequested && (
                <YearInReview key={yearInReview.year} autoOpen />
            )}
        </>
    );
}
