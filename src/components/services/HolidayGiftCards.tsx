'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode, Printer, X, Flashlight, FlashlightOff } from 'lucide-react';
import { HOLIDAY_EVENT_YEAR } from '@/lib/holiday/constants';
import { MAX_HOLIDAY_CARD_COUNT } from '@/lib/holiday/validation';
import { cardNumberError } from '@/lib/holiday/distribution';
import { findTorchTrack, setTrackTorch, type TorchCapableTrack } from '@/lib/holiday/cameraTorch';
import { HOLIDAY_CARD_BRAND_NAMES, HOLIDAY_CARD_OPTIONS, MAX_CUSTOM_CARD_NAME_LENGTH } from '@/lib/holiday/giftCardBrands';
import { HolidayCardBrandPicker } from './HolidayCardBrandPicker';
import type { HolidayCardBrand, HolidayCardNumbers, HolidayCustomCard, HolidayCardRecord, HolidayRegistration } from '@/types/holiday';

export async function loadCardRecords(signal: AbortSignal, id?: string): Promise<HolidayCardRecord[]> {
    const url = '/api/holiday/staff/gift-cards' + (id ? '?id=' + encodeURIComponent(id) : '');
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load gift cards');
    return (await response.json()).records;
}

function CardCamera({ onRead, onClose, onScanningChange }: {
    onRead: (value: string) => void;
    onClose: () => void;
    onScanningChange?: (scanning: boolean) => void;
}) {
    const preview = useRef<HTMLVideoElement>(null);
    const torchTrackRef = useRef<TorchCapableTrack | null>(null);
    const torchOnRef = useRef(false);
    const [failed, setFailed] = useState(false);
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const accept = useEffectEvent(onRead);

    const handleToggleTorch = async () => {
        const track = torchTrackRef.current;
        if (!track) return;
        const next = !torchOnRef.current;
        const applied = await setTrackTorch(track, next);
        if (applied && torchTrackRef.current === track) {
            torchOnRef.current = next;
            setTorchOn(next);
        }
    };

    useEffect(() => {
        onScanningChange?.(true);
        let stopped = false;
        let controls: { stop: () => void } | undefined;
        async function start() {
            const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
            if (stopped || !preview.current) return;
            const reader = new BrowserMultiFormatOneDReader();
            controls = await reader.decodeFromConstraints(
                { video: { facingMode: { ideal: 'environment' } }, audio: false },
                preview.current,
                (result) => {
                    if (result && !stopped) {
                        stopped = true;
                        accept(result.getText());
                    }
                },
            );
            if (stopped) {
                controls.stop();
                return;
            }
            const track = findTorchTrack(preview.current?.srcObject as MediaStream | null);
            torchTrackRef.current = track;
            torchOnRef.current = false;
            setTorchSupported(Boolean(track));
            setTorchOn(false);
        }
        void start().catch(() => {
            if (stopped) return;
            setFailed(true);
            onScanningChange?.(false);
        });
        return () => {
            stopped = true;
            if (torchTrackRef.current && torchOnRef.current) {
                void setTrackTorch(torchTrackRef.current, false);
            }
            torchTrackRef.current = null;
            torchOnRef.current = false;
            controls?.stop();
            onScanningChange?.(false);
        };
    }, [onScanningChange]);

    return (
        <div className="space-y-2 rounded-xl bg-slate-900 p-3 text-sm text-white">
            {failed ? <p role="alert">Camera unavailable. Use a barcode reader or type the number.</p> : (
                <>
                    <p>Center the serial barcode. Cover any other barcodes.</p>
                    <video ref={preview} muted playsInline className="max-h-52 w-full rounded-lg" />
                </>
            )}
            <div className="flex flex-wrap gap-2">
                {!failed && torchSupported && (
                    <button
                        type="button"
                        onClick={() => void handleToggleTorch()}
                        aria-pressed={torchOn}
                        aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold transition-colors ${
                            torchOn
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'bg-slate-700 text-white hover:bg-slate-600'
                        }`}
                    >
                        {torchOn ? (
                            <Flashlight className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                            <FlashlightOff className="size-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{torchOn ? 'Flashlight On' : 'Flashlight'}</span>
                    </button>
                )}
                <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg bg-slate-700 px-3 font-semibold hover:bg-slate-600">
                    Close camera
                </button>
            </div>
        </div>
    );
}

export function CardProgress({ registration }: { registration: HolidayRegistration }) {
    const count = registration.groceryCards + registration.teenCards;
    const recorded = registration.recordedCardCount ?? 0;
    if (!count || registration.status !== 'checked_in') return null;
    return <span className={`text-xs font-semibold ${recorded < count ? 'text-amber-800' : 'text-emerald-800'}`}>
        {recorded}/{count} numbers recorded
    </span>;
}

// Drop empty rows. Each store stays with its serial; a store without a serial is not saved.
export function compactNumbers(cards: HolidayCardNumbers): HolidayCardNumbers {
    const numbers: HolidayCardNumbers = { grocery: [], teen: [] };
    const brands: NonNullable<HolidayCardNumbers['brands']> = { grocery: [], teen: [] };
    const custom: NonNullable<HolidayCardNumbers['custom']> = { grocery: [], teen: [] };
    for (const kind of ['grocery', 'teen'] as const) {
        cards[kind].forEach((serial, index) => {
            if (!serial) return;
            const brand = cards.brands?.[kind]?.[index] ?? null;
            const detail = cards.custom?.[kind]?.[index];
            numbers[kind].push(serial);
            brands[kind].push(brand);
            custom[kind].push(brand === 'custom'
                ? { name: (detail?.name ?? '').trim(), amount: detail?.amount ?? 0 } : null);
        });
    }
    if ([...brands.grocery, ...brands.teen].some(Boolean)) numbers.brands = brands;
    if ([...custom.grocery, ...custom.teen].some(Boolean)) numbers.custom = custom;
    return numbers;
}

export function CardNumberFields({ cards, grocery, teen, onChange, onScanningChange }: {
    cards: HolidayCardNumbers;
    grocery: number;
    teen: number;
    onChange: (cards: HolidayCardNumbers) => void;
    onScanningChange?: (scanning: boolean) => void;
}) {
    const [camera, setCamera] = useState<string | null>(null);
    const numbers = compactNumbers(cards);
    const error = cardNumberError(numbers, grocery, teen);
    const recorded = numbers.grocery.length + numbers.teen.length;
    const inputs = useRef<HTMLDivElement>(null);

    function advance(input: HTMLInputElement) {
        const fields = Array.from(inputs.current?.querySelectorAll<HTMLInputElement>('input[data-card-serial]') ?? []);
        const next = fields[fields.indexOf(input) + 1];
        next?.focus();
        next?.select();
    }

    return (
        <div ref={inputs} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-800">
                <span>Gift card numbers</span>
                <span aria-live="polite">{recorded} of {grocery + teen} recorded</span>
            </div>
            <p className="text-xs text-slate-600">
                {grocery + teen === 0 && cards.grocery.length + cards.teen.length === 0
                    ? 'Increase Grocery or Teen card counts above to pick a store and scan a card.'
                    : 'Tap the store on the card, then scan or type its unique serial. Verify it against the card. Skip product codes and PINs. You can add missing numbers after check-in.'}
            </p>
            {(['grocery', 'teen'] as const).map(kind => {
                const count = kind === 'grocery' ? grocery : teen;
                const size = Math.min(MAX_HOLIDAY_CARD_COUNT, Math.max(count, cards[kind].length));
                const option = HOLIDAY_CARD_OPTIONS[kind];
                return Array.from({ length: size }, (_, index) => {
                    const label = `${kind === 'grocery' ? 'Grocery' : 'Teen'} card ${index + 1}`;
                    function update(value: string) {
                        const list = [...cards[kind]];
                        list[index] = value.replace(/\s/g, '');
                        while (list.length && !list[list.length - 1]) list.pop();
                        onChange({ ...cards, [kind]: list });
                    }
                    function chooseBrand(brand: HolidayCardBrand | null) {
                        const brands = {
                            grocery: [...(cards.brands?.grocery ?? [])],
                            teen: [...(cards.brands?.teen ?? [])],
                        };
                        brands[kind][index] = brand;
                        onChange({ ...cards, brands });
                    }
                    const isCustom = cards.brands?.[kind]?.[index] === 'custom';
                    const detail = cards.custom?.[kind]?.[index] ?? { name: '', amount: 0 };
                    function updateCustom(next: HolidayCustomCard) {
                        const custom = {
                            grocery: [...(cards.custom?.grocery ?? [])],
                            teen: [...(cards.custom?.teen ?? [])],
                        };
                        custom[kind][index] = next;
                        onChange({ ...cards, custom });
                    }
                    return (
                        <div key={label} className="space-y-1.5 rounded-lg bg-slate-50 p-2">
                            <p className="text-xs font-bold text-slate-700" aria-hidden="true">
                                {label} · ${isCustom ? detail.amount || '—' : option.amount}
                            </p>
                            <HolidayCardBrandPicker label={`${label} store ($${option.amount})`} brands={option.brands}
                                value={cards.brands?.[kind]?.[index] ?? null} onChange={chooseBrand} />
                            {isCustom && (
                                <div className="flex gap-2">
                                    <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                                        Store name
                                        <input type="text" autoComplete="off" aria-label={`${label} store name`}
                                            maxLength={MAX_CUSTOM_CARD_NAME_LENGTH} value={detail.name}
                                            onChange={e => updateCustom({ ...detail, name: e.target.value })}
                                            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base" />
                                    </label>
                                    <label className="w-28 text-xs font-semibold text-slate-700">
                                        Amount ($)
                                        <input type="text" inputMode="numeric" autoComplete="off" aria-label={`${label} amount in dollars`}
                                            value={detail.amount ? String(detail.amount) : ''}
                                            onChange={e => updateCustom({
                                                ...detail, amount: Number(e.target.value.replace(/\D/g, '').slice(0, 4)),
                                            })}
                                            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base" />
                                    </label>
                                </div>
                            )}
                            <div className="flex items-end gap-2">
                                <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                                    <span className="sr-only">{label}</span>
                                    <input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} data-card-serial
                                        value={cards[kind][index] ?? ''} onChange={e => update(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                advance(e.currentTarget);
                                            }
                                        }}
                                        placeholder="Card number"
                                        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-base" />
                                </label>
                                <button type="button" aria-label={`Scan ${label}`} onClick={() => setCamera(label)}
                                    className="flex min-h-11 items-center gap-1 rounded-lg bg-emerald-100 px-3 text-sm font-bold text-emerald-900">
                                    <ScanBarcode className="size-5" /> Scan
                                </button>
                            </div>
                            {camera === label && <CardCamera onScanningChange={onScanningChange} onClose={() => setCamera(null)}
                                onRead={value => { update(value); setCamera(null); }} />}
                        </div>
                    );
                });
            })}
            {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
        </div>
    );
}

function PrintedNumbers({ numbers, brands, custom, count }: {
    numbers: string[];
    brands?: (HolidayCardBrand | null)[];
    custom?: (HolidayCustomCard | null)[];
    count: number;
}) {
    return (
        <td className="p-2 align-top">
            {numbers.map((number, index) => {
                const brand = brands?.[index];
                return (
                    <div key={number} className="break-all">
                        {brand && (
                            <span className="font-semibold">
                                {brand === 'custom' && custom?.[index]
                                    ? `${custom[index].name} $${custom[index].amount}` : HOLIDAY_CARD_BRAND_NAMES[brand]} ·{' '}
                            </span>
                        )}
                        <span className="font-mono">{number}</span>
                    </div>
                );
            })}
            {count === 0 && '—'}
            {count > numbers.length && <strong className="text-amber-900">{count - numbers.length} missing</strong>}
        </td>
    );
}

export function HolidayCardReport({ onClose }: { onClose: () => void }) {
    const [records, setRecords] = useState<HolidayCardRecord[]>();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        void loadCardRecords(controller.signal).then(setRecords).catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, []);
    const rows = records?.filter(r => r.groceryCards + r.teenCards > 0);
    const expected = rows?.reduce((n, r) => n + r.groceryCards + r.teenCards, 0);
    const recorded = rows?.reduce((n, r) => n + r.cardNumbers.grocery.length + r.cardNumbers.teen.length, 0);
    return createPortal(
        <div id="holiday-card-report" role="dialog" aria-modal="true" aria-label="Gift card report"
            className="fixed inset-0 z-[100] overflow-y-auto bg-slate-900/60 p-3 print:static print:overflow-visible print:bg-white print:p-0">
            <style>{'@media print { body > :not(#holiday-card-report) { display: none !important } html, body { overflow: visible !important; height: auto !important } }'}</style>
            <div className="mx-auto max-w-4xl space-y-4 rounded-xl bg-white p-4 text-slate-900 print:p-0">
                <div className="flex items-center justify-between gap-3 print:hidden">
                    <button type="button" onClick={() => window.print()} disabled={!rows?.length}
                        className="flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">
                        <Printer className="size-4" /> Print / Save PDF
                    </button>
                    <button type="button" aria-label="Close gift card report" onClick={onClose} className="p-3"><X /></button>
                </div>
                <div>
                    <h2 className="text-xl font-bold">Holiday gift cards · {HOLIDAY_EVENT_YEAR}</h2>
                    <p className="text-sm">Confidential · Staff only · Checked-in families with cards</p>
                </div>
                {failed ? <p role="alert">Could not load the report. Close and reopen to retry.</p>
                    : !rows ? <p>Loading…</p> : !rows.length ? <p>No gift cards handed out yet.</p> : (
                        <>
                            <p>{rows.length} families · {recorded} of {expected} card numbers recorded</p>
                            <table className="w-full table-fixed text-left text-xs sm:text-sm print:text-xs">
                                <thead><tr className="border-b-2">
                                    <th className="p-2">Ticket / Family</th><th className="p-2">Grocery cards ($50)</th><th className="p-2">Teen cards ($25)</th>
                                </tr></thead>
                                <tbody>{rows.map(r => (
                                    <tr key={r.id} className="break-inside-avoid border-b border-slate-300">
                                        <td className="break-words p-2 align-top">#{r.ticketNumber} · {r.parentName}</td>
                                        <PrintedNumbers numbers={r.cardNumbers.grocery} brands={r.cardNumbers.brands?.grocery} custom={r.cardNumbers.custom?.grocery} count={r.groceryCards} />
                                        <PrintedNumbers numbers={r.cardNumbers.teen} brands={r.cardNumbers.brands?.teen} custom={r.cardNumbers.custom?.teen} count={r.teenCards} />
                                    </tr>
                                ))}</tbody>
                            </table>
                        </>
                    )}
            </div>
        </div>, document.body
    );
}
