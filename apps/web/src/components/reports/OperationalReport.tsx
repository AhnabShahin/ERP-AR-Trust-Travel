'use client';

// =====================================================================
// Operational report (Tour / Transfer) — a row-level, date-filterable report
// with server-side filtering and Excel / CSV / PDF export. The table mirrors
// the Tour / Transfer booking spreadsheets. All filtering happens on the API
// (/api/reports/tour|transfer); exports re-hit the same endpoint with a
// ?format= so the file always matches what is on screen.
// =====================================================================

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2, Download, Printer, RefreshCw, Search, CalendarRange, FileSpreadsheet, FileText,
} from 'lucide-react';
import { api } from '../../../lib/api';

type Kind = 'tour' | 'transfer';

interface Column { key: string; header: string; width?: number }
interface ReportResult {
  kind: Kind;
  columns: Column[];
  rows: Array<Record<string, string | number>>;
  totals: { count: number; fareByCurrency: Array<{ currency: string; amount: number }> };
  filters: Record<string, string | undefined>;
  generatedAt: string;
}

interface Filters {
  from: string;
  to: string;
  status: string;
  currency: string;
  type: string;
  partner: string;
  driver: string;
  q: string;
}

const EMPTY: Filters = { from: '', to: '', status: '', currency: '', type: '', partner: '', driver: '', q: '' };

const STATUSES = ['Pending', 'Confirmed', 'On Trip', 'Completed', 'Cancelled'];
const CURRENCIES = ['QAR', 'USD', 'EUR', 'GBP', 'BDT', 'INR', 'SAR', 'AED'];

const iso = (d: Date) => d.toISOString().slice(0, 10);

function buildQuery(f: Filters): string {
  const qs = new URLSearchParams();
  (Object.keys(f) as (keyof Filters)[]).forEach((k) => {
    if (f[k]) qs.set(k, f[k]);
  });
  return qs.toString();
}

