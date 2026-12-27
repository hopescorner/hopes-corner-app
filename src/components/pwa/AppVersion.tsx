'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import { Sparkles } from 'lucide-react';
import { APP_VERSION, hasUnseenUpdates } from '@/lib/utils/appVersion';
import { getAnniversaryDetails, getYearInReviewDetails, openAnniversaryPinata, openYearInReview, subscribeToPacificDate } from '@/lib/seasonal';
import { preloadYearInReviewStats } from '@/lib/yearInReviewStats';
import { todayPacificDateString } from '@/lib/utils/date';
import { WhatsNewModal } from '@/components/modals/WhatsNewModal';

export function AppVersion() {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const anniversary = getAnniversaryDetails(date);
    const yearInReview = getYearInReviewDetails(date);
    const [showModal, setShowModal] = useState(false);
    const [hasUpdates, setHasUpdates] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => {
            setHasUpdates(hasUnseenUpdates());
        }, 0);
        return () => clearTimeout(timer);
    }, []);

    const handleOpenModal = () => {
        setShowModal(true);
    };

    const handleCloseModal = () => {
        setShowModal(false);
        setHasUpdates(false);
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
                <span>v{APP_VERSION}</span>
                <span className="text-slate-300">•</span>
                <button
                    onClick={handleOpenModal}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full transition-colors ${hasUpdates
                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                        : 'text-slate-500 hover:text-emerald-600 hover:bg-slate-100'
                        }`}
                >
                    <Sparkles size={12} className={hasUpdates ? 'text-emerald-500' : ''} />
                    <span>What&apos;s New</span>
                    {hasUpdates && (
                        <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                    )}
                </button>
                {anniversary && (
                    <>
                        <span className="text-slate-300">•</span>
                        <button
                            type="button"
                            onClick={openAnniversaryPinata}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 transition-colors hover:bg-amber-200"
                        >
                            <span aria-hidden="true">🪅</span>
                            <span>{anniversary.turningLabel}</span>
                        </button>
                    </>
                )}
                {yearInReview && (
                    <>
                        <span className="text-slate-300">•</span>
                        <button
                            type="button"
                            onClick={() => openYearInReview(yearInReview.year)}
                            onMouseEnter={() => preloadYearInReviewStats(yearInReview.year)}
                            onFocus={() => preloadYearInReviewStats(yearInReview.year)}
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-600"
                        >
                            <Sparkles size={12} aria-hidden="true" />
                            <span>Year in Review</span>
                        </button>
                    </>
                )}
            </div>

            <WhatsNewModal isOpen={showModal} onClose={handleCloseModal} />
        </>
    );
}
