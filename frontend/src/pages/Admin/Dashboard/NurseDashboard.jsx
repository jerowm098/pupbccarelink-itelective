import { getUser } from '../../../services/session';
import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Users, Calendar, Clock, ClipboardList, Activity, CalendarClock, CalendarCheck, CalendarRange, ChevronRight } from 'lucide-react';
import api from '../../../services/api';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import { nurseGreeting } from '../../../utils/nurseGreeting';
import NursePageTitle from '../../../components/NursePageTitle';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import ClinicCalendar from './ClinicCalendar';
import useNurseSync from '../../../hooks/useNurseSync';

const UPCOMING_ROWS = 3;

const NurseDashboard = () => {
  const user = getUser('nurse');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [stats, setStats] = useState({
    todayAppointments: 0,
    confirmedAppointments: 0,
    totalStudents: 0,
    pendingApprovals: 0,
    todayConsultations: 0,
    completedConsultations: 0,
  });
  const [todaySchedule, setTodaySchedule] = useState([]);
  const [todayScheduleTotal, setTodayScheduleTotal] = useState(0);
  const [recentActivity, setRecentActivity] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [scheduleError, setScheduleError] = useState('');
  const [activityError, setActivityError] = useState('');
  const requests = useRef({ stats: 0, schedule: 0, activity: 0 });

  useEffect(() => {
    fetchDashboardData();
    fetchTodaySchedule();
    fetchRecentActivity();
  }, []);

  useNurseSync(['appointments', 'consultations', 'students', 'queue'], () => Promise.all([
    fetchDashboardData(true), fetchTodaySchedule(), fetchRecentActivity(),
  ]));

  const fetchDashboardData = async (silent = false) => {
    const request = ++requests.current.stats;
    try {
      if (!silent) setLoading(true);
      const response = await api.get('/nurse/dashboard-stats');
      if (request !== requests.current.stats) return;
      if (response.data.success) {
        setError('');
        const data = response.data.data;
        setStats({
          todayAppointments: data.today_appointments || data.todayAppointments || 0,
          confirmedAppointments: data.confirmed_appointments || data.confirmedAppointments || 0,
          totalStudents: data.total_students || data.totalStudents || 0,
          pendingApprovals: data.pending_approvals || data.pendingApprovals || 0,
          todayConsultations: data.today_consultations || data.todayConsultations || 0,
          completedConsultations: data.completed_consultations || data.completedConsultations || 0,
        });
        // Approved visits after today (today's are in Today's Schedule).
        const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
        const nextVisits = Array.isArray(data.upcoming_appointments) ? data.upcoming_appointments : [];
        setUpcoming(nextVisits.filter(a => String(a.appointment_date).slice(0, 10) > todayKey).slice(0, UPCOMING_ROWS));
      }
    } catch {
      setError('Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  const fetchTodaySchedule = async () => {
    const request = ++requests.current.schedule;
    try {
      const response = await api.get('/nurse/dashboard/appointments-today');
      if (request !== requests.current.schedule) return;
      if (response.data.success) {
        setScheduleError('');
        const data = response.data.data;
        const appointments = Array.isArray(data) ? data : (data?.data || []);
        setTodayScheduleTotal(appointments.length);
        const formatted = appointments.slice(0, 5).map(a => ({
          time: a.time_slot || formatTime(a.appointment_time),
          name: (a.user?.first_name || a.student?.first_name || '') + ' ' + (a.user?.last_name || a.student?.last_name || ''),
          concern: a.reason || a.concern || 'Appointment',
          status: a.status || 'pending',
        }));
        setTodaySchedule(formatted);
      }
    } catch {
      if (request === requests.current.schedule) {
        setScheduleError("Couldn't load today's schedule.");
      }
    }
  };

  const fetchRecentActivity = async () => {
    const request = ++requests.current.activity;
    try {
      const response = await api.get('/nurse/dashboard/recent-activity');
      if (request !== requests.current.activity) return;
      if (response.data.success) {
        setActivityError('');
        const data = response.data.data;
        const activities = Array.isArray(data) ? data : (data?.data || []);
        // One feed of clinic events (bookings, approvals, check-ins, consultations…).
        setRecentActivity(activities.slice(0, 3).map(a => {
          const at = a.occurred_at || a.created_at;
          return {
            id: a.id,
            text: a.title || a.description || a.text || 'Clinic activity',
            detail: a.detail || a.chief_complaint || '',
            time: formatTimeAgo(at),
            exact: at ? new Date(at).toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '',
            at,
            type: a.tone || 'info',
          };
        }));
      }
    } catch {
      if (request === requests.current.activity) {
        setActivityError("Couldn't load recent activity.");
      }
    }
  };

  const formatTime = (dateString) => {
    if (!dateString) return '--:--';
    const date = new Date(dateString);
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const formatTimeAgo = (dateString) => {
    if (!dateString) return '';
    const now = new Date();
    const date = new Date(dateString);
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return `${diffHrs} hour${diffHrs > 1 ? 's' : ''} ago`;
    const diffDays = Math.floor(diffHrs / 24);
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  };

  const summaryCards = [
    { icon: Calendar, title: "Today's Appointments", value: stats.todayAppointments, to: '/nurse/appointments?date=today', color: 'bg-maroon-50', iconColor: 'text-maroon-700' },
    { icon: Users, title: 'Total Students', value: stats.totalStudents, to: '/nurse/students', color: 'bg-maroon-50', iconColor: 'text-maroon-700' },
    { icon: Clock, title: 'Pending Approvals', value: stats.pendingApprovals, to: '/nurse/appointments?status=pending', color: 'bg-amber-50', iconColor: 'text-amber-700' },
    { icon: ClipboardList, title: "Today's Consultations", value: stats.todayConsultations, to: '/nurse/consultation', color: 'bg-emerald-50', iconColor: 'text-emerald-700' },
  ];


  if (loading) {
    return <NursePageSkeleton variant="dashboard" label="Loading dashboard" />;
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* The greeting is the dashboard's hero title; the header bar shows the breadcrumb. */}
      <NursePageTitle path="/nurse/dashboard" title={nurseGreeting(user)} />
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Clinic totals">
        {summaryCards.map((card) => (
          <Link
            key={card.title}
            to={card.to}
            className="group flex min-w-0 items-center gap-3 rounded-[10px] border border-gray-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-maroon-300 hover:shadow-md sm:gap-4 sm:p-5"
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] ${card.color}`}>
              <card.icon className={`h-5 w-5 ${card.iconColor}`} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-gray-500">{card.title}</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums text-gray-900">{card.value}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-maroon-700" aria-hidden="true" />
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <ClinicCalendar />

          <NurseListCard
            fill
            aria-label="Today's schedule"
            icon={CalendarClock}
            title={<>Today&apos;s Schedule<CountChip>{todayScheduleTotal}</CountChip></>}
            description="Appointments booked for today, earliest time first."
            actions={<Link to="/nurse/appointments?date=today" className="inline-flex items-center gap-1 text-sm font-semibold text-maroon-700 hover:text-maroon-900">View all <ChevronRight className="h-4 w-4" /></Link>}
          >
            {scheduleError ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-red-600 dark:text-red-400">{scheduleError}</p>
                <button type="button" onClick={fetchTodaySchedule} className="mt-2 text-xs font-semibold text-maroon-700 hover:underline dark:text-maroon-400">Retry</button>
              </div>
            ) : todaySchedule.length === 0 ? (
              <div className="py-12 text-center">
                <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[10px] bg-gray-50 dark:bg-gray-700/50">
                  <CalendarCheck className="h-7 w-7 text-gray-300 dark:text-gray-500" />
                </span>
                <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">No appointments for today.</p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {todaySchedule.map((item, i) => (
                  <li key={i}>
                    <Link to="/nurse/appointments?date=today" className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-gray-50">
                      <span className="w-20 shrink-0 text-xs font-bold tabular-nums text-gray-500">{item.time}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-800">{item.name}</p>
                        <p className="truncate text-xs text-gray-500">{item.concern}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                        ['approved', 'confirmed'].includes(item.status)
                          ? 'bg-green-100 text-green-700'
                          : ['rejected', 'cancelled'].includes(item.status)
                            ? 'bg-red-100 text-red-700'
                            : 'bg-yellow-100 text-yellow-700'
                      }`}>{item.status === 'confirmed' ? 'Approved' : item.status === 'rejected' ? 'Declined' : item.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </NurseListCard>
        </div>

        <div className="flex flex-col gap-5">
          <NurseListCard
            aria-label="Upcoming schedule"
            icon={CalendarRange}
            title={<>Upcoming Schedule<CountChip>{upcoming.length}</CountChip></>}
            description={upcoming.length ? 'Next approved visits after today.' : 'No approved visits after today yet.'}
            actions={<Link to="/nurse/appointments" className="inline-flex items-center gap-1 text-sm font-semibold text-maroon-700 hover:text-maroon-900 dark:text-maroon-400">View all <ChevronRight className="h-4 w-4" /></Link>}
          >
            {upcoming.length === 0 ? (
              <div className="py-12 text-center">
                <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[10px] bg-gray-50 dark:bg-gray-700/50">
                  <CalendarRange className="h-7 w-7 text-gray-300 dark:text-gray-500" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">No upcoming visits.</p>
                <p className="mt-1 text-xs text-gray-400">Approved appointments after today will show up here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {upcoming.map((visit) => {
                  const date = new Date(`${String(visit.appointment_date).slice(0, 10)}T00:00:00`);
                  return (
                    <li key={visit.id}>
                      <Link to="/nurse/appointments" className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <span className="flex w-11 shrink-0 flex-col items-center rounded-[10px] bg-maroon-50 py-1 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
                          <span className="text-xs font-bold uppercase leading-tight">{date.toLocaleDateString('en-US', { month: 'short' })}</span>
                          <span className="text-base font-bold leading-tight">{date.getDate()}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{[visit.user?.first_name, visit.user?.last_name].filter(Boolean).join(' ') || 'Student'}</p>
                          <p className="truncate text-xs text-gray-500 dark:text-gray-400">{visit.service || 'Clinic visit'}</p>
                          <p className="text-xs text-gray-400">{date.toLocaleDateString('en-US', { weekday: 'short' })} · {visit.time_slot}</p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </NurseListCard>

          <NurseListCard
            fill
            aria-label="Recent activity"
            icon={Activity}
            title="Recent Activity"
            description="Latest bookings, approvals, and visits."
          >
            {activityError ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-red-600 dark:text-red-400">{activityError}</p>
                <button type="button" onClick={fetchRecentActivity} className="mt-2 text-xs font-semibold text-maroon-700 hover:underline dark:text-maroon-400">Retry</button>
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="px-4 py-10 text-center"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">No recent activity.</p><p className="mt-1 text-xs text-gray-400">Bookings, check-ins, and consultations will show up here.</p></div>
            ) : (
              /* Rows share any spare height so the panel never ends in a blank gap. */
              <ul className="flex flex-1 flex-col divide-y divide-gray-100 dark:divide-gray-700">
                {recentActivity.map((item, i) => (
                  <li key={item.id || i} className="flex flex-1 items-center gap-3 px-4 py-2.5">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      { success: 'bg-green-500', warning: 'bg-orange-500', danger: 'bg-red-500' }[item.type] || 'bg-blue-500'
                    }`} />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-gray-800 dark:text-gray-100">{item.text}</p>
                      {item.detail && <p className="mt-0.5 line-clamp-1 text-xs text-gray-500 dark:text-gray-400">{item.detail}</p>}
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-gray-400">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <time dateTime={item.at} title={item.exact}>{item.time}</time>
                        {item.exact && <span>· {item.exact}</span>}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </NurseListCard>
        </div>
      </div>
    </div>
  );
};

export default NurseDashboard;