export function OperationalReport({ kind }: { kind: Kind }) {
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [data, setData] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [exporting, setExporting] = useState<string>('');

  const title = kind === 'tour' ? 'Tour Bookings Report' : 'Transfer Bookings Report';

  const load = useCallback(async (f: Filters) => {
    setLoading(true);
    setErr('');
    try {
      const qs = buildQuery(f);
      const d = await api.get<ReportResult>(`/api/reports/${kind}${qs ? `?${qs}` : ''}`);
      setData(d);
    } catch (e) {
      setErr(`Could not load report: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => { void load(applied); }, [applied, load]);

  const apply = () => setApplied(filters);
  const reset = () => { setFilters(EMPTY); setApplied(EMPTY); };

  const setPreset = (preset: 'today' | 'month' | 'year' | 'all') => {
    const now = new Date();
    let next: Filters;
    if (preset === 'today') next = { ...filters, from: iso(now), to: iso(now) };
    else if (preset === 'month') next = { ...filters, from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
    else if (preset === 'year') next = { ...filters, from: `${now.getFullYear()}-01-01`, to: iso(now) };
    else next = { ...filters, from: '', to: '' };
    setFilters(next);
    setApplied(next);
  };

  const doExport = async (format: 'xlsx' | 'csv') => {
    setExporting(format);
    try {
      const qs = buildQuery(applied);
      const sep = qs ? '&' : '';
      await api.download(`/api/reports/${kind}?${qs}${sep}format=${format}`, `${kind}-report.${format}`);
    } catch (e) {
      setErr(`Export failed: ${(e as Error).message}`);
    } finally {
      setExporting('');
    }
  };

  const printPdf = () => {
    if (!data) return;
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));
    const f = applied;
    const range = f.from || f.to ? `${f.from || '…'} → ${f.to || '…'}` : 'All dates';
    const chips = [`Range: ${range}`];
    if (f.status) chips.push(`Status: ${f.status}`);
    if (f.currency) chips.push(`Currency: ${f.currency}`);
    if (f.type) chips.push(`Type: ${f.type}`);
    if (f.partner) chips.push(`Partner: ${f.partner}`);
    if (f.driver) chips.push(`Driver: ${f.driver}`);
    if (f.q) chips.push(`Search: ${f.q}`);
    const totals = data.totals.fareByCurrency.map((t) => `${t.currency} ${t.amount.toLocaleString()}`).join('  |  ') || '—';

    const head = data.columns.map((c) => `<th>${esc(c.header)}</th>`).join('');
    const body = data.rows
      .map((row) => `<tr>${data.columns.map((c) => `<td class="${['fare', 'pax', 'luggage'].includes(c.key) ? 'num' : ''}">${esc(row[c.key])}</td>`).join('')}</tr>`)
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        * { box-sizing: border-box; }
        body { font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; color: #0f172a; margin: 24px; }
        h1 { font-size: 18px; margin: 0 0 2px; color: #0f766e; }
        .sub { font-size: 11px; color: #64748b; margin-bottom: 12px; }
        .chips { font-size: 10px; color: #475569; margin-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { background: #0f766e; color: #fff; text-align: left; padding: 5px 6px; }
        td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        tr:nth-child(even) td { background: #f8fafc; }
        .totals { margin-top: 12px; font-size: 11px; font-weight: 700; color: #0f766e; }
        .foot { margin-top: 6px; font-size: 9px; color: #94a3b8; }
        @media print { body { margin: 10mm; } }
      </style></head><body>
      <h1>${esc(title)}</h1>
      <div class="sub">AR Trust Travel · QTA DMC Lic. #QA-7819 · Generated ${new Date().toLocaleString()}</div>
      <div class="chips">${chips.map(esc).join('  ·  ')}</div>
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
      <div class="totals">Total records: ${data.totals.count} &nbsp;&nbsp; Total fare: ${esc(totals)}</div>
      <div class="foot">${data.rows.length === 0 ? 'No records match the selected filters.' : ''}</div>
      <script>window.onload = function () { window.print(); }</script>
      </body></html>`;

    const w = window.open('', '_blank', 'width=1100,height=800');
    if (!w) { setErr('Please allow pop-ups to export the PDF.'); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const inputCls = 'px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-teal-500';
  const typeLabel = kind === 'tour' ? 'Tour type' : 'Service type';

  const rows = data?.rows ?? [];
  const columns = useMemo(() => data?.columns ?? [], [data]);

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="From">
            <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={inputCls} />
          </Field>
          <Field label="To">
            <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Status">
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={inputCls}>
              <option value="">All</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Currency">
            <select value={filters.currency} onChange={(e) => setFilters({ ...filters, currency: e.target.value })} className={inputCls}>
              <option value="">All</option>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={typeLabel}>
            <input value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} placeholder="Any" className={`${inputCls} w-28`} />
          </Field>
          <Field label="Partner / source">
            <input value={filters.partner} onChange={(e) => setFilters({ ...filters, partner: e.target.value })} placeholder="Any" className={`${inputCls} w-28`} />
          </Field>
          <Field label="Driver">
            <input value={filters.driver} onChange={(e) => setFilters({ ...filters, driver: e.target.value })} placeholder="Any" className={`${inputCls} w-28`} />
          </Field>
          <Field label="Search">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') apply(); }} placeholder="Ref, name, hotel…" className={`${inputCls} pl-7 w-40`} />
            </div>
          </Field>
          <div className="flex items-center gap-2">
            <button onClick={apply} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-teal-600 text-white hover:bg-teal-700">Apply</button>
            <button onClick={reset} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-500">Reset</button>
          </div>
        </div>

        {/* Quick presets + exports */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-slate-400" />
            {([['today', 'Today'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time']] as const).map(([id, label]) => (
              <button key={id} onClick={() => setPreset(id)} className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-teal-600">{label}</button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void load(applied)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-teal-500" title="Refresh"><RefreshCw className="w-4 h-4" /></button>
            <button onClick={() => void doExport('xlsx')} disabled={!!exporting} className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1.5 disabled:opacity-60">
              {exporting === 'xlsx' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
            </button>
            <button onClick={() => void doExport('csv')} disabled={!!exporting} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center gap-1.5 disabled:opacity-60">
              {exporting === 'csv' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} CSV
            </button>
            <button onClick={printPdf} className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white flex items-center gap-1.5"><Printer className="w-4 h-4" /> PDF</button>
          </div>
        </div>
      </div>

      {err && <div className="text-xs font-medium px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600">{err}</div>}

      {/* Summary strip */}
      {data && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-bold text-slate-900 dark:text-white">{data.totals.count} record{data.totals.count === 1 ? '' : 's'}</span>
          {data.totals.fareByCurrency.map((t) => (
            <span key={t.currency} className="px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 font-semibold tabular-nums">
              {t.currency} {t.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="py-24 flex justify-center text-slate-400"><Loader2 className="w-7 h-7 animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
            <FileText className="w-8 h-8 text-slate-300 dark:text-slate-700" />
            No {kind} bookings match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                  {columns.map((c) => (
                    <th key={c.key} className={`px-3 py-2.5 font-semibold ${['fare', 'pax', 'luggage'].includes(c.key) ? 'text-right' : 'text-left'}`}>{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} className="border-t border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3 py-2 ${['fare', 'pax', 'luggage'].includes(c.key) ? 'text-right tabular-nums' : 'text-left'} ${c.key === 'status' ? 'font-semibold' : ''} text-slate-700 dark:text-slate-200`}>
                        {c.key === 'fare' ? Number(row[c.key] || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wide font-semibold text-slate-400">{label}</span>
      {children}
    </label>
  );
}
