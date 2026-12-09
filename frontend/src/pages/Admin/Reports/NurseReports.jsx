import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Calendar, ClipboardList, Download, FileSpreadsheet, FileText, Printer, RefreshCw, Stethoscope, X } from 'lucide-react';
import api from '../../../services/api';
import NursePageTitle from '../../../components/NursePageTitle';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import { ModalShell } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';
import { clinicDate } from '../../../utils/appointmentDate';
import { downloadFile, toCsv, toXlsx } from '../../../utils/tableExport';
import useNurseSync from '../../../hooks/useNurseSync';
import ClinicAnalyticsPanel from './ClinicAnalyticsPanel';

const TABS = [
  { key: 'analytics', label: 'Analytics', icon: BarChart3, desc: 'Clinic trends, appointment outcomes, queue metrics, top complaints & allergies, and inventory health.' },
  { key: 'consultations', label: 'Consultations', icon: Stethoscope, desc: 'Completed consultations, emergency encounters, and issued certificates.' },
  { key: 'appointments', label: 'Appointments', icon: Calendar, desc: 'Student appointment requests and visit outcomes across your date range.' },
  { key: 'daily', label: 'Daily Summary', icon: ClipboardList, desc: 'Single-day overview of appointments, queue activity, consultations, and dispensed medicines.' },
];

