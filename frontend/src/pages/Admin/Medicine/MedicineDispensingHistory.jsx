import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, ChevronDown, Download, FileSpreadsheet, Filter, GraduationCap, History, Loader2, RefreshCw, Search, Table2, Users, X } from 'lucide-react';
import api from '../../../services/api';
import useDebouncedValue from '../../../hooks/useDebouncedValue';
import { Pagination } from '../Students/StudentDirectory';
import { focus } from '../Students/directoryOptions';
import { searchOnly } from '../../../utils/inputFilters';
import { downloadFile, toCsv, toXlsx } from '../../../utils/tableExport';
import { clinicDate } from '../../../utils/appointmentDate';

const PER_PAGE = 8;
const RECIPIENT_OPTIONS = [
  { value: 'all', label: 'All (Overall)' },
  { value: 'student', label: 'Students Only' },
  { value: 'faculty', label: 'Faculty Only' },
];

const control = 'h-10 w-full rounded-[10px] border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';
const exportBtn = `inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`;

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export default function MedicineDispensingHistory() {
  const [view, setView] = useState('log'); // 'log' | 'summary'
  const [recipientType, setRecipientType] = useState('all');
  const [search, setSearch] = useState('');
  const searchTerm = useDebouncedValue(search, 300);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, last_page: 1, from: 0, to: 0 });
  const [summary, setSummary] = useState({
    total_releases: 0,
    total_units: 0,
    student_releases: 0,
    student_units: 0,
    faculty_releases: 0,
    faculty_units: 0,
  });
  const [medicineSummary, setMedicineSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async (signal) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const params = { recipient_type: recipientType, page, per_page: PER_PAGE };
      if (searchTerm) params.search = searchTerm;
      if (from) params.from = from;
      if (to) params.to = to;
      const { data } = await api.get('/nurse/medicines/dispensing-history', { params, signal });
      if (signal?.aborted || id !== requestId.current) return;
      const list = data.data || {};
      if (list.last_page && page > list.last_page) {
        setPage(list.last_page);
        return;
      }
      setRows(list.data || []);
      setMeta({ total: list.total ?? 0, last_page: list.last_page || 1, from: list.from || 0, to: list.to || 0 });
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.medicine_summary)) setMedicineSummary(data.medicine_summary);
    } catch (err) {
      if (signal?.aborted || err.code === 'ERR_CANCELED' || err.name === 'CanceledError') return;
      setError(err.response?.data?.message || 'Unable to load dispensing history. Please try again.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [recipientType, searchTerm, from, to, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const hasFilters = Boolean(recipientType !== 'all' || search || from || to);
  const clearFilters = () => {
    setRecipientType('all');
    setSearch('');
    setFrom('');
    setTo('');
    setPage(1);
  };

  // Filtered per-medicine summary when viewing Students Only or Faculty Only.
  const visibleMedicineSummary = medicineSummary.filter((item) => {
    if (recipientType === 'student') return item.student_units > 0;
    if (recipientType === 'faculty') return item.faculty_units > 0;
    return true;
  });

  const handleExport = async (format) => {
    if (exporting) return;
    setExporting(format);
    setError('');
    try {
      const scopeTag = recipientType === 'student' ? 'Students' : recipientType === 'faculty' ? 'Faculty' : 'Overall';
      const dateTag = from || to ? `${from || 'start'}-to-${to || clinicDate()}` : clinicDate();

      if (view === 'summary') {
        const tableRows = [
          ['Medicine', 'Unit', 'Student Releases', 'Student Units', 'Faculty Releases', 'Faculty Units', 'Total Releases', 'Total Units'],
          ...visibleMedicineSummary.map((item) => [
            item.medicine_name,
            item.unit,
            item.student_releases,
            item.student_units,
            item.faculty_releases,
            item.faculty_units,
            item.total_releases,
            item.total_units,
          ]),
          [],
          [
            'OVERALL TOTAL',
            '',
            summary.student_releases,
            summary.student_units,
            summary.faculty_releases,
            summary.faculty_units,
            summary.total_releases,
            summary.total_units,
          ],
        ];
        const filename = `PUPBC-Dispensing-Summary-${scopeTag}-${dateTag}`;
        downloadFile(format === 'xlsx' ? toXlsx(tableRows, 'Dispensing Summary') : toCsv(tableRows), `${filename}.${format}`);
      } else {
        // Fetch all matching records (up to 500 per page) for complete export.
        const params = { recipient_type: recipientType, export: 1, page: 1 };
        if (searchTerm) params.search = searchTerm;
        if (from) params.from = from;
        if (to) params.to = to;
        const { data } = await api.get('/nurse/medicines/dispensing-history', { params });
        const allRows = data.data?.data || [];
        const latestSummary = data.summary || summary;
        const latestMedSummary = Array.isArray(data.medicine_summary) ? data.medicine_summary : visibleMedicineSummary;

        const exportRows = [
          ['Date & Time', 'Recipient Type', 'Recipient Name', 'ID / Department', 'Medicine', 'Lot Number', 'Quantity', 'Unit', 'Reason', 'Dispensed By'],
          ...allRows.map((row) => [
            formatDateTime(row.created_at),
            row.recipient_type === 'faculty' ? 'Faculty' : 'Student',
            row.recipient_name,
            row.recipient_meta || '',
            row.medicine_name,
            row.lot_number || '',
            row.quantity,
            row.unit,
            row.reason || '',
            row.dispensed_by,
          ]),
          [],
          ['OVERALL DISPENSING SUMMARY'],
          ['Category', 'Releases', 'Total Units'],
          ['Students', latestSummary.student_releases, latestSummary.student_units],
          ['Faculty', latestSummary.faculty_releases, latestSummary.faculty_units],
          ['Overall Total', latestSummary.total_releases, latestSummary.total_units],
          [],
          ['PER-MEDICINE SUMMARY'],
          ['Medicine', 'Unit', 'Student Units', 'Faculty Units', 'Total Units', 'Total Releases'],
          ...latestMedSummary.map((item) => [
            item.medicine_name,
            item.unit,
            item.student_units,
            item.faculty_units,
            item.total_units,
            item.total_releases,
          ]),
        ];

        const filename = `PUPBC-Dispensing-History-${scopeTag}-${dateTag}`;
        downloadFile(format === 'xlsx' ? toXlsx(exportRows, 'Dispensing History') : toCsv(exportRows), `${filename}.${format}`);
      }
    } catch {
      setError('Unable to export dispensing history. Please try again.');
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Overall / Student / Faculty summary strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { key: 'all', label: 'Overall Dispensed', units: summary.total_units, releases: summary.total_releases, icon: History },
          { key: 'student', label: 'Students', units: summary.student_units, releases: summary.student_releases, icon: Users },
          { key: 'faculty', label: 'Faculty', units: summary.faculty_units, releases: summary.faculty_releases, icon: GraduationCap },
        ].map(({ key, label, units, releases, icon: Icon }) => {
          const active = recipientType === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => { setRecipientType(key); setPage(1); }}
              className={`flex items-center gap-3 rounded-[10px] border p-3.5 text-left transition ${focus} ${
                active
                  ? 'border-maroon-800 bg-maroon-50/50 dark:border-maroon-400 dark:bg-maroon-950/30'
                  : 'border-gray-100 bg-gray-50/70 hover:border-gray-200 dark:border-gray-700 dark:bg-gray-700/30'
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${active ? 'bg-maroon-800 text-white' : 'bg-white text-maroon-800 shadow-sm dark:bg-gray-800 dark:text-maroon-300'}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</p>
                <p className="text-base font-bold tabular-nums text-gray-900 dark:text-white">
                  {units.toLocaleString()} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">units ({releases})</span>
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Swapped Filter Toolbar: Search first on the left, then Overall/Students/Faculty dropdown, then From/To dates */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_150px_150px]">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search dispensing history"
            value={search}
            onChange={(e) => { setSearch(searchOnly(e.target.value)); setPage(1); }}
            placeholder="Search recipient, student ID, medicine, or reason..."
            className={`${control} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`}
          />
          {search && (
            <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="relative">
          <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <select
            aria-label="Filter by recipient type"
            value={recipientType}
            onChange={(e) => { setRecipientType(e.target.value); setPage(1); }}
            className={`${control} cursor-pointer appearance-none pl-9 pr-8`}
          >
            {RECIPIENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        </div>

        <input
          type="date"
          aria-label="From date"
          value={from}
          max={to || undefined}
          onChange={(e) => { setFrom(e.target.value); setPage(1); }}
          className={`${control} px-3`}
        />
        <input
          type="date"
          aria-label="To date"
          value={to}
          min={from || undefined}
          onChange={(e) => { setTo(e.target.value); setPage(1); }}
          className={`${control} px-3`}
        />
      </div>

      {/* View switcher (Dispensing Log / Overall Summary) + Export CSV / Excel buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Dispensing history view" className="inline-flex rounded-[10px] bg-gray-100 p-1 dark:bg-gray-700/60">
          {[
            { key: 'log', label: 'Dispensing Log', icon: Table2 },
            { key: 'summary', label: 'Overall Summary', icon: BarChart3 },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${focus} ${
                view === key
                  ? 'bg-white text-maroon-800 shadow-sm dark:bg-gray-800 dark:text-maroon-300'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasFilters && (
            <button type="button" onClick={clearFilters} className={`mr-1 text-xs font-semibold text-maroon-800 hover:underline dark:text-maroon-300 ${focus}`}>
              Reset filters
            </button>
          )}
          <button type="button" onClick={() => handleExport('csv')} disabled={loading || Boolean(exporting)} className={exportBtn}>
            {exporting === 'csv' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-maroon-800 dark:text-maroon-300" aria-hidden="true" />}
            Export CSV
          </button>
          <button type="button" onClick={() => handleExport('xlsx')} disabled={loading || Boolean(exporting)} className={exportBtn}>
            {exporting === 'xlsx' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />}
            Export Excel
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[10px] bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => load()} className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-300">
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {/* Results table: Dispensing Log OR Overall Medicine Summary */}
      <div className="overflow-hidden rounded-[10px] border border-gray-100 dark:border-gray-700">
        {loading ? (
          <div className="space-y-2.5 p-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-[10px] bg-gray-100 dark:bg-gray-700" />)}
          </div>
        ) : view === 'summary' ? (
          visibleMedicineSummary.length === 0 ? (
            <div className="py-12 text-center">
              <BarChart3 className="mx-auto mb-3 h-8 w-8 text-gray-300 dark:text-gray-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">No dispensed medicines to summarize</p>
              <p className="mt-1 text-xs text-gray-400">Once medicines are dispensed to students or faculty, the overall totals per medicine will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                  <tr>
                    {['Medicine', 'Students', 'Faculty', 'Total Releases', 'Total Units Dispensed'].map((col) => (
                      <th key={col} scope="col" className="whitespace-nowrap px-4 py-3">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {visibleMedicineSummary.map((item) => (
                    <tr key={item.medicine_id || item.medicine_name} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">{item.medicine_name}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-700 dark:text-gray-200">
                        {item.student_units.toLocaleString()} <span className="text-xs text-gray-400">{item.unit} ({item.student_releases})</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-700 dark:text-gray-200">
                        {item.faculty_units.toLocaleString()} <span className="text-xs text-gray-400">{item.unit} ({item.faculty_releases})</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{item.total_releases.toLocaleString()}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-bold tabular-nums text-maroon-800 dark:text-maroon-300">
                        {item.total_units.toLocaleString()} <span className="text-xs font-normal text-gray-500">{item.unit}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-bold dark:border-gray-600 dark:bg-gray-900/40">
                  <tr>
                    <td className="px-4 py-3 text-gray-900 dark:text-white">Overall Total</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{summary.student_units.toLocaleString()} <span className="text-xs font-normal text-gray-500">({summary.student_releases})</span></td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{summary.faculty_units.toLocaleString()} <span className="text-xs font-normal text-gray-500">({summary.faculty_releases})</span></td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{summary.total_releases.toLocaleString()}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-maroon-800 dark:text-maroon-300">{summary.total_units.toLocaleString()} units</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        ) : rows.length === 0 ? (
          <div className="py-12 text-center">
            <History className="mx-auto mb-3 h-8 w-8 text-gray-300 dark:text-gray-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">No dispensing records found</p>
            <p className="mt-1 text-xs text-gray-400">
              {hasFilters ? 'Try switching recipient filter or clearing your search.' : 'Medicines dispensed to students and faculty will appear here.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                  <tr>
                    {['Date & Time', 'Recipient', 'Medicine', 'Qty', 'Reason', 'Dispensed By'].map((col) => (
                      <th key={col} scope="col" className="whitespace-nowrap px-4 py-3">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                        {formatDateTime(row.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            row.recipient_type === 'faculty'
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                              : 'bg-maroon-50 text-maroon-800 dark:bg-maroon-900/30 dark:text-maroon-300'
                          }`}>
                            {row.recipient_type === 'faculty' ? 'Faculty' : 'Student'}
                          </span>
                          <span className="font-semibold text-gray-900 dark:text-white">{row.recipient_name}</span>
                        </div>
                        {row.recipient_meta && (
                          <p className="mt-0.5 font-mono text-xs text-gray-400">{row.recipient_meta}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900 dark:text-white">{row.medicine_name}</p>
                        {row.lot_number && <p className="text-xs text-gray-400">Lot {row.lot_number}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">
                        {row.quantity} <span className="text-xs font-normal text-gray-500">{row.unit}</span>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-gray-600 dark:text-gray-300">
                        <span className="line-clamp-2">{row.reason || '—'}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
                        {row.dispensed_by}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} page={page} onPage={setPage} loading={loading} entity="records" />
          </>
        )}
      </div>
    </div>
  );
}
