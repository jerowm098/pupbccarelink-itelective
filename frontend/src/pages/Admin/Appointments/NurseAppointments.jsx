import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Clock, CheckCircle, XCircle, Search, User, X, FileText, Stethoscope, ListChecks, Inbox, List, Table2, CalendarClock, ChevronLeft, ChevronRight, Loader2, Eye } from 'lucide-react';
import api from '../../../services/api';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import useNurseSync from '../../../hooks/useNurseSync';
import useDebouncedValue from '../../../hooks/useDebouncedValue';
import { clinicDate, formatAppointmentDate, isClinicSunday } from '../../../utils/appointmentDate';
import { useNurseTimeGuardBypass } from '../../../services/devTools';
import NursePageTitle from '../../../components/NursePageTitle';
import { Pagination } from '../Students/StudentDirectory';
import { NurseToast } from '../../../components/NurseFeedback';
import { searchOnly, textOnly } from '../../../utils/inputFilters';

// Same services students can book on their Appointments page.
const SERVICES = ['Consultation', 'Medical Certificate', 'Medical Clearance', 'Follow-up Checkup', 'Vaccination', 'Other'];
const TIME_SLOTS = [
  '8:00 AM', '8:30 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM',
];
const fieldClass = 'w-full rounded-[10px] border border-gray-200 bg-white py-2.5 text-sm focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';

const PER_PAGE = 5;

// Default action button: border, light shadow, hover, a darker shade while pressed, and a focus ring.
const BTN = 'inline-flex cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 disabled:cursor-not-allowed disabled:opacity-50';
const BTN_PRIMARY = 'border-maroon-800 bg-maroon-800 text-white hover:border-maroon-900 hover:bg-maroon-900 active:bg-maroon-950 focus-visible:ring-maroon-500 dark:border-gray-500 dark:bg-gray-700 dark:hover:bg-gray-600 dark:active:bg-gray-500';
const BTN_DANGER = 'border-red-300 bg-white text-red-700 hover:bg-red-50 active:bg-red-100 focus-visible:ring-red-400 dark:border-red-700 dark:bg-gray-800 dark:text-red-400 dark:hover:bg-red-900/20 dark:active:bg-red-900/40';
const BTN_DANGER_SOLID = 'border-red-600 bg-red-600 text-white hover:border-red-700 hover:bg-red-700 active:bg-red-800 focus-visible:ring-red-400';
const BTN_SECONDARY = 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 active:bg-gray-100 focus-visible:ring-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 dark:active:bg-gray-600';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'completed', label: 'Completed' },
  { key: 'rejected', label: 'Declined' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'expired', label: 'Expired' },
  { key: 'archived', label: 'Archived' },
];

// This page shows the state of the booking request, plus Completed once the visit's
// consultation is saved. Where a visit is in the queue is on the Consultation page.
const stageOf = app => {
  if (app.deleted_at) return 'archived';
  // Approved, but the student never made it to the clinic: the slot is over, so it reads as expired.
  if (app.status === 'approved' && app.no_show) return 'expired';
  return app.status;
};

// Status badge text per stage.
const STAGE_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  completed: 'Completed',
  rejected: 'Declined',
  cancelled: 'Cancelled',
  expired: 'Expired',
  archived: 'Archived',
};
const badgeLabel = stage => STAGE_LABELS[stage] || stage;