const daysAgo = (days) => {
  const base = new Date(`${clinicDate()}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() - days);
  return base.toISOString().slice(0, 10);
};

const cardClass = 'rounded-[10px] border border-gray-100 bg-white p-4 sm:p-5 dark:border-gray-700 dark:bg-gray-800';
const inputClass = 'h-10 rounded-[10px] border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';
const btnSecondary = `inline-flex h-10 items-center gap-2 rounded-[10px] border border-gray-200 bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-transparent dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`;

const StatCard = ({ label, value, sub }) => (
  <div className={cardClass}>
    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</p>
    <p className="mt-1.5 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{value ?? 0}</p>
    {sub && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
  </div>
);

export default function NurseReports() {
  const [tab, setTab] = useState('consultations');
  const [startDate, setStartDate] = useState(() => daysAgo(29));
  const [endDate, setEndDate] = useState(() => clinicDate());
  const [statusFilter, setStatusFilter] = useState('all');
  const [summaryDate, setSummaryDate] = useState(() => clinicDate());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // null | 'breakdown' | 'export'
  const requestId = useRef(0);

  const loadReport = useCallback(async (signal) => {
    if (tab === 'analytics') {
      setLoading(false);
      setError('');
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      let response;
      if (tab === 'consultations') {
        response = await api.get('/nurse/reports/consultations', { params: { start_date: startDate, end_date: endDate }, signal });
      } else if (tab === 'appointments') {
        response = await api.get('/nurse/reports/appointments', { params: { start_date: startDate, end_date: endDate, status: statusFilter }, signal });
      } else {
        response = await api.get('/nurse/reports/daily-summary', { params: { date: summaryDate }, signal });
      }
      if (signal?.aborted || id !== requestId.current) return;
      setData(response.data.data || null);
    } catch (err) {
      if (signal?.aborted || err.code === 'ERR_CANCELED') return;
      const validation = err.response?.data?.errors;
      const firstErr = validation ? Object.values(validation).flat()[0] : null;
      setError(firstErr || err.response?.data?.message || 'Unable to generate report. Please try again.');
      setData(null);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [tab, startDate, endDate, statusFilter, summaryDate]);

  useEffect(() => {
    const controller = new AbortController();
    loadReport(controller.signal);
    return () => controller.abort();
  }, [loadReport]);

  useNurseSync(['consultations', 'appointments', 'queue', 'medicines'], (signal) => loadReport(signal), JSON.stringify([tab, startDate, endDate, statusFilter, summaryDate]));

  const todayDate = clinicDate();
  const monthStart = `${todayDate.slice(0, 7)}-01`;
  const rangePresets = [
    { label: 'Today', start: todayDate, end: todayDate },
    { label: 'Last 7 days', start: daysAgo(6), end: todayDate },
    { label: 'Last 30 days', start: daysAgo(29), end: todayDate },
    { label: 'This month', start: monthStart, end: todayDate },
  ];
  const renderRangePresets = () => (
    <div className="flex flex-wrap items-center gap-1.5 print:hidden">
      {rangePresets.map(p => {
        const active = startDate === p.start && endDate === p.end;
        return (
          <button
            key={p.label}
            type="button"
            onClick={() => { setStartDate(p.start); setEndDate(p.end); }}
            className={`h-9 rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
              active
                ? 'border-maroon-800 bg-maroon-800 text-white'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );

  const buildExportRows = () => {
    if (!data) return { rows: [], filename: 'clinic-report', sheet: 'Report' };
    if (tab === 'consultations') {
      return {
        filename: `PUPBC-Consultation-Report-${startDate}-to-${endDate}`,
        sheet: 'Consultations',
        rows: [
          ['Date & Time', 'Type', 'Student ID', 'Student Name', 'Academic Program', 'Chief Complaint', 'Assessment', 'Certificates', 'Attending Nurse'],
          ...(data.records || []).map(r => [r.date, r.record_type, r.student_id, r.student_name, r.course, r.chief_complaint, r.assessment, r.certificates, r.nurse_name]),
        ],
      };
    }
    if (tab === 'appointments') {
      return {
        filename: `PUPBC-Appointment-Report-${startDate}-to-${endDate}`,
        sheet: 'Appointments',
        rows: [
          ['Reference', 'Date', 'Time Slot', 'Student ID', 'Student Name', 'Academic Program', 'Service', 'Status', 'Archived', 'Concern'],
          ...(data.records || []).map(r => [r.reference_number, r.appointment_date, r.time_slot, r.student_id, r.student_name, r.course, r.service, r.status, r.archived ? 'Yes' : 'No', r.concern]),
        ],
      };
    }
    return {
      filename: `PUPBC-Daily-Summary-${summaryDate}`,
      sheet: 'Daily Summary',
      rows: [
        ['Metric', 'Count'],
        ['Date', data.date],
        ['Completed Consultations', data.consultations],
        ['Emergency Encounters', data.emergencies],
        ['Scheduled Appointments', data.appointments],
        ['Kiosk Check-ins', data.checked_in],
        ['Student Medicines Dispensed (Releases)', data.medicines_dispensed_count],
        ['Student Medicines Dispensed (Units)', data.medicines_dispensed_units],
        ['Faculty Medicines Dispensed (Releases)', data.faculty_dispensings_count],
        ['Faculty Medicines Dispensed (Units)', data.faculty_dispensings_units],
      ],
    };
  };

  const handleExport = (format) => {
    const { rows, filename, sheet } = buildExportRows();
    if (rows.length === 0) return;
    if (format === 'xlsx') downloadFile(toXlsx(rows, sheet), `${filename}.xlsx`);
    else downloadFile(toCsv(rows), `${filename}.csv`);
    setModal(null);
  };

  const activeTabMeta = TABS.find(item => item.key === tab);
  const recordCount = tab === 'daily' ? (data?.consultation_list || []).length : (data?.records || []).length;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-6 text-gray-900 dark:text-gray-100">
      <NursePageTitle path="/nurse/reports" />

      {/* Clean segmented navigation bar */}
      <div role="tablist" aria-label="Clinic report types" className="flex flex-wrap gap-2 rounded-[10px] border border-gray-100 bg-white p-2 dark:border-gray-700 dark:bg-gray-800">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-sm font-semibold transition sm:flex-none ${focus} ${
              tab === key
                ? 'bg-maroon-800 text-white'
                : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Key metrics */}
      {!loading && data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tab === 'consultations' && (
            <>
              <StatCard label="Completed Consultations" value={data.consultations_count} sub={`${data.date_range?.start_date} to ${data.date_range?.end_date}`} />
              <StatCard label="Emergency Encounters" value={data.emergencies_count} />
              <StatCard label="Total Clinic Visits" value={data.total_visits} />
              <StatCard label="Certificates Issued" value={data.certificates_issued} />
            </>
          )}
          {tab === 'appointments' && (
            <>
              <StatCard label="Total Appointments" value={data.total} sub={`${data.date_range?.start_date} to ${data.date_range?.end_date}`} />
              <StatCard label="Completed" value={data.by_status?.completed} />
              <StatCard label="Approved & Pending" value={(data.by_status?.approved || 0) + (data.by_status?.pending || 0)} sub={`${data.by_status?.approved || 0} approved · ${data.by_status?.pending || 0} pending`} />
              <StatCard label="Declined / Cancelled / Expired" value={(data.by_status?.rejected || 0) + (data.by_status?.cancelled || 0) + (data.by_status?.expired || 0)} />
            </>
          )}
          {tab === 'daily' && (
            <>
              <StatCard label="Scheduled Appointments" value={data.appointments} sub={`Date: ${data.date}`} />
              <StatCard label="Kiosk Check-ins" value={data.checked_in} />
              <StatCard label="Completed Consultations" value={data.consultations} sub={`${data.emergencies || 0} emergency encounters`} />
              <StatCard label="Medicines Dispensed (Units)" value={(data.medicines_dispensed_units || 0) + (data.faculty_dispensings_units || 0)} sub={`${data.medicines_dispensed_units || 0} student · ${data.faculty_dispensings_units || 0} faculty`} />
            </>
          )}
        </div>
      )}

      {tab === 'analytics' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-[10px] border border-gray-200 bg-white p-4">
            <div>
              <label htmlFor="analytics-start-date" className="mb-1 block text-xs font-semibold text-gray-500">Start Date</label>
              <input id="analytics-start-date" type="date" value={startDate} max={endDate} onChange={e => setStartDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="analytics-end-date" className="mb-1 block text-xs font-semibold text-gray-500">End Date</label>
              <input id="analytics-end-date" type="date" value={endDate} min={startDate} onChange={e => setEndDate(e.target.value)} className={inputClass} />
            </div>
            {renderRangePresets()}
          </div>
          <ClinicAnalyticsPanel startDate={startDate} endDate={endDate} />
        </div>
      ) : (
      <NurseListCard
        aria-label={`${activeTabMeta?.label} report`}
        aria-busy={loading}
        icon={activeTabMeta?.icon || FileText}
        title={<>{activeTabMeta?.label} Report<CountChip>{loading ? '…' : recordCount}</CountChip></>}
        description={activeTabMeta?.desc}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button type="button" onClick={() => setModal('breakdown')} disabled={loading || !data} className={btnSecondary}>
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              View Summary
            </button>
            <button
              type="button"
              onClick={() => setModal('export')}
              disabled={loading || !data}
              className={`inline-flex h-10 items-center gap-2 rounded-[10px] bg-maroon-800 px-4 text-sm font-semibold text-white hover:bg-maroon-900 disabled:opacity-50 ${focus}`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export / Print
            </button>
          </div>
        }
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            {tab === 'daily' ? (
              <div>
                <label htmlFor="report-daily-date" className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">Summary Date</label>
                <input id="report-daily-date" type="date" value={summaryDate} onChange={e => setSummaryDate(e.target.value)} className={inputClass} />
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="report-start-date" className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">Start Date</label>
                  <input id="report-start-date" type="date" value={startDate} max={endDate} onChange={e => setStartDate(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="report-end-date" className="mb-1 block text-xs font-semibold text-gray-500">End Date</label>
                  <input id="report-end-date" type="date" value={endDate} min={startDate} onChange={e => setEndDate(e.target.value)} className={inputClass} />
                </div>
                {renderRangePresets()}
                {tab === 'appointments' && (
                  <div>
                    <label htmlFor="report-status" className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">Status</label>
                    <select id="report-status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={inputClass}>
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="completed">Completed</option>
                      <option value="rejected">Declined</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="expired">Expired</option>
                    </select>
                  </div>
                )}
              </>
            )}
            <button type="button" onClick={() => loadReport()} disabled={loading} className={btnSecondary}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      >
        {loading ? (
          <div className="p-5"><NursePageSkeleton contentOnly label="Generating clinic report" /></div>
        ) : data && tab === 'consultations' ? (
          (data.records || []).length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">No consultation records found for this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                  <tr>
                    {['Date & Time', 'Type', 'Student', 'Program', 'Complaint', 'Assessment', 'Certificates', 'Nurse'].map(col => (
                      <th key={col} scope="col" className="whitespace-nowrap px-4 py-3">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {data.records.map(r => (
                    <tr key={`${r.record_type}-${r.id}`} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-gray-500 dark:text-gray-400">{r.date}</td>
                      <td className="whitespace-nowrap px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.record_type === 'Emergency' ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300' : 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300'}`}>{r.record_type}</span></td>
                      <td className="px-4 py-3"><p className="font-semibold">{r.student_name}</p><p className="font-mono text-xs text-gray-400">{r.student_id}</p></td>
                      <td className="whitespace-nowrap px-4 py-3">{r.course}</td>
                      <td className="max-w-56 px-4 py-3">{r.chief_complaint}</td>
                      <td className="max-w-56 px-4 py-3 text-gray-600 dark:text-gray-300">{r.assessment}</td>
                      <td className="px-4 py-3 text-xs">{r.certificates}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500 dark:text-gray-400">{r.nurse_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : data && tab === 'appointments' ? (
          (data.records || []).length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">No appointments found for this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                  <tr>
                    {['Reference', 'Date', 'Time', 'Student', 'Program', 'Service', 'Status'].map(col => (
                      <th key={col} scope="col" className="whitespace-nowrap px-4 py-3">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {data.records.map(r => (
                    <tr key={r.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{r.reference_number}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{r.appointment_date}</td>
                      <td className="whitespace-nowrap px-4 py-3">{r.time_slot}</td>
                      <td className="px-4 py-3"><p className="font-semibold">{r.student_name}</p><p className="font-mono text-xs text-gray-400">{r.student_id}</p></td>
                      <td className="whitespace-nowrap px-4 py-3">{r.course}</td>
                      <td className="whitespace-nowrap px-4 py-3">{r.service}</td>
                      <td className="whitespace-nowrap px-4 py-3 capitalize">{r.status}{r.archived ? ' (Archived)' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : data && tab === 'daily' ? (
          (data.consultation_list || []).length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">No completed consultations recorded on {data.date}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                  <tr>{['Time', 'Student', 'Chief Complaint', 'Attending Nurse'].map(col => <th key={col} scope="col" className="px-4 py-3">{col}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {data.consultation_list.map(c => (
                    <tr key={c.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">{c.time}</td>
                      <td className="px-4 py-3"><p className="font-semibold">{c.student_name}</p><p className="font-mono text-xs text-gray-400">{c.student_id}</p></td>
                      <td className="px-4 py-3">{c.chief_complaint}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500 dark:text-gray-400">{c.nurse_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </NurseListCard>
      )}

      {/* Summary & Breakdown Modal */}
      {modal === 'breakdown' && data && (
        <ModalShell labelledBy="report-breakdown-title" onClose={() => setModal(null)} busy={false} width="max-w-3xl">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <BarChart3 size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="report-breakdown-title" className="font-bold text-gray-900 dark:text-white">{activeTabMeta?.label} Breakdown</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                {tab === 'daily' ? `Summary for ${data.date}` : `${data.date_range?.start_date} to ${data.date_range?.end_date}`}
              </p>
            </div>
            <button type="button" onClick={() => setModal(null)} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="grid gap-5 overflow-y-auto p-5 sm:grid-cols-2 sm:p-6">
            {tab === 'consultations' && (
              <>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">Visits by Academic Program</h3>
                  {(data.by_course || []).length === 0 ? <p className="text-sm text-gray-500">No visits in this period.</p> : (
                    <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                      {data.by_course.map(item => (
                        <li key={item.course} className="flex justify-between py-2"><span>{item.course}</span><span className="font-semibold tabular-nums">{item.count}</span></li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">Top Chief Complaints</h3>
                  {(data.top_complaints || []).length === 0 ? <p className="text-sm text-gray-500">No complaints in this period.</p> : (
                    <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                      {data.top_complaints.map(item => (
                        <li key={item.complaint} className="flex justify-between gap-3 py-2"><span className="truncate">{item.complaint}</span><span className="font-semibold tabular-nums">{item.count}</span></li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
            {tab === 'appointments' && (
              <>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">By Status</h3>
                  <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                    {Object.entries(data.by_status || {}).map(([status, count]) => (
                      <li key={status} className="flex justify-between py-2 capitalize"><span>{status === 'rejected' ? 'Declined' : status}</span><span className="font-semibold tabular-nums">{count}</span></li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">By Service</h3>
                  {(data.by_service || []).length === 0 ? <p className="text-sm text-gray-500">No appointments in this period.</p> : (
                    <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                      {data.by_service.map(item => (
                        <li key={item.service} className="flex justify-between py-2"><span>{item.service}</span><span className="font-semibold tabular-nums">{item.count}</span></li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
            {tab === 'daily' && (
              <>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">Appointments ({data.date})</h3>
                  <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                    {Object.entries(data.appointments_by_status || {}).map(([status, count]) => (
                      <li key={status} className="flex justify-between py-2 capitalize"><span>{status === 'rejected' ? 'Declined' : status}</span><span className="font-semibold tabular-nums">{count}</span></li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-[10px] border border-gray-100 p-4 dark:border-gray-700">
                  <h3 className="mb-3 text-sm font-bold">Queue &amp; Dispensing</h3>
                  <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                    <li className="flex justify-between py-2"><span>Checked In</span><span className="font-semibold tabular-nums">{data.queue_summary?.checked_in ?? 0}</span></li>
                    <li className="flex justify-between py-2"><span>Active in Queue</span><span className="font-semibold tabular-nums">{(data.queue_summary?.waiting ?? 0) + (data.queue_summary?.called ?? 0) + (data.queue_summary?.serving ?? 0)}</span></li>
                    <li className="flex justify-between py-2"><span>Queue Completed</span><span className="font-semibold tabular-nums">{data.queue_summary?.completed ?? 0}</span></li>
                    <li className="flex justify-between py-2"><span>No Show</span><span className="font-semibold tabular-nums">{data.queue_summary?.no_show ?? 0}</span></li>
                    <li className="flex justify-between py-2"><span>Student Medicines</span><span className="font-semibold tabular-nums">{data.medicines_dispensed_units ?? 0} units</span></li>
                    <li className="flex justify-between py-2"><span>Faculty Medicines</span><span className="font-semibold tabular-nums">{data.faculty_dispensings_units ?? 0} units</span></li>
                  </ul>
                </section>
              </>
            )}
          </div>
        </ModalShell>
      )}

      {/* Export / Print Modal */}
      {modal === 'export' && (
        <ModalShell labelledBy="report-export-title" onClose={() => setModal(null)} busy={false} width="max-w-md">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <Download size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="report-export-title" className="font-bold text-gray-900 dark:text-white">Export or Print Report</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">Choose how you would like to save this report.</p>
            </div>
            <button type="button" onClick={() => setModal(null)} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="space-y-2.5 p-5 sm:p-6">
            <button type="button" onClick={() => handleExport('xlsx')} className={`flex w-full items-center gap-3 rounded-[10px] border border-gray-200 p-3.5 text-left transition hover:border-maroon-300 hover:bg-maroon-50/40 dark:border-gray-700 dark:hover:bg-gray-700/50 ${focus}`}>
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-green-600" />
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">Download Excel (.xlsx)</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Ready-to-open spreadsheet file for reporting.</p>
              </div>
            </button>
            <button type="button" onClick={() => handleExport('csv')} className={`flex w-full items-center gap-3 rounded-[10px] border border-gray-200 p-3.5 text-left transition hover:border-maroon-300 hover:bg-maroon-50/40 dark:border-gray-700 dark:hover:bg-gray-700/50 ${focus}`}>
              <FileText className="h-5 w-5 shrink-0 text-blue-600" />
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">Download CSV (.csv)</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Plain comma-separated table for data imports.</p>
              </div>
            </button>
            <button type="button" onClick={() => { setModal(null); setTimeout(() => window.print(), 100); }} className={`flex w-full items-center gap-3 rounded-[10px] border border-gray-200 p-3.5 text-left transition hover:border-maroon-300 hover:bg-maroon-50/40 dark:border-gray-700 dark:hover:bg-gray-700/50 ${focus}`}>
              <Printer className="h-5 w-5 shrink-0 text-maroon-800 dark:text-maroon-300" />
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">Print Report</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Send directly to printer or save as PDF.</p>
              </div>
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
