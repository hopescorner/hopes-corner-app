'use client';

import React from 'react';
import { X } from 'lucide-react';
import { SlotBlockManager } from './SlotBlockManager';

interface SlotBlockModalProps {
    isOpen: boolean;
    onClose: () => void;
    serviceType: 'shower' | 'laundry';
}

export const SlotBlockModal: React.FC<SlotBlockModalProps> = ({
    isOpen,
    onClose,
    serviceType,
}) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div
                className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex shrink-0 items-center justify-between p-4 border-b">
                    <h2 className="text-xl font-bold">
                        Manage {serviceType === 'shower' ? 'Shower' : 'Laundry'} Slots
                    </h2>
                    <button
                        onClick={onClose}
                        className="min-h-11 min-w-11 p-2 hover:bg-slate-100 rounded-full transition-colors"
                        aria-label="Close"
                    >
                        <X className="w-5 h-5 text-slate-500" />
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-6">
                    <SlotBlockManager serviceType={serviceType} />
                </div>
            </div>
        </div>
    );
};
