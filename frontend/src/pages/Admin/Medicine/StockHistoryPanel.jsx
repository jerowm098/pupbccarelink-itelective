import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, FileSpreadsheet, FileText, Layers, Loader2, Trash2, X } from 'lucide-react';
import api from '../../../services/api';
import useNurseSync from '../../../hooks/useNurseSync';
import { Pagination } from '../Students/StudentDirectory';
import { focus } from '../Students/directoryOptions';
import { MOVEMENT_FILTERS, MOVEMENTS, balance, changeOf, dateTime, personName, reasonText, signed } from './medicineOptions';
import { exportStockHistory } from './stockHistoryExport';

/*
 * Stock History & Batches panel for one medicine:
 *   - Stock Movements tab: every stock_in, dispensed, wasted, expired, and adjustment line (with Lot # & Batch Date).
 *   - Batches tab: full lot-by-lot breakdown (Lot #, Batch Date, Expiry Date, Reference #, Remaining Qty)
 *     with 1-click Write Off for expired batches.
 */
const PER_PAGE = 10;
const input = 'h-10 w-full rounded-[10px] border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20';
const COLUMNS = 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.05fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_minmax(0,0.75fr)_minmax(0,1.05fr)_minmax(0,2.2fr)]';

const isoDate = (value) => (value ? String(value).slice(0, 10) : '');

