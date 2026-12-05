'use client';

// =====================================================================
// Manage the add-on catalogue for one tour service (TourPackage). Shown inside
// the Services Management add/edit modal. Each add-on (name / description /
// amount) is a row in `tour_service_addons`; the tour booking form and the
// website booking flow offer these for multi-select against the chosen tour.
// Mirrors VehicleServiceAddonsManager.
// =====================================================================

import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Save, Loader2, X, Check } from 'lucide-react';
import { api } from '../../../lib/api';
import type { TourServiceAddon } from '../../types';

const inputCls =
  'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white';

export function TourServiceAddonsManager({ tourPackageId, currency = 'QAR' }: { tourPackageId: string; currency?: string }) {
  const [addons, setAddons] = useState<TourServiceAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<{ id?: string; name: string; description: string; amount: string }>({ name: '', description: '', amount: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const d = await api.get<TourServiceAddon[]>(`/api/tour-service-addons?tourPackageId=${encodeURIComponent(tourPackageId)}&take=200`);
      setAddons(Array.isArray(d) ? d : []);
    } catch { setAddons([]); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tourPackageId]);

  const reset = () => setDraft({ name: '', description: '', amount: '' });

  const save = async () => {
    if (!draft.name.trim()) { setErr('Add-on name is required.'); return; }
    if (!tourPackageId) { setErr('Save the tour service first, then add add-ons.'); return; }
    setBusy(true); setErr('');
    try {
      const payload = {
        tourPackageId,
        name: draft.name.trim(),
        description: draft.description.trim() || undefined,
        amount: draft.amount === '' ? 0 : Number(draft.amount) || 0,
      };
      if (draft.id) await api.patch(`/api/tour-service-addons/${draft.id}`, payload);
      else await api.post('/api/tour-service-addons', payload);
      reset();
      await load();
    } catch (e) { setErr(`Save failed: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };

  const edit = (a: TourServiceAddon) => setDraft({ id: a.id, name: a.name, description: a.description || '', amount: String(a.amount ?? 0) });
  const remove = async (id: string) => {
    if (!window.confirm('Delete this add-on?')) return;
    try { await api.delete(`/api/tour-service-addons/${id}`); if (draft.id === id) reset(); await load(); }
    catch (e) { setErr(`Delete failed: ${(e as Error).message}`); }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5"><Plus className="w-3.5 h-3.5 text-emerald-500" /> Tour service add-ons</h4>
        <span className="text-[11px] text-slate-400">{addons.length} add-on{addons.length === 1 ? '' : 's'}</span>
      </div>

      {!tourPackageId ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Save the tour service first — then its add-ons can be managed here.</p>
      ) : loading ? (
        <div className="py-4 flex justify-center text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /></div>
      ) : addons.length > 0 ? (
        <div className="space-y-1.5">
          {addons.map((a) => (
            <div key={a.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{a.name}</div>
                {a.description && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{a.description}</div>}
              </div>
              <div className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 shrink-0">{(Number(a.amount) || 0).toFixed(2)} <span className="text-slate-400">{currency}</span></div>
              <button type="button" onClick={() => edit(a)} className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 hover:bg-amber-100 shrink-0" title="Edit"><Pencil className="w-3 h-3" /></button>
              <button type="button" onClick={() => remove(a.id)} className="p-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 hover:bg-red-100 shrink-0" title="Delete"><Trash2 className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">No add-ons yet. Add one below.</p>
      )}

      {/* Draft add/edit row */}
      {tourPackageId && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-start pt-1">
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Add-on name *" className={inputCls} />
          <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Description" className={inputCls} />
          <div className="flex items-center gap-1.5">
            <input type="number" min={0} step="0.01" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0.00" className={`${inputCls} w-24`} />
            <button type="button" onClick={() => void save()} disabled={busy || !draft.name.trim()} className="shrink-0 p-2 rounded-lg bg-emerald-600 text-white disabled:opacity-40" title={draft.id ? 'Update add-on' : 'Add add-on'}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : draft.id ? <Save className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            </button>
            {draft.id && <button type="button" onClick={reset} className="shrink-0 p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500" title="Cancel edit"><X className="w-4 h-4" /></button>}
          </div>
        </div>
      )}
      {err && <p className="text-[11px] text-rose-500">{err}</p>}
    </div>
  );
}