function nextValidClinicDate(raw) {
  const today = clinicDate();
  const base = raw && raw >= today ? raw : today;
  if (!isClinicSunday(base)) return base;
  const [y, m, d] = base.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

function RescheduleCalendar({ value, onChange, disabled, bypass }) {
  const today = clinicDate();
  const [month, setMonth] = useState(() => (value || today).slice(0, 7));
  useEffect(() => {
    if (value) setMonth(value.slice(0, 7));
  }, [value]);

  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);

  const shift = (direction) => {
    const d = new Date(Date.UTC(year, monthNumber - 1 + direction, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  return (
    <div className="rounded-[10px] border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-600 dark:bg-gray-900/40">
      <div className="mb-2 flex items-center justify-between">
        <strong className="text-xs font-bold text-gray-800 dark:text-gray-100">{monthLabel}</strong>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous month"
            disabled={disabled || (!bypass && month <= today.slice(0, 7))}
            onClick={() => shift(-1)}
            className="rounded-md p-1 text-gray-600 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={disabled}
            onClick={() => shift(1)}
            className="rounded-md p-1 text-gray-600 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label="Choose new appointment date">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
          <span key={day} className={`py-1 text-[11px] font-semibold ${day === 'Sun' ? 'text-red-400 dark:text-red-400/70' : 'text-gray-400 dark:text-gray-500'}`}>
            {day}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => <span key={`empty-${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const dateStr = `${month}-${String(i + 1).padStart(2, '0')}`;
          const sunday = isClinicSunday(dateStr);
          const unavailable = !bypass && (dateStr < today || sunday);
          const selected = value === dateStr;
          const isToday = dateStr === today;
          return (
            <button
              key={dateStr}
              type="button"
              disabled={disabled || unavailable}
              aria-pressed={selected}
              aria-label={sunday && !bypass ? `${formatAppointmentDate(dateStr, { month: 'long', weekday: 'long' })} (Closed on Sundays)` : formatAppointmentDate(dateStr, { month: 'long', weekday: 'long' })}
              title={sunday && !bypass ? 'Clinic is closed on Sundays' : undefined}
              onClick={() => onChange(dateStr)}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                selected
                  ? 'bg-maroon-800 text-white shadow-sm'
                  : unavailable
                    ? 'cursor-not-allowed text-gray-300 line-through dark:text-gray-600'
                    : isToday
                      ? 'border border-maroon-400 bg-maroon-50 text-maroon-800 hover:bg-maroon-100 dark:border-maroon-500 dark:bg-maroon-900/30 dark:text-maroon-200'
                      : 'text-gray-700 hover:bg-gray-200/80 dark:text-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
        {bypass ? 'Time guard off (Developer Tools) · Asia/Manila' : 'Closed on Sundays · Asia/Manila'}
      </p>
    </div>
  );
}

const NurseAppointments = () => {
  const nurseTimeGuardBypassed = useNurseTimeGuardBypass();
  const [searchParams] = useSearchParams();
  const todayStr = clinicDate();
  const initialStatus = STATUS_TABS.some(t => t.key === searchParams.get('status')) ? searchParams.get('status') : 'all';
  const initialDate = searchParams.get('date') === 'today' ? todayStr : (searchParams.get('date') || '');
  const [appointments, setAppointments] = useState([]);
  const [page, setPage] = useState(1);
  // Table view every time the page opens; List is a switch for this visit only.
  const [view, setView] = useState('table');
  const [meta, setMeta] = useState({ total: 0, last_page: 1, from: 0, to: 0 });
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState(initialStatus);
  const [search, setSearch] = useState('');
  // The list is fetched with this, so typing does not send a request per keystroke.
  const searchTerm = useDebouncedValue(search, 300);
  const [service, setService] = useState('');
  const [date, setDate] = useState(initialDate);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelModal, setCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rescheduleModal, setRescheduleModal] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({ appointment_date: '', time_slot: '' });
  const [rescheduleSlots, setRescheduleSlots] = useState([]);
  const [rescheduleSlotsLoading, setRescheduleSlotsLoading] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const rescheduleSlotsReqRef = useRef(0);
  const actionLoadingRef = useRef(0);
  const requestId = useRef(0);

  const fetchAppointments = useCallback(async signal => {
    if (document.visibilityState === 'hidden') return;
    const request = ++requestId.current;
    try {
      const res = await api.get('/nurse/appointments', {
        signal: signal instanceof AbortSignal ? signal : undefined,
        params: {
          status: filter !== 'all' && filter !== 'archived' ? filter : undefined,
          archived: filter === 'archived' ? 1 : undefined,
          search: searchTerm || undefined,
          service: service || undefined,
          date: date || undefined,
          page,
          per_page: PER_PAGE,
        },
      });
      if (request !== requestId.current) return;
      const data = res.data.data;
      const latest = Array.isArray(data) ? data : (data?.data || []);
      // An action or sync can empty the last page; step back to the new last page.
      if (data?.last_page && page > data.last_page) { setPage(data.last_page); return; }
      setAppointments(latest);
      setMeta({ total: data?.total ?? latest.length, last_page: data?.last_page || 1, from: data?.from || 0, to: data?.to || 0 });
      if (res.data.counts) setCounts(res.data.counts);
      setSelectedAppointment(previous => previous ? latest.find(item => item.id === previous.id) || previous : null);
    } catch (err) {
      if (err.code !== 'ERR_CANCELED') console.error(err);
    } finally {
      if (request === requestId.current) { setLoading(false); }
    }
  }, [filter, searchTerm, service, date, page]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchAppointments(controller.signal);
    return () => controller.abort();
  }, [filter, fetchAppointments]);

  useNurseSync(['appointments', 'students'], fetchAppointments, JSON.stringify([filter, searchTerm, service, date, page]));

  const [submittingAction, setSubmittingAction] = useState(false);

  const handleApprove = async (id) => {
    if (submittingAction) return;
    setSubmittingAction(true);
    const loadingId = ++actionLoadingRef.current;
    try {
      await api.patch(`/nurse/appointments/${id}/approve`, {});
      if (loadingId !== actionLoadingRef.current) return;
      showMessage('Appointment approved successfully!', 'success');
      setSelectedAppointment(null);
      fetchAppointments();
    } catch (err) {
      if (loadingId !== actionLoadingRef.current) return;
      showMessage(err.response?.data?.message || 'Failed to approve', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim() || submittingAction) return;
    setSubmittingAction(true);
    const loadingId = ++actionLoadingRef.current;
    try {
      await api.patch(`/nurse/appointments/${rejectModal}/reject`,
        { reason: rejectReason });
      if (loadingId !== actionLoadingRef.current) return;
      showMessage('Appointment declined.', 'success');
      setRejectModal(null);
      setRejectReason('');
      setSelectedAppointment(null);
      fetchAppointments();
    } catch (err) {
      if (loadingId !== actionLoadingRef.current) return;
      showMessage(err.response?.data?.message || 'Failed to decline', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelReason.trim() || submittingAction) return;
    setSubmittingAction(true);
    const loadingId = ++actionLoadingRef.current;
    try {
      await api.patch(`/nurse/appointments/${cancelModal}/cancel`, { reason: cancelReason });
      if (loadingId !== actionLoadingRef.current) return;
      showMessage('Appointment cancelled.', 'success');
      setCancelModal(null);
      setCancelReason('');
      setSelectedAppointment(null);
      fetchAppointments();
    } catch (err) {
      if (loadingId !== actionLoadingRef.current) return;
      showMessage(err.response?.data?.message || 'Failed to cancel', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  const fetchRescheduleSlots = useCallback(async (targetDate, excludeId, signal, silent = false) => {
    if (!targetDate || (!nurseTimeGuardBypassed && isClinicSunday(targetDate))) {
      setRescheduleSlots([]);
      setRescheduleSlotsLoading(false);
      return;
    }
    const req = ++rescheduleSlotsReqRef.current;
    if (!silent) setRescheduleSlotsLoading(true);
    try {
      const res = await api.get('/nurse/appointments/available-slots', {
        signal,
        params: {
          date: targetDate,
          exclude_appointment_id: excludeId || undefined,
        },
      });
      if (req !== rescheduleSlotsReqRef.current) return;
      setRescheduleSlots(res.data?.data?.slots || []);
    } catch (err) {
      if (err.code === 'ERR_CANCELED' || err.name === 'CanceledError') return;
      if (req === rescheduleSlotsReqRef.current) setRescheduleSlots([]);
    } finally {
      if (!silent && req === rescheduleSlotsReqRef.current) setRescheduleSlotsLoading(false);
    }
  }, [nurseTimeGuardBypassed]);

  useEffect(() => {
    if (!rescheduleModal || !rescheduleForm.appointment_date) return;
    const controller = new AbortController();
    fetchRescheduleSlots(rescheduleForm.appointment_date, rescheduleModal.id, controller.signal, false);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchRescheduleSlots(rescheduleForm.appointment_date, rescheduleModal.id, undefined, true);
      }
    }, 15000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [rescheduleModal, rescheduleForm.appointment_date, fetchRescheduleSlots]);

  const openReschedule = (app) => {
    const rawDate = String(app.appointment_date || '').slice(0, 10);
    const initialDate = nurseTimeGuardBypassed ? (rawDate || clinicDate()) : nextValidClinicDate(rawDate);
    setRescheduleSlots([]);
    setRescheduleForm({
      appointment_date: initialDate,
      time_slot: TIME_SLOTS.includes(app.time_slot) ? app.time_slot : '',
    });
    setRescheduleModal(app);
  };

  const handleRescheduleDateChange = (nextDate) => {
    setRescheduleForm(prev => ({
      ...prev,
      appointment_date: nextDate,
      time_slot: prev.appointment_date === nextDate ? prev.time_slot : '',
    }));
  };

  const selectedRescheduleSlot = rescheduleSlots.find(s => s.time === rescheduleForm.time_slot);
  const rescheduleSlotValid = Boolean(
    rescheduleForm.appointment_date
    && rescheduleForm.time_slot
    && selectedRescheduleSlot
    && !selectedRescheduleSlot.isFull
    && (nurseTimeGuardBypassed || !selectedRescheduleSlot.is_past)
    && !rescheduleSlotsLoading
  );

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleModal || !rescheduleForm.appointment_date || !rescheduleForm.time_slot || rescheduling) return;
    if (!nurseTimeGuardBypassed && isClinicSunday(rescheduleForm.appointment_date)) {
      showMessage('The clinic is closed on Sundays. Please select Monday to Saturday.', 'error');
      return;
    }
    if (!rescheduleSlotValid) {
      showMessage('Please choose an available time slot.', 'error');
      return;
    }
    setRescheduling(true);
    try {
      await api.patch(
        `/nurse/appointments/${rescheduleModal.id}/reschedule`,
        rescheduleForm,
        rescheduleModal.sync_version ? { headers: { 'If-Match': rescheduleModal.sync_version } } : undefined
      );
      showMessage('Appointment rescheduled and student notified.', 'success');
      setRescheduleModal(null);
      setSelectedAppointment(null);
      fetchAppointments();
    } catch (err) {
      const errors = err.response?.data?.errors;
      const firstErr = errors ? Object.values(errors).flat()[0] : null;
      showMessage(firstErr || err.response?.data?.message || 'Failed to reschedule appointment.', 'error');
    } finally {
      setRescheduling(false);
    }
  };

  const showMessage = (msg, type) => {
    setMessage(msg);
    setMessageType(type);
    setTimeout(() => setMessage(''), 3000);
  };

  const formatDate = (value) => formatAppointmentDate(value, { weekday: 'short' });

  const changeView = next => setView(next);

  // When the student booked it — the list is ordered newest booking first.
  const formatBooked = (value) => {
    const booked = new Date(value);
    if (!value || Number.isNaN(booked.getTime())) return '';
    const minutes = Math.floor((Date.now() - booked.getTime()) / 60000);
    if (minutes < 1) return 'Booked just now';
    if (minutes < 60) return `Booked ${minutes} min ago`;
    if (minutes < 24 * 60) return `Booked ${Math.floor(minutes / 60)} hr ago`;
    return `Booked ${booked.toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
  };

  const filtered = Array.isArray(appointments) ? appointments : [];

  const statusColors = {
    pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/30',
    approved: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800/30',
    completed: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800/30',
    cancelled: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800/30',
    rejected: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800/30',
    expired: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-700/40 dark:text-gray-300 dark:border-gray-700',
  };

  const statusConfig = {
    pending: { icon: Clock },
    approved: { icon: CheckCircle },
    completed: { icon: CheckCircle },
    cancelled: { icon: XCircle },
    rejected: { icon: XCircle },
    expired: { icon: XCircle },
  };

  // On phones the badge and the action buttons shrink to their icons; the label stays as a tooltip and for screen readers.
  const statusBadge = app => {
    const stage = stageOf(app);
    const StatusIcon = (statusConfig[stage] || statusConfig.pending).icon;
    const label = badgeLabel(stage);
    return (
      <span title={label} aria-label={label} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border p-1.5 text-xs font-semibold sm:px-2.5 sm:py-1 ${statusColors[stage] || statusColors.expired}`}>
        <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" /><span className="hidden sm:inline">{label}</span>
      </span>
    );
  };

  // Row buttons: compact on desktop so Approve and Decline fit cleanly without scrolling.
  const primaryBtn = `${BTN} ${BTN_PRIMARY} px-2.5 py-1.5 text-xs`;
  const declineBtn = `${BTN} ${BTN_DANGER} px-2.5 py-1.5 text-xs`;
  const actionBtn = (className, Icon, label, onClick, disabled = false) => (
    <button type="button" onClick={onClick} disabled={disabled} className={className} title={label} aria-label={label}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" /><span className="hidden sm:inline">{label}</span>
    </button>
  );

  const canReschedule = app => !app.deleted_at && ['pending', 'approved'].includes(app.status) && !app.checked_in_at && !app.no_show;

  /*
   * Shared by the list cards and the table rows. Pending requests show Approve / Decline only;
   * Reschedule is inside the details popup modal when clicking a row.
   */
  const rowActions = app => {
    if (app.deleted_at) return null;
    if (app.status === 'pending') {
      return (
        <div className="flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
          {actionBtn(primaryBtn, CheckCircle, 'Approve', () => handleApprove(app.id))}
          {actionBtn(declineBtn, X, 'Decline', () => setRejectModal(app.id))}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setSelectedAppointment(app)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-[10px] border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:border-maroon-300 hover:bg-maroon-50 hover:text-maroon-800"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          View
        </button>
      </div>
    );
  };

  useEffect(() => {
    if (!selectedAppointment && !rejectModal && !cancelModal && !rescheduleModal) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (rejectModal) setRejectModal(null);
      else if (cancelModal) setCancelModal(null);
      else if (rescheduleModal && !rescheduling) setRescheduleModal(null);
      else if (selectedAppointment) setSelectedAppointment(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedAppointment, rejectModal, cancelModal, rescheduleModal, rescheduling]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-6">
      {/* Action results show as a floating toast */}
      <NurseToast message={message} type={messageType} onClose={() => setMessage('')} />

      <NursePageTitle path="/nurse/appointments" />
      {/* Search and filters: one row, search first, then the service, the date and Clear filters. */}
      <section aria-label="Search and filters" className="rounded-[10px] border border-gray-100 bg-white p-3 dark:border-gray-700 dark:bg-gray-800 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
            <input
              aria-label="Search appointments"
              className={`${fieldClass} pl-10 pr-4`}
              value={search}
              onChange={(e) => { setSearch(searchOnly(e.target.value)); setPage(1); }}
              placeholder="Search student name or student number..."
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:flex lg:shrink-0">
            <select aria-label="Filter by service" className={`${fieldClass} px-3 lg:w-52`} value={service} onChange={(e) => { setService(e.target.value); setPage(1); }}>
              <option value="">All services</option>
              {SERVICES.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <div className="flex items-center gap-2">
              <input type="date" aria-label="Filter by appointment date" className={`${fieldClass} px-3 lg:w-44`} value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} />
              <button
                type="button"
                onClick={() => { setDate(date === todayStr ? '' : todayStr); setPage(1); }}
                aria-pressed={date === todayStr}
                className={`cursor-pointer whitespace-nowrap rounded-[10px] border px-3 py-2.5 text-sm font-semibold transition-colors ${
                  date === todayStr
                    ? 'border-maroon-800 bg-maroon-800 text-white'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                Today
              </button>
            </div>
            <button type="button" onClick={() => { setSearch(''); setService(''); setDate(''); setPage(1); }} disabled={!search && !service && !date}
              className="cursor-pointer whitespace-nowrap rounded-[10px] border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
              Clear filters
            </button>
          </div>
        </div>
      </section>

      {/* Status tabs: their own card under the search, filtering the requests below. */}
      <section aria-label="Appointment status" className="rounded-[10px] border border-gray-100 bg-white p-2 dark:border-gray-700 dark:bg-gray-800">
        <div role="group" aria-label="Filter appointments by status" className="flex gap-1 overflow-x-auto">
          {STATUS_TABS.map(f => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setPage(1); }}
              className={`flex-1 shrink-0 whitespace-nowrap rounded-[10px] px-3 py-2.5 text-sm font-semibold capitalize transition-colors ${
                filter === f.key
                  ? 'bg-maroon-800 text-white'
                  : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200'
              }`}>
              {f.label}
              <span className="ml-1.5 text-xs opacity-75">({counts[f.key] ?? 0})</span>
            </button>
          ))}
        </div>
      </section>

      {/* Requests card: its own heading, and the bookings in a nested panel. */}
      <NurseListCard
        aria-label="Appointment requests"
        aria-busy={loading}
        icon={ListChecks}
        title={<>Appointment requests<CountChip>{loading ? '…' : meta.total}</CountChip></>}
        description="Pending approval requests appear at the top, followed by newest bookings. Approve, reschedule, or decline requests right here."
        actions={
          <div role="group" aria-label="Choose how to view appointments" className="flex rounded-[10px] bg-gray-100 p-1 dark:bg-gray-700/60">
            {[{ key: 'table', label: 'Table', icon: Table2 }, { key: 'list', label: 'List', icon: List }].map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => changeView(key)}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm font-semibold transition-colors ${
                  view === key ? 'bg-white text-maroon-800 shadow-sm dark:bg-gray-800 dark:text-maroon-300' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                }`}>
                <Icon className="h-4 w-4" aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        }
      >
        {loading ? (
          <div className="p-3 sm:p-4"><NursePageSkeleton contentOnly label="Loading appointments" /></div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center">
            <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[10px] bg-gray-50 dark:bg-gray-700/50"><Inbox className="h-8 w-8 text-gray-300 dark:text-gray-500" /></span>
            <p className="text-gray-500 dark:text-gray-400 font-medium">No appointments found</p>
            <p className="text-sm text-gray-400 dark:text-gray-400 mt-1">
              {filter !== 'all' ? `No ${badgeLabel(filter).toLowerCase()} appointments.` : 'All clear!'}
            </p>
          </div>
        ) : (
          view === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Appointment requests, newest booking first</caption>
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-medium text-gray-500 dark:border-gray-700 dark:bg-gray-900/50 dark:text-gray-400">
                  <tr>{['Student', 'Appointment Reason', 'Appointment', 'Status', 'Actions'].map(label => <th scope="col" key={label} className="whitespace-nowrap px-3 py-3 sm:px-4">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {filtered.map(app => (
                    <tr key={app.id} onClick={() => setSelectedAppointment(app)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="px-3 py-3 sm:px-4">
                        <p className="whitespace-nowrap font-semibold text-gray-900 dark:text-white">{app.user?.first_name} {app.user?.last_name}</p>
                        <p className="font-mono text-xs text-gray-400">{app.user?.student_id || ''}</p>
                        <p className="whitespace-nowrap text-xs text-gray-400"><span className="font-mono">{app.reference_number}</span>{app.created_at && ` · ${formatBooked(app.created_at)}`}</p>
                      </td>
                      {/* Reason: the student's stated concern, with the booked service underneath. */}
                      <td className="px-3 py-3 sm:px-4">
                        <div className="min-w-[150px] max-w-[240px]">
                          <p className={`line-clamp-1 font-medium ${app.concern ? 'text-gray-900 dark:text-white' : 'italic text-gray-400'}`} title={app.concern || undefined}>{app.concern || 'No concern specified'}</p>
                          <p className="text-xs text-blue-600 dark:text-blue-400">{app.service}</p>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-gray-600 sm:px-4 dark:text-gray-300">{formatDate(app.appointment_date)}<span className="block text-xs text-gray-400">{app.time_slot}</span></td>
                      <td className="px-3 py-3 sm:px-4">{statusBadge(app)}</td>
                      <td className="px-3 py-3 sm:px-4">{rowActions(app)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2 p-3 sm:p-4">
              {filtered.map(app => {
                return (
                  <motion.div key={app.id} layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    onClick={() => setSelectedAppointment(app)}
                    className="cursor-pointer rounded-[10px] border border-gray-100 bg-white p-4 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700/40">

                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 dark:bg-maroon-900/20">
                          <User className="w-5 h-5 text-maroon-800 dark:text-maroon-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-gray-900 dark:text-white text-sm sm:text-base truncate">
                              {app.user?.first_name} {app.user?.last_name}
                            </h3>
                            <span className="text-xs text-gray-400 font-mono">{app.user?.student_id || ''}</span>
                          </div>
                          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{app.service}</p>
                          <p className="text-xs text-gray-400 dark:text-gray-400 mt-0.5">
                            <span className="font-mono">{app.reference_number}</span>
                            {app.created_at && <span> · {formatBooked(app.created_at)}</span>}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-gray-400 dark:text-gray-400">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />{formatDate(app.appointment_date)}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />{app.time_slot}
                            </span>
                          </div>
                          {app.concern && (
                            <p className="text-xs text-gray-400 dark:text-gray-400 mt-1.5 line-clamp-1">{app.concern}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        {statusBadge(app)}
                        {rowActions(app)}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )
        )}
        {meta.total > 0 && <Pagination meta={meta} page={page} onPage={setPage} loading={loading} entity="appointments" />}
      </NurseListCard>

      <AnimatePresence>
        {selectedAppointment && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            onClick={() => setSelectedAppointment(null)}>

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-[10px] bg-white shadow-2xl dark:bg-gray-800"
              onClick={e => e.stopPropagation()}>

              <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-3">
                <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border ${statusColors[stageOf(selectedAppointment)]}`}>
                  {(() => { const Icon = (statusConfig[stageOf(selectedAppointment)] || statusConfig.pending).icon; return <Icon className="w-3.5 h-3.5" />; })()}
                  {badgeLabel(stageOf(selectedAppointment))}
                </span>
                <button type="button" onClick={() => setSelectedAppointment(null)} aria-label="Close" className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-[10px]">
                  <X className="w-5 h-5 text-gray-400" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4" style={{ WebkitOverflowScrolling: 'touch' }}>

                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 bg-maroon-50 dark:bg-maroon-900/20 rounded-[10px] flex items-center justify-center flex-shrink-0">
                    <User className="w-5 h-5 text-maroon-800 dark:text-maroon-400" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-gray-900 dark:text-white">
                      {selectedAppointment.user?.first_name} {selectedAppointment.user?.last_name}
                    </h3>
                    <p className="text-xs text-gray-400 dark:text-gray-400 font-mono">
                      {selectedAppointment.user?.student_id} · {selectedAppointment.reference_number}
                    </p>
                    {selectedAppointment.created_at && (
                      <p className="text-xs text-gray-400 dark:text-gray-400 mt-0.5">{formatBooked(selectedAppointment.created_at)}</p>
                    )}
                  </div>
                </div>

                {selectedAppointment.status === 'pending' && (
                  <div className="bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800/20 rounded-[10px] p-3.5 mb-4">
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 text-yellow-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-yellow-800 dark:text-yellow-400">Pending Review</p>
                        <p className="text-xs text-yellow-700 dark:text-yellow-500 mt-0.5">This appointment needs you to approve, reschedule, or decline it.</p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-gray-50 dark:bg-gray-700/30 rounded-[10px] p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <Stethoscope className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-400 dark:text-gray-400 uppercase tracking-wider">Service</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{selectedAppointment.service}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-400 dark:text-gray-400 uppercase tracking-wider">Date</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{formatDate(selectedAppointment.appointment_date)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Clock className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-400 dark:text-gray-400 uppercase tracking-wider">Time</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{selectedAppointment.time_slot}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <FileText className="w-4 h-4 text-gray-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-400 dark:text-gray-400 uppercase tracking-wider">Concern</p>
                      <p className="text-sm text-gray-700 dark:text-gray-300">{selectedAppointment.concern || 'No concern specified'}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="shrink-0 space-y-2 border-t border-gray-100 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-800">
                {selectedAppointment.status === 'pending' && !selectedAppointment.deleted_at ? (
                  <>
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() => handleApprove(selectedAppointment.id)}
                      className={`${BTN} ${BTN_PRIMARY} w-full py-2.5 disabled:opacity-50`}>
                      <CheckCircle className="w-4 h-4" aria-hidden="true" />
                      {submittingAction ? 'Approving...' : 'Approve Appointment'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openReschedule(selectedAppointment)}
                        className={`${BTN} ${BTN_SECONDARY} py-2.5`}>
                        <CalendarClock className="w-4 h-4" aria-hidden="true" />
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => { setRejectModal(selectedAppointment.id); }}
                        className={`${BTN} ${BTN_DANGER} py-2.5`}>
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        Decline
                      </button>
                    </div>
                  </>
                ) : canReschedule(selectedAppointment) ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openReschedule(selectedAppointment)}
                      className={`${BTN} ${BTN_PRIMARY} py-2.5`}>
                      <CalendarClock className="w-4 h-4" aria-hidden="true" />
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelModal(selectedAppointment.id)}
                      className={`${BTN} ${BTN_DANGER} py-2.5`}>
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      Cancel
                    </button>
                  </div>
                ) : null}
                <button type="button" onClick={() => setSelectedAppointment(null)}
                  className={`${BTN} ${BTN_SECONDARY} w-full py-2`}>
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {rejectModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setRejectModal(null)}>

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Decline Appointment"
              initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white dark:bg-gray-800 rounded-[10px] w-full max-w-sm shadow-2xl p-6"
              onClick={e => e.stopPropagation()}>

              <div className="w-12 h-12 bg-red-100 dark:bg-red-900/20 rounded-[10px] flex items-center justify-center mx-auto mb-4">
                <XCircle className="w-6 h-6 text-red-500" />
              </div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white text-center">Decline Appointment</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-1">Please provide a reason for declining.</p>

              <textarea
                aria-label="Reason for declining"
                value={rejectReason}
                onChange={(e) => setRejectReason(textOnly(e.target.value))}
                placeholder="Enter reason for declining..."
                rows={3}
                className="w-full mt-4 border border-gray-200 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-[10px] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 resize-none"
              />

              <div className="flex gap-3 mt-4">
                <button type="button" disabled={submittingAction} onClick={() => { setRejectModal(null); setRejectReason(''); }}
                  className={`${BTN} ${BTN_SECONDARY} flex-1 py-2.5 disabled:opacity-50`}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={!rejectReason.trim() || submittingAction}
                  className={`${BTN} ${BTN_DANGER_SOLID} flex-1 py-2.5 disabled:opacity-50`}>
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  {submittingAction ? 'Declining...' : 'Decline'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {rescheduleModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
            onClick={() => !rescheduling && setRescheduleModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-[10px] bg-white shadow-2xl dark:bg-gray-800"
              onClick={e => e.stopPropagation()}>
              <div className="shrink-0 border-b border-gray-100 px-6 pt-5 pb-4 dark:border-gray-700">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[10px] bg-maroon-50 dark:bg-maroon-900/20">
                  <CalendarClock className="h-5 w-5 text-maroon-800 dark:text-maroon-400" />
                </div>
                <h3 className="text-center text-base font-bold text-gray-900 dark:text-white">Reschedule Appointment</h3>
                <p className="mt-1 text-center text-xs text-gray-500 dark:text-gray-400">
                  {rescheduleModal.user?.first_name} {rescheduleModal.user?.last_name} · {rescheduleModal.reference_number}
                </p>
              </div>

              <form onSubmit={handleReschedule} className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">New Date (Mon–Sat)</label>
                      {rescheduleForm.appointment_date && (
                        <span className="text-xs font-semibold text-maroon-700 dark:text-maroon-300">
                          {formatAppointmentDate(rescheduleForm.appointment_date, { weekday: 'short' })}
                        </span>
                      )}
                    </div>
                    <RescheduleCalendar
                      value={rescheduleForm.appointment_date}
                      onChange={handleRescheduleDateChange}
                      disabled={rescheduling}
                      bypass={nurseTimeGuardBypassed}
                    />
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">Available Time Slots</label>
                      <span className="text-[11px] text-gray-400">Live slot availability</span>
                    </div>
                    {rescheduleSlotsLoading ? (
                      <div className="flex items-center justify-center gap-2 rounded-[10px] border border-gray-200 py-6 text-xs text-gray-500 dark:border-gray-600 dark:text-gray-400">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading slot availability…
                      </div>
                    ) : rescheduleSlots.length === 0 ? (
                      <div className="rounded-[10px] border border-dashed border-gray-200 px-3 py-5 text-center text-xs text-gray-500 dark:border-gray-600 dark:text-gray-400">
                        No slots available for this date.{' '}
                        <button
                          type="button"
                          onClick={() => fetchRescheduleSlots(rescheduleForm.appointment_date, rescheduleModal.id)}
                          className="font-semibold text-maroon-700 underline dark:text-maroon-300"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Choose new time slot">
                        {TIME_SLOTS.map((time) => {
                          const slot = rescheduleSlots.find(s => s.time === time);
                          const isPast = !nurseTimeGuardBypassed && Boolean(slot?.is_past);
                          const isFull = Boolean(slot?.isFull) && !isPast;
                          const unavailable = !slot || isPast || isFull;
                          const selected = rescheduleForm.time_slot === time;
                          const capacity = slot ? (slot.max || (slot.available + (slot.booked || 0)) || 10) : 10;
                          const statusText = !slot ? 'Unavailable' : isPast ? 'Past' : isFull ? 'Full' : `${slot.available}/${capacity} slots`;
                          return (
                            <button
                              key={time}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              disabled={rescheduling || unavailable}
                              onClick={() => setRescheduleForm(prev => ({ ...prev, time_slot: time }))}
                              className={`flex flex-col items-center justify-center rounded-[10px] border px-2 py-2 text-center transition-colors ${
                                selected
                                  ? 'border-maroon-800 bg-maroon-800 text-white shadow-sm'
                                  : unavailable
                                    ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 dark:border-gray-700 dark:bg-gray-900/50 dark:text-gray-500'
                                    : 'border-gray-200 bg-white text-gray-800 hover:border-maroon-400 hover:bg-maroon-50/40 dark:border-gray-600 dark:bg-gray-700/50 dark:text-gray-100 dark:hover:border-maroon-400'
                              }`}
                            >
                              <span className="text-xs font-bold">{time}</span>
                              <span className={`mt-0.5 text-[10px] font-medium ${selected ? 'text-white/85' : isFull ? 'text-red-500 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
                                {statusText}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 gap-3 border-t border-gray-100 px-6 py-4 dark:border-gray-700">
                  <button type="button" disabled={rescheduling} onClick={() => setRescheduleModal(null)}
                    className={`${BTN} ${BTN_SECONDARY} flex-1 py-2.5`}>
                    Cancel
                  </button>
                  <button type="submit" disabled={rescheduling || !rescheduleSlotValid}
                    className={`${BTN} ${BTN_PRIMARY} flex-1 py-2.5`}>
                    {rescheduling ? 'Saving…' : 'Save Schedule'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {cancelModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            onClick={() => setCancelModal(null)}>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Cancel Appointment"
              initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-gray-800 rounded-[10px] w-full max-w-sm shadow-2xl p-6"
              onClick={e => e.stopPropagation()}>
              <h3 className="text-base font-bold text-gray-900 dark:text-white text-center">Cancel Appointment</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-1">Please provide a cancellation reason.</p>
              <textarea
                aria-label="Reason for cancellation"
                value={cancelReason}
                onChange={e => setCancelReason(textOnly(e.target.value))}
                placeholder="Enter reason for cancellation..."
                rows={3}
                className="w-full mt-4 border border-gray-200 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-[10px] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-gray-500/20 resize-none"
              />
              <div className="flex gap-3 mt-4">
                <button type="button" disabled={submittingAction} onClick={() => { setCancelModal(null); setCancelReason(''); }} className="flex-1 py-3 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 font-semibold rounded-[10px] text-sm disabled:opacity-50">Back</button>
                <button type="button" onClick={handleCancel} disabled={!cancelReason.trim() || submittingAction} className="flex-1 py-3 bg-gray-700 text-white font-semibold rounded-[10px] text-sm disabled:opacity-50">{submittingAction ? 'Cancelling...' : 'Confirm'}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};

export default NurseAppointments;
