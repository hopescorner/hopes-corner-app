'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Camera,
    CheckCircle2,
    Download,
    Expand,
    FileCheck2,
    Loader2,
    Lock,
    ShieldCheck,
    Trash2,
    Upload,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { SignaturePad } from './SignaturePad';
import { useServicesStore, type HaircutRecord } from '@/stores/useServicesStore';
import {
    HAIRCUT_PHOTO_WAIVER_TEXT,
    HAIRCUT_PHOTO_WAIVER_VERSION,
    buildHaircutPhotoFilename,
    displayHaircutSlotTime,
} from '@/lib/utils/haircutSlots';
import { pacificDateStringFrom } from '@/lib/utils/date';
import { compressPhotoFile } from '@/lib/utils/imageCompression';
import type { HaircutMediaDto } from '@/lib/haircuts/mediaApi';

interface HaircutMediaModalProps {
    isOpen: boolean;
    record: HaircutRecord | null;
    guestName: string;
    readOnly?: boolean;
    onClose: () => void;
}

export function HaircutMediaModal({
    isOpen,
    record,
    guestName,
    readOnly = false,
    onClose,
}: HaircutMediaModalProps) {
    const services = useServicesStore();
    const patchHaircutMediaFlags = services?.patchHaircutMediaFlags;

    const dialogRef = useRef<HTMLDialogElement>(null);
    const pressedOutsideRef = useRef(false);
    const beforeTakeRef = useRef<HTMLInputElement>(null);
    const beforeUploadRef = useRef<HTMLInputElement>(null);
    const afterTakeRef = useRef<HTMLInputElement>(null);
    const afterUploadRef = useRef<HTMLInputElement>(null);

    const [media, setMedia] = useState<HaircutMediaDto | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [printedName, setPrintedName] = useState(guestName);
    const [agreed, setAgreed] = useState(false);
    const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
    const [isSavingWaiver, setIsSavingWaiver] = useState(false);
    const [uploadingSlot, setUploadingSlot] = useState<'before' | 'after' | null>(null);
    const [deletingTarget, setDeletingTarget] = useState<'before' | 'after' | 'all' | null>(null);
    const [confirmRevoke, setConfirmRevoke] = useState(false);
    const [showSignaturePreview, setShowSignaturePreview] = useState(false);
    const [expandedPhoto, setExpandedPhoto] = useState<'before' | 'after' | null>(null);

    const fetchMedia = useCallback(async (visitId: string) => {
        setIsLoading(true);
        setLoadError(null);
        try {
            const response = await fetch(`/api/haircuts/${visitId}/media`);
            const body = (await response.json()) as { media?: HaircutMediaDto | null; error?: string };
            if (!response.ok) {
                throw new Error(body.error || 'Unable to load photo waiver details');
            }
            setMedia(body.media ?? null);
        } catch (error: any) {
            setLoadError(error?.message || 'Unable to load photo waiver details');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!isOpen || !record?.id) return;
        setPrintedName(guestName);
        setAgreed(false);
        setSignatureDataUrl(null);
        setConfirmRevoke(false);
        setShowSignaturePreview(false);
        setExpandedPhoto(null);
        void fetchMedia(record.id);
    }, [isOpen, record?.id, guestName, fetchMedia]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || !isOpen || !record) return;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        return () => {
            if (typeof dialog.close === 'function') {
                if (dialog.open) dialog.close();
            } else {
                dialog.removeAttribute('open');
            }
        };
    }, [isOpen, record]);

    if (!isOpen || !record) return null;

    const syncFlagsFromDto = (nextMedia: HaircutMediaDto | null) => {
        patchHaircutMediaFlags(record.id, {
            photoWaiverSignedAt: nextMedia?.signedAt ?? null,
            beforePhotoCaptured: Boolean(nextMedia?.beforePhotoDataUrl),
            afterPhotoCaptured: Boolean(nextMedia?.afterPhotoDataUrl),
        });
    };

    const handleSaveWaiver = async (e: React.FormEvent) => {
        e.preventDefault();
        if (readOnly || isSavingWaiver) return;
        if (!printedName.trim()) {
            toast.error('Please enter the guest printed name');
            return;
        }
        if (!agreed) {
            toast.error('Please confirm the guest agreed to the photo release');
            return;
        }
        if (!signatureDataUrl) {
            toast.error('Please capture the guest signature');
            return;
        }

        setIsSavingWaiver(true);
        try {
            const response = await fetch(`/api/haircuts/${record.id}/media`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    guestPrintedName: printedName.trim(),
                    consentVersion: HAIRCUT_PHOTO_WAIVER_VERSION,
                    consentText: HAIRCUT_PHOTO_WAIVER_TEXT,
                    signatureDataUrl,
                }),
            });
            const body = (await response.json()) as { media?: HaircutMediaDto | null; error?: string };
            if (!response.ok || !body.media) {
                throw new Error(body.error || 'Failed to save photo waiver');
            }
            setMedia(body.media);
            syncFlagsFromDto(body.media);
            toast.success('Photo waiver signed and saved');
        } catch (error: any) {
            toast.error(error?.message || 'Failed to save photo waiver');
        } finally {
            setIsSavingWaiver(false);
        }
    };

    const handlePhotoFileSelected = async (
        slot: 'before' | 'after',
        event: React.ChangeEvent<HTMLInputElement>,
    ) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || readOnly) return;
        if (!media) {
            toast.error('Please complete the signed photo waiver first.');
            return;
        }

        setUploadingSlot(slot);
        try {
            const compressedDataUrl = await compressPhotoFile(file);
            const payload =
                slot === 'before'
                    ? { beforePhotoDataUrl: compressedDataUrl }
                    : { afterPhotoDataUrl: compressedDataUrl };

            const response = await fetch(`/api/haircuts/${record.id}/media`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const body = (await response.json()) as { media?: HaircutMediaDto | null; error?: string };
            if (!response.ok || !body.media) {
                throw new Error(body.error || `Failed to save ${slot} photo`);
            }
            setMedia(body.media);
            syncFlagsFromDto(body.media);
            toast.success(`${slot === 'before' ? 'Before' : 'After'} photo saved`);
        } catch (error: any) {
            toast.error(error?.message || `Failed to save ${slot} photo`);
        } finally {
            setUploadingSlot(null);
        }
    };

    const handleDeleteTarget = async (target: 'before' | 'after' | 'all') => {
        if (readOnly || deletingTarget) return;
        setDeletingTarget(target);
        try {
            const response = await fetch(`/api/haircuts/${record.id}/media?target=${target}`, {
                method: 'DELETE',
            });
            const body = (await response.json()) as { media?: HaircutMediaDto | null; error?: string };
            if (!response.ok) {
                throw new Error(body.error || 'Failed to remove media');
            }
            const nextMedia = body.media ?? null;
            setMedia(nextMedia);
            syncFlagsFromDto(nextMedia);
            setConfirmRevoke(false);
            if (target === 'all') {
                toast.success('Photo waiver revoked and photos deleted');
            } else {
                toast.success(`${target === 'before' ? 'Before' : 'After'} photo removed`);
            }
        } catch (error: any) {
            toast.error(error?.message || 'Failed to remove media');
        } finally {
            setDeletingTarget(null);
        }
    };

    const isOutsideDialog = (event: React.PointerEvent<HTMLDialogElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        return (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        );
    };

    const recordDate = record.serviceDate || record.dateKey || pacificDateStringFrom(record.date);

    const slotSummary = [
        record.slotTime ? displayHaircutSlotTime(record.slotTime) : 'Waiting List',
        record.stylistName,
    ]
        .filter(Boolean)
        .join(' · ');

    const renderPhotoCard = (slot: 'before' | 'after') => {
        const isBefore = slot === 'before';
        const title = isBefore ? 'Before Photo' : 'After Photo';
        const photoUrl = isBefore ? media?.beforePhotoDataUrl : media?.afterPhotoDataUrl;
        const storedFilename = isBefore ? media?.beforePhotoFilename : media?.afterPhotoFilename;
        const photoFilename =
            storedFilename ||
            buildHaircutPhotoFilename(media?.guestPrintedName || guestName, recordDate, slot, photoUrl);
        const capturedAt = isBefore ? media?.beforePhotoCapturedAt : media?.afterPhotoCapturedAt;
        const takeRef = isBefore ? beforeTakeRef : afterTakeRef;
        const uploadRef = isBefore ? beforeUploadRef : afterUploadRef;
        const isUploading = uploadingSlot === slot;
        const isLocked = !media;

        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
                    {photoUrl ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800">
                            <CheckCircle2 size={12} aria-hidden="true" />
                            Captured
                        </span>
                    ) : isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            <Lock size={11} aria-hidden="true" />
                            Waiver required
                        </span>
                    ) : (
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Not captured yet
                        </span>
                    )}
                </div>

                {photoUrl ? (
                    <div className="space-y-2.5">
                        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                            <img
                                src={photoUrl}
                                alt={`${guestName} ${slot} haircut`}
                                className={
                                    expandedPhoto === slot
                                        ? 'max-h-[420px] w-full object-contain'
                                        : 'h-48 w-full object-cover'
                                }
                            />
                        </div>
                        <p
                            title={photoFilename}
                            className="truncate rounded-lg bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300"
                        >
                            {photoFilename}
                        </p>
                        {capturedAt && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Saved {new Date(capturedAt).toLocaleString()}
                            </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setExpandedPhoto(expandedPhoto === slot ? null : slot)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            >
                                <Expand size={13} aria-hidden="true" />
                                {expandedPhoto === slot ? 'Compact' : 'Full Size'}
                            </button>
                            <a
                                href={photoUrl}
                                download={photoFilename}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            >
                                <Download size={13} aria-hidden="true" />
                                Download
                            </a>
                            {!readOnly && (
                                <>
                                    <button
                                        type="button"
                                        disabled={isUploading}
                                        onClick={() => uploadRef.current?.click()}
                                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                                    >
                                        <Upload size={13} aria-hidden="true" />
                                        Replace
                                    </button>
                                    <button
                                        type="button"
                                        disabled={deletingTarget === slot}
                                        onClick={() => void handleDeleteTarget(slot)}
                                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                                    >
                                        <Trash2 size={13} aria-hidden="true" />
                                        Remove
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-900/50">
                        <Camera size={24} className="mb-2 text-slate-400" aria-hidden="true" />
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {isLocked
                                ? 'Sign the optional photo waiver above to enable photo capture.'
                                : `Take or upload a ${slot} photo.`}
                        </p>
                        {!readOnly && !isLocked && (
                            <div className="mt-3 flex flex-wrap justify-center gap-2">
                                <button
                                    type="button"
                                    disabled={isUploading}
                                    onClick={() => takeRef.current?.click()}
                                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                                    Take Photo
                                </button>
                                <button
                                    type="button"
                                    disabled={isUploading}
                                    onClick={() => uploadRef.current?.click()}
                                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                >
                                    <Upload size={14} />
                                    Upload
                                </button>
                            </div>
                        )}
                    </div>
                )}

                <input
                    ref={takeRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label={`Take ${slot} photo`}
                    className="hidden"
                    onChange={(e) => void handlePhotoFileSelected(slot, e)}
                />
                <input
                    ref={uploadRef}
                    type="file"
                    accept="image/*"
                    aria-label={`Upload ${slot} photo`}
                    className="hidden"
                    onChange={(e) => void handlePhotoFileSelected(slot, e)}
                />
            </div>
        );
    };

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="haircut-media-title"
            {...({ closedby: 'any' } as Record<string, string>)}
            onClose={onClose}
            onPointerDown={(e) => {
                pressedOutsideRef.current = isOutsideDialog(e);
            }}
            onPointerUp={(e) => {
                if (pressedOutsideRef.current && isOutsideDialog(e)) {
                    onClose();
                }
                pressedOutsideRef.current = false;
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-3xl max-h-[92vh] max-h-[92dvh] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-xs open:flex open:flex-col overflow-hidden dark:bg-slate-900 dark:text-slate-100"
        >
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 bg-emerald-50/70 px-4 sm:px-6 py-4 dark:border-slate-800 dark:bg-emerald-950/40">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
                        <FileCheck2 size={22} aria-hidden="true" />
                    </div>
                    <div>
                        <h1 id="haircut-media-title" className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
                            Photo Waiver & Before/After Photos
                        </h1>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            {guestName} {slotSummary ? `· ${slotSummary}` : ''}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close photo waiver modal"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    Optional photo release — most guests choose not to participate. Complete this only if the guest wants their before and after photos taken.
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm font-medium text-slate-500">
                        <Loader2 size={18} className="animate-spin text-emerald-600" />
                        Loading waiver status…
                    </div>
                ) : loadError ? (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        <p className="font-semibold">{loadError}</p>
                        <button
                            type="button"
                            onClick={() => void fetchMedia(record.id)}
                            className="mt-2 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700"
                        >
                            Retry
                        </button>
                    </div>
                ) : (
                    <>
                        {media ? (
                            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3 dark:border-emerald-800 dark:bg-emerald-950/40">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <ShieldCheck size={20} className="text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                                        <div>
                                            <p className="text-sm font-extrabold text-emerald-900 dark:text-emerald-100">
                                                Photo Waiver Signed
                                            </p>
                                            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-200">
                                                Signed by {media.guestPrintedName} · {new Date(media.signedAt).toLocaleString()}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setShowSignaturePreview((prev) => !prev)}
                                            className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-800 dark:text-emerald-200"
                                        >
                                            {showSignaturePreview ? 'Hide Signature' : 'View Signature'}
                                        </button>
                                        {!readOnly && !confirmRevoke && (
                                            <button
                                                type="button"
                                                onClick={() => setConfirmRevoke(true)}
                                                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-800 dark:text-red-300"
                                            >
                                                Revoke & Delete Photos
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {showSignaturePreview && (
                                    <div className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-800">
                                        <img
                                            src={media.signatureDataUrl}
                                            alt={`Signature of ${media.guestPrintedName}`}
                                            className="max-h-32 w-auto object-contain"
                                        />
                                    </div>
                                )}

                                {confirmRevoke && !readOnly && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
                                        <span className="font-semibold">
                                            Permanently delete the signed waiver and any captured photos?
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setConfirmRevoke(false)}
                                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-700"
                                            >
                                                Keep
                                            </button>
                                            <button
                                                type="button"
                                                disabled={deletingTarget === 'all'}
                                                onClick={() => void handleDeleteTarget('all')}
                                                className="rounded-lg bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-700 disabled:opacity-50"
                                            >
                                                {deletingTarget === 'all' ? 'Deleting…' : 'Confirm Delete'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : readOnly ? (
                            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-medium text-slate-600">
                                No photo waiver was signed for this haircut.
                            </div>
                        ) : (
                            <form onSubmit={(e) => void handleSaveWaiver(e)} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4 dark:border-slate-700 dark:bg-slate-800/40">
                                <div className="space-y-1.5">
                                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                                        Photo Release Consent ({HAIRCUT_PHOTO_WAIVER_VERSION})
                                    </h2>
                                    <p className="rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                        {HAIRCUT_PHOTO_WAIVER_TEXT}
                                    </p>
                                </div>

                                <div>
                                    <label htmlFor="waiver-printed-name" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                        Guest Printed Name
                                    </label>
                                    <input
                                        id="waiver-printed-name"
                                        type="text"
                                        value={printedName}
                                        onChange={(e) => setPrintedName(e.target.value)}
                                        placeholder="Enter guest name"
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px] font-medium dark:border-slate-700 dark:bg-slate-900"
                                    />
                                </div>

                                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer dark:text-slate-200">
                                    <input
                                        type="checkbox"
                                        checked={agreed}
                                        onChange={(e) => setAgreed(e.target.checked)}
                                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    <span>
                                        Guest understands photos are optional and voluntarily agrees to this photo release waiver.
                                    </span>
                                </label>

                                <SignaturePad onChange={setSignatureDataUrl} disabled={isSavingWaiver} />

                                <div className="flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={isSavingWaiver || !agreed || !signatureDataUrl || !printedName.trim()}
                                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {isSavingWaiver ? <Loader2 size={16} className="animate-spin" /> : <FileCheck2 size={16} />}
                                        {isSavingWaiver ? 'Saving Waiver…' : 'Sign & Save Photo Waiver'}
                                    </button>
                                </div>
                            </form>
                        )}

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            {renderPhotoCard('before')}
                            {renderPhotoCard('after')}
                        </div>
                    </>
                )}
            </div>

            <div className="flex shrink-0 items-center justify-end border-t border-slate-100 bg-slate-50 px-4 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-xl px-5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                    Done
                </button>
            </div>
        </dialog>
    );
}