export default function StockHistoryPanel({ medicine, initialTab = 'movements', onClose, onNotify }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [filters, setFilters] = useState({ from: '', to: '', type: '' });
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, last_page: 1, from: 0, to: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');

  const [batches, setBatches] = useState([]);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [writingOffId, setWritingOffId] = useState(null);

  const panel = useRef(null);
  const request = useRef(0);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const soonCutoff = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

  const load = useCallback(async signal => {
    const id = ++request.current;
    try {
      const params = { page, per_page: PER_PAGE };
      for (const key of ['from', 'to', 'type']) if (filters[key]) params[key] = filters[key];
      const { data } = await api.get(`/nurse/medicines/${medicine.id}/movements`, { params, signal });
      if (signal?.aborted || id !== request.current) return;
      const list = data.data;
      if (list.last_page && page > list.last_page) { setPage(list.last_page); return; }
      setRows(Array.isArray(list) ? list : (list.data || []));
      setMeta({ total: list.total ?? 0, last_page: list.last_page || 1, from: list.from || 0, to: list.to || 0 });
      setError('');
    } catch (err) {
      if (err.code !== 'ERR_CANCELED' && !signal?.aborted) setError(err.response?.data?.message || 'Unable to load the stock history.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [medicine.id, filters, page]);

  const loadBatches = useCallback(async (signal) => {
    try {
      const { data } = await api.get(`/nurse/medicines/${medicine.id}/batches`, { signal });
      if (signal?.aborted) return;
      setBatches(Array.isArray(data?.data) ? data.data : []);
    } catch {
      /* keep previous batches */
    } finally {
      if (!signal?.aborted) setBatchesLoading(false);
    }
  }, [medicine.id]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    setBatchesLoading(true);
    loadBatches(controller.signal);
    return () => controller.abort();
  }, [loadBatches]);

  useNurseSync(['medicines'], () => { load(); loadBatches(); }, JSON.stringify([medicine.id, filters, page]));

  useEffect(() => { panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [medicine.id]);

  const change = key => event => { setFilters(current => ({ ...current, [key]: event.target.value })); setPage(1); };

  const download = async format => {
    if (exporting) return;
    setExporting(format);
    try {
      const count = await exportStockHistory(medicine, format, filters);
      onNotify(count ? `Exported ${count} stock movement${count === 1 ? '' : 's'}.` : 'There were no stock movements to export, so the file only has the headings.', 'success');
    } catch {
      onNotify('Unable to export the stock history.', 'error');
    } finally { setExporting(''); }
  };

  const handleWriteOff = async (batch) => {
    if (writingOffId) return;
    setWritingOffId(batch.id);
    try {
      const { data } = await api.post(`/nurse/medicines/${medicine.id}/batches/${batch.id}/write-off`);
      onNotify(data?.message || `Wrote off expired batch ${batch.lot_number}.`, 'success');
      await Promise.all([load(), loadBatches()]);
    } catch (err) {
      onNotify(err.response?.data?.message || 'Unable to write off this batch.', 'error');
    } finally {
      setWritingOffId(null);
    }
  };

  const filtered = Boolean(filters.from || filters.to || filters.type);
  const expiredBatchCount = batches.filter(b => b.quantity > 0 && isoDate(b.expiry_date) && isoDate(b.expiry_date) < today).length;

  return <section ref={panel} aria-label={`Stock history of ${medicine.name}`} className="scroll-mt-4 overflow-hidden rounded-[10px] border border-gray-100 bg-white text-gray-900">
    <header className="flex items-start gap-3 border-b border-gray-100 px-4 py-4 lg:px-6">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-maroon-50 text-maroon-800"><Clock className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <h2 className="break-words font-bold">Stock History &amp; Batches — {medicine.name}</h2>
        <p className="mt-0.5 text-sm text-gray-500">Audit stock movements and inspect or write off individual medicine batches.</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Close stock history" className={`rounded-[10px] p-2 text-gray-500 hover:bg-gray-100 ${focus}`}><X className="h-5 w-5" /></button>
    </header>

    {/* Tab Switcher */}
    <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 lg:px-6">
      <button
        type="button"
        onClick={() => setActiveTab('movements')}
        className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold ${
          activeTab === 'movements' ? 'bg-maroon-800 text-white shadow-xs' : 'text-gray-600 hover:bg-gray-200/70'
        }`}
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Stock Movements ({meta.total})
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('batches')}
        className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold ${
          activeTab === 'batches' ? 'bg-maroon-800 text-white shadow-xs' : 'text-gray-600 hover:bg-gray-200/70'
        }`}
      >
        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
        Batches ({batches.length})
        {expiredBatchCount > 0 && (
          <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeTab === 'batches' ? 'bg-white/20 text-white' : 'bg-red-100 text-red-700'}`}>
            {expiredBatchCount} expired
          </span>
        )}
      </button>
    </div>

    {activeTab === 'batches' ? (
      <div className="p-4 lg:p-6">
        {batchesLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin text-maroon-800" /> Loading medicine batches…
          </div>
        ) : batches.length === 0 ? (
          <p className="rounded-[10px] border border-gray-100 px-6 py-12 text-center text-sm text-gray-500">
            No batches recorded yet. Use <strong>Add Batch</strong> to track stock by lot number, batch date, and expiration date.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-[10px] border border-gray-200">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600">
                <tr>
                  {['Lot / Batch #', 'Batch Date', 'Expiry Date', 'Reference #', 'Supplier', 'Remaining Qty', 'Status', 'Action'].map(col => (
                    <th key={col} scope="col" className="whitespace-nowrap px-3.5 py-2.5">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {batches.map(batch => {
                  const exp = isoDate(batch.expiry_date);
                  const bDate = isoDate(batch.batch_date || batch.received_at);
                  const isDepleted = Number(batch.quantity) <= 0;
                  const isExpired = !isDepleted && Boolean(exp) && exp < today;
                  const isSoon = !isDepleted && !isExpired && Boolean(exp) && exp <= soonCutoff;
                  const statusBadge = isDepleted
                    ? { label: 'Depleted', cls: 'bg-gray-100 text-gray-600' }
                    : isExpired
                      ? { label: 'Expired', cls: 'bg-red-100 text-red-700' }
                      : isSoon
                        ? { label: 'Expiring Soon', cls: 'bg-amber-100 text-amber-800' }
                        : { label: 'Active', cls: 'bg-emerald-100 text-emerald-700' };
                  return (
                    <tr key={batch.id} className={isExpired ? 'bg-red-50/40' : 'hover:bg-gray-50/70'}>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-gray-900">{batch.lot_number}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-xs tabular-nums text-gray-600">{bDate || '—'}</td>
                      <td className={`whitespace-nowrap px-3.5 py-2.5 text-xs tabular-nums ${isExpired ? 'font-bold text-red-700' : 'text-gray-700'}`}>{exp || 'No expiry'}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-gray-600">{batch.reference || '—'}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-gray-600">{batch.supplier || '—'}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold tabular-nums text-gray-900">{batch.quantity} {medicine.unit}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge.cls}`}>{statusBadge.label}</span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        {isExpired ? (
                          <button
                            type="button"
                            disabled={writingOffId === batch.id}
                            onClick={() => handleWriteOff(batch)}
                            className="inline-flex items-center gap-1 rounded-[8px] border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            {writingOffId === batch.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                            Write Off
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    ) : (
      <>
        <div className="flex flex-col gap-3 px-4 pt-4 lg:flex-row lg:items-end lg:px-6">
          <div className="grid flex-1 gap-3 sm:grid-cols-3 lg:max-w-3xl">
            <label><span className="mb-1 block text-xs font-semibold text-gray-600">From Date</span><input type="date" className={input} value={filters.from} max={filters.to || undefined} onChange={change('from')} /></label>
            <label><span className="mb-1 block text-xs font-semibold text-gray-600">To Date</span><input type="date" className={input} value={filters.to} min={filters.from || undefined} onChange={change('to')} /></label>
            <label><span className="mb-1 block text-xs font-semibold text-gray-600">Movement</span>
              <select className={`${input} cursor-pointer`} value={filters.type} onChange={change('type')}>{MOVEMENT_FILTERS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
            </label>
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <button type="button" onClick={() => download('csv')} disabled={Boolean(exporting)} className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] border border-maroon-300 bg-white px-4 text-sm font-semibold text-maroon-800 hover:bg-maroon-50 disabled:opacity-50 lg:flex-none ${focus}`}>
              {exporting === 'csv' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}Export CSV
            </button>
            <button type="button" onClick={() => download('xlsx')} disabled={Boolean(exporting)} className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] border border-green-600 bg-white px-4 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50 lg:flex-none ${focus}`}>
              {exporting === 'xlsx' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}Export Excel
            </button>
          </div>
        </div>

        <div className="p-4 lg:p-6" aria-busy={loading}>
          <div className="overflow-hidden rounded-[10px] border border-gray-100">
            {error ? <p role="alert" className="p-8 text-center text-sm text-red-700">{error}</p>
              : loading ? <div role="status" className="space-y-2 p-4">{[0, 1, 2].map(key => <div key={key} className="h-10 animate-pulse rounded bg-gray-100" />)}<span className="sr-only">Loading stock history</span></div>
                : rows.length === 0 ? <p className="px-6 py-12 text-center text-sm text-gray-500">{filtered ? 'No stock movements match these filters.' : 'No stock movements recorded yet.'}</p>
                  : <>
                    <div aria-hidden="true" className={`hidden items-center gap-4 border-b border-gray-100 bg-gray-50 px-4 py-2.5 text-xs font-semibold text-gray-600 md:grid ${COLUMNS}`}>
                      <span>Date &amp; Time</span><span>Movement</span><span>Qty Change</span><span>Before</span><span>After</span><span>Performed By</span><span>Lot / Reference / Reason</span>
                    </div>
                    <ul className="divide-y divide-gray-100">
                      {rows.map(movement => {
                        const kind = MOVEMENTS[movement.movement_type] || { label: movement.movement_type, pill: 'bg-gray-100 text-gray-700', amount: '' };
                        const Icon = kind.icon;
                        const lot = movement.batch?.lot_number;
                        const bDate = isoDate(movement.batch?.batch_date || movement.batch?.received_at);
                        return <li key={movement.id} className={`grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-3 text-sm md:items-center ${COLUMNS}`}>
                          <span className="col-span-2 text-gray-700 md:col-span-1">{dateTime(movement.created_at)}</span>
                          <span><span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${kind.pill}`}>{Icon && <Icon className="h-3 w-3" aria-hidden="true" />}{kind.label}</span></span>
                          <span className={`font-semibold tabular-nums ${kind.amount}`}><span className="mr-1 text-xs font-normal text-gray-500 md:hidden">Change</span>{signed(changeOf(movement))}</span>
                          <span className="tabular-nums"><span className="mr-1 text-xs text-gray-500 md:hidden">Before</span>{balance(movement.stock_before)}</span>
                          <span className="tabular-nums"><span className="mr-1 text-xs text-gray-500 md:hidden">After</span>{balance(movement.stock_after)}</span>
                          <span className="min-w-0 break-words text-gray-700">{personName(movement.performer) || '—'}</span>
                          <span className="col-span-2 min-w-0 break-words text-gray-600 md:col-span-1">
                            {lot && (
                              <span className="mr-1.5 inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {lot}{bDate ? ` · ${bDate}` : ''}
                              </span>
                            )}
                            {reasonText(movement) || '—'}
                          </span>
                        </li>;
                      })}
                    </ul>
                  </>}
            {!error && !loading && meta.total > 0 && <Pagination meta={meta} page={page} onPage={setPage} loading={loading} entity="records" />}
          </div>
        </div>
      </>
    )}
  </section>;
}
