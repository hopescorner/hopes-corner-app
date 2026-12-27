'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Loader2, Printer, X } from 'lucide-react';
import { HolidayCardBrandLogo } from './HolidayCardBrandPicker';
import {
    WALMART_SHOWER_GC_STAFF,
    type WalmartGiftCardReport,
} from '@/lib/showers/walmartGiftCards';

interface WalmartGiftCardReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    season: string;
}

function escapeHtml(value: string | number | null | undefined): string {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function formatIssuedAt(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

function buildPrintableHtml(report: WalmartGiftCardReport): string {
    const rowsHtml = report.rows.length > 0
        ? report.rows
            .map(
                (row) => `
                    <tr>
                        <td>${escapeHtml(row.index)}</td>
                        <td>${escapeHtml(formatIssuedAt(row.issuedAt))}</td>
                        <td>${escapeHtml(row.guestName)}${row.guestExternalId ? ` <span class="muted">(${escapeHtml(row.guestExternalId)})</span>` : ''}</td>
                        <td class="mono">${escapeHtml(row.serial)}</td>
                        <td class="right">$${escapeHtml(row.amount.toFixed(2))}</td>
                        <td>${escapeHtml(row.handedOutBy)}</td>
                    </tr>`,
            )
            .join('')
        : '<tr><td colspan="6" class="empty">No Walmart gift cards issued yet for this season.</td></tr>';

    const staffHtml = WALMART_SHOWER_GC_STAFF.map(
        (staff) =>
            `<div class="stat"><div class="label">${escapeHtml(staff)}</div><div class="val">${escapeHtml(report.byStaff[staff].count)} cards</div><div class="sub">$${escapeHtml(report.byStaff[staff].amount.toFixed(2))}</div></div>`,
    ).join('');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Walmart $25 Shower Gift Card Report — ${escapeHtml(report.season)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 24px; }
  header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 3px solid #0053E2; padding-bottom: 12px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0; color: #003D99; }
  .meta { font-size: 12px; color: #475569; }
  .stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 16px; }
  .stat { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .stat .label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #475569; }
  .stat .val { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px; }
  .stat .sub { font-size: 11px; color: #475569; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
  th { background: #eff6ff; color: #003D99; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
  tfoot td { font-weight: 800; background: #f8fafc; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .right { text-align: right; }
  .muted { color: #64748b; font-size: 11px; }
  .empty { text-align: center; padding: 20px; color: #64748b; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <header>
    <div>
      <h1>Hope's Corner — Walmart $25 Shower Gift Card Report</h1>
      <div class="meta">Season: ${escapeHtml(report.season)} (Dec–Jan) · Limit: ${escapeHtml(report.limit)} cards</div>
    </div>
    <div class="meta">Printed ${escapeHtml(new Date().toLocaleString('en-US'))}</div>
  </header>
  <div class="stats">
    <div class="stat"><div class="label">Issued</div><div class="val">${escapeHtml(report.issuedCount)} / ${escapeHtml(report.limit)}</div></div>
    <div class="stat"><div class="label">Remaining</div><div class="val">${escapeHtml(report.remainingCount)}</div></div>
    <div class="stat"><div class="label">Total Value</div><div class="val">$${escapeHtml(report.totalAmount.toFixed(2))}</div></div>
    ${staffHtml}
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Date / Time</th>
        <th>Guest</th>
        <th>Gift Card Number</th>
        <th class="right">Amount</th>
        <th>Handed Out By</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="4">Total (${escapeHtml(report.issuedCount)} of ${escapeHtml(report.limit)} cards issued · ${escapeHtml(report.remainingCount)} remaining)</td>
        <td class="right">$${escapeHtml(report.totalAmount.toFixed(2))}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;
}

export function WalmartGiftCardReportModal({
    isOpen,
    onClose,
    season,
}: WalmartGiftCardReportModalProps) {
    const [report, setReport] = useState<WalmartGiftCardReport | null>(null);
    const [loadedKey, setLoadedKey] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const requestKey = isOpen ? season : null;
    const isLoading = Boolean(requestKey && loadedKey !== requestKey && !error);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;

        fetch(`/api/showers/gift-cards/report?season=${encodeURIComponent(season)}`, { cache: 'no-store' })
            .then(async (res) => {
                const payload = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(payload.error || 'Could not load Walmart gift card report.');
                if (!cancelled) {
                    setReport(payload as WalmartGiftCardReport);
                    setError(null);
                    setLoadedKey(season);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Could not load report.');
                    setLoadedKey(season);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [isOpen, season]);

    const handleDownloadCsv = () => {
        const url = `/api/showers/gift-cards/report?season=${encodeURIComponent(season)}&format=csv`;
        const link = document.createElement('a');
        link.href = url;
        link.download = `walmart-shower-gift-cards-${season}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handlePrint = () => {
        if (!report) return;
        const win = window.open('', '_blank', 'width=960,height=720');
        if (!win) {
            setError('Allow pop-ups to open the printable report.');
            return;
        }
        win.document.open();
        win.document.write(buildPrintableHtml(report));
        win.document.close();
        win.focus();
        win.print();
    };

    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="walmart-gc-report-title"
                className="w-full max-w-4xl max-h-[90vh] max-h-[90dvh] overflow-hidden rounded-2xl bg-white shadow-xl border border-slate-200 flex flex-col"
            >
                <div className="flex items-center justify-between bg-[#0053E2] px-5 py-4 text-white">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                            <HolidayCardBrandLogo brand="walmart" className="size-7" />
                        </div>
                        <div className="min-w-0">
                            <h2 id="walmart-gc-report-title" className="text-lg font-extrabold tracking-tight leading-tight">
                                Walmart $25 Gift Card Report
                            </h2>
                            <p className="text-xs font-medium text-white/90">
                                Season {season} (Dec–Jan) · Full card numbers for staff reconciliation
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="min-h-11 min-w-11 flex items-center justify-center rounded-full text-white/90 hover:bg-white/15 transition-colors"
                    >
                        <X size={22} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {isLoading && (
                        <div className="flex items-center justify-center gap-2 py-12 text-slate-600 font-semibold">
                            <Loader2 size={18} className="animate-spin text-[#0053E2]" />
                            <span>Loading report…</span>
                        </div>
                    )}

                    {error && (
                        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
                            {error}
                        </p>
                    )}

                    {!isLoading && report && (
                        <>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                                <div className="rounded-xl border border-[#0053E2]/25 bg-[#0053E2]/5 p-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#003D99]">Issued</p>
                                    <p className="text-lg font-extrabold text-slate-900">
                                        {report.issuedCount} / {report.limit}
                                    </p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Remaining</p>
                                    <p className="text-lg font-extrabold text-slate-900">{report.remainingCount}</p>
                                </div>
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Total Value</p>
                                    <p className="text-lg font-extrabold text-emerald-900">${report.totalAmount.toFixed(2)}</p>
                                </div>
                                {WALMART_SHOWER_GC_STAFF.map((staff) => (
                                    <div key={staff} className="rounded-xl border border-slate-200 bg-white p-3">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">{staff}</p>
                                        <p className="text-lg font-extrabold text-slate-900">{report.byStaff[staff].count}</p>
                                        <p className="text-xs font-medium text-slate-600">${report.byStaff[staff].amount.toFixed(2)}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                                        <tr>
                                            <th className="px-3 py-2.5">#</th>
                                            <th className="px-3 py-2.5">Date / Time</th>
                                            <th className="px-3 py-2.5">Guest</th>
                                            <th className="px-3 py-2.5">Gift Card Number</th>
                                            <th className="px-3 py-2.5 text-right">Amount</th>
                                            <th className="px-3 py-2.5">Handed Out By</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {report.rows.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="px-3 py-8 text-center text-sm font-medium text-slate-600">
                                                    No Walmart gift cards have been issued yet for season {report.season}.
                                                </td>
                                            </tr>
                                        ) : (
                                            report.rows.map((row) => (
                                                <tr key={row.id} className="hover:bg-slate-50">
                                                    <td className="px-3 py-2.5 font-semibold text-slate-600">{row.index}</td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{formatIssuedAt(row.issuedAt)}</td>
                                                    <td className="px-3 py-2.5 font-bold text-slate-900">
                                                        {row.guestName}
                                                        {row.guestExternalId && (
                                                            <span className="ml-1.5 text-xs font-medium text-slate-600">({row.guestExternalId})</span>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-900">{row.serial}</td>
                                                    <td className="px-3 py-2.5 text-right font-bold text-slate-900">${row.amount.toFixed(2)}</td>
                                                    <td className="px-3 py-2.5 font-semibold text-slate-700">{row.handedOutBy}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                    <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-slate-900">
                                        <tr>
                                            <td colSpan={4} className="px-3 py-2.5">
                                                Totals ({report.issuedCount} of {report.limit} issued · {report.remainingCount} left)
                                            </td>
                                            <td className="px-3 py-2.5 text-right">${report.totalAmount.toFixed(2)}</td>
                                            <td className="px-3 py-2.5" />
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
                    <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-100 transition-colors"
                    >
                        <Download size={16} />
                        <span>Download CSV</span>
                    </button>
                    <button
                        type="button"
                        disabled={!report}
                        onClick={handlePrint}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0053E2] px-4 text-sm font-bold text-white hover:bg-[#0041B3] transition-colors disabled:opacity-50"
                    >
                        <Printer size={16} />
                        <span>Print Report</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
