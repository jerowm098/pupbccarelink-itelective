import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Calendar, Loader2, Pill, RefreshCw, ShieldAlert, Stethoscope, Users } from 'lucide-react';
import api from '../../../services/api';
import useNurseSync from '../../../hooks/useNurseSync';

const card = 'rounded-[10px] border border-gray-200/80 bg-white p-4 sm:p-5 shadow-xs';

function HorizontalBars({ items = [], emptyText = 'No records in this period.', barColor = 'bg-maroon-800' }) {
  if (!items.length) return <p className="py-6 text-center text-xs text-gray-500">{emptyText}</p>;
  const max = Math.max(1, ...items.map(i => i.count || 0));
  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(4, Math.round(((item.count || 0) / max) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-gray-700" title={item.label}>{item.label}</span>
              <span className="shrink-0 font-bold tabular-nums text-gray-900">{item.count}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TrendChart({ trend = [] }) {
  if (!trend.length) return <p className="py-10 text-center text-xs text-gray-500">No trend data available.</p>;
  const max = Math.max(1, ...trend.map(d => Math.max(d.consultations || 0, d.appointments || 0)));
  const step = Math.max(1, Math.ceil(trend.length / 8));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs font-medium text-gray-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-maroon-800" />Consultations</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-teal-600" />Appointments</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex h-44 min-w-[460px] items-end gap-1.5 border-b border-gray-200 pb-2 pt-4">
          {trend.map((d, idx) => {
            const cHeight = Math.round(((d.consultations || 0) / max) * 100);
            const aHeight = Math.round(((d.appointments || 0) / max) * 100);
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.label}: ${d.consultations} consultations, ${d.appointments} appointments, ${d.checkins} check-ins`}>
                <div className="flex h-32 w-full items-end justify-center gap-0.5">
                  <div className="w-2.5 rounded-t bg-maroon-800 transition-all" style={{ height: `${Math.max(d.consultations ? 6 : 2, cHeight)}%` }} />
                  <div className="w-2.5 rounded-t bg-teal-600 transition-all" style={{ height: `${Math.max(d.appointments ? 6 : 2, aHeight)}%` }} />
                </div>
                <span className="text-[10px] tabular-nums text-gray-400">
                  {idx % step === 0 || idx === trend.length - 1 ? d.label : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function ClinicAnalyticsPanel({ startDate, endDate }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/nurse/analytics', {
        params: { start_date: startDate, end_date: endDate },
      });
      setAnalytics(data?.data || null);
    } catch (err) {
      if (!silent) setError(err.response?.data?.message || 'Unable to load clinic analytics.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => { load(false); }, [load]);
  useNurseSync(['consultations', 'appointments', 'queue', 'medicines'], () => load(true));

  if (loading && !analytics) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[10px] border border-gray-200 bg-white p-12 text-sm text-gray-500">
        <Loader2 className="h-5 w-5 animate-spin text-maroon-800" /> Loading clinic analytics…
      </div>
    );
  }

  if (error && !analytics) {
    return (
      <div className="rounded-[10px] border border-red-200 bg-red-50 p-5 text-sm text-red-700 flex items-center justify-between gap-3">
        <span>{error}</span>
        <button type="button" onClick={() => load(false)} className="inline-flex items-center gap-1.5 rounded-[10px] border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!analytics) return null;

  const s = analytics.summary || {};
  const q = analytics.queue_metrics || {};
  const inv = analytics.medicine_inventory || {};
  const statusItems = Object.entries(analytics.appointment_status || {}).map(([key, count]) => ({
    label: key.charAt(0).toUpperCase() + key.slice(1),
    count,
  }));

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Consultations', value: s.consultations, icon: Stethoscope, tone: 'text-maroon-800 bg-maroon-50' },
          { label: 'Appointments', value: s.appointments, icon: Calendar, tone: 'text-teal-700 bg-teal-50' },
          { label: 'Queue Check-ins', value: s.checkins, icon: Users, tone: 'text-blue-700 bg-blue-50' },
          { label: 'Certificates', value: s.certificates_issued, icon: Activity, tone: 'text-indigo-700 bg-indigo-50' },
          { label: 'Reinstated Queues', value: s.reinstated_queues, icon: BarChart3, tone: 'text-amber-700 bg-amber-50' },
          { label: 'Units Dispensed', value: s.medicines_dispensed_units, icon: Pill, tone: 'text-emerald-700 bg-emerald-50' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className={card}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</span>
              <span className={`flex h-7 w-7 items-center justify-center rounded-[8px] ${tone}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-gray-900">{value ?? 0}</p>
          </div>
        ))}
      </div>

      {/* Daily Trend + Appointment Status */}
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Daily Clinic Activity Trend</h3>
          <p className="mt-0.5 text-xs text-gray-500">Consultations and scheduled appointments across the selected range.</p>
          <div className="mt-4">
            <TrendChart trend={analytics.daily_trend || []} />
          </div>
        </section>

        <section className={card}>
          <h3 className="text-sm font-bold text-gray-900">Appointment Outcomes</h3>
          <p className="mt-0.5 text-xs text-gray-500">Distribution of appointment statuses in this period.</p>
          <div className="mt-4">
            <HorizontalBars items={statusItems} barColor="bg-teal-600" />
          </div>
        </section>
      </div>

      {/* Top Complaints + Top Allergies + Queue Priority */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <section className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <Stethoscope className="h-4 w-4 text-maroon-800" /> Top Chief Complaints
          </h3>
          <div className="mt-4">
            <HorizontalBars items={analytics.top_complaints || []} emptyText="No complaints recorded yet." />
          </div>
        </section>

        <section className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <ShieldAlert className="h-4 w-4 text-amber-600" /> Top Reported Allergies
          </h3>
          <div className="mt-4">
            <HorizontalBars items={analytics.top_allergies || []} emptyText="No allergies reported yet." barColor="bg-amber-600" />
          </div>
        </section>

        <section className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <Users className="h-4 w-4 text-blue-700" /> Queue &amp; Triage Priority
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-[8px] border border-gray-200 bg-gray-50 p-3">
              <p className="text-gray-500">Completed</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">{q.completed ?? 0}</p>
            </div>
            <div className="rounded-[8px] border border-gray-200 bg-gray-50 p-3">
              <p className="text-gray-500">Expired / No Show</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-red-700">{q.no_show ?? 0}</p>
            </div>
          </div>
          <div className="mt-4">
            <HorizontalBars
              items={[
                { label: 'High Priority', count: q.priority?.HIGH ?? 0 },
                { label: 'Medium Priority', count: q.priority?.MEDIUM ?? 0 },
                { label: 'Low Priority', count: q.priority?.LOW ?? 0 },
              ]}
              barColor="bg-blue-700"
            />
          </div>
        </section>
      </div>

      {/* Medicine Inventory Health + Consultations by Course */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <Pill className="h-4 w-4 text-emerald-700" /> Medicine Inventory Status
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
            {[
              { label: 'Total Items', value: inv.total, cls: 'text-gray-900 bg-gray-50 border-gray-200' },
              { label: 'Low Stock', value: inv.low_stock, cls: 'text-amber-800 bg-amber-50 border-amber-200' },
              { label: 'Out of Stock', value: inv.out_of_stock, cls: 'text-red-800 bg-red-50 border-red-200' },
              { label: 'Expiring ≤30d', value: inv.expiring_soon, cls: 'text-orange-800 bg-orange-50 border-orange-200' },
              { label: 'Expired', value: inv.expired, cls: 'text-rose-800 bg-rose-50 border-rose-200' },
            ].map(item => (
              <div key={item.label} className={`rounded-[8px] border p-2.5 ${item.cls}`}>
                <p className="text-[11px] font-medium opacity-80">{item.label}</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{item.value ?? 0}</p>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-gray-600">Top Dispensed Medicines</p>
            <HorizontalBars items={inv.top_dispensed || []} emptyText="No medicines dispensed in this range." barColor="bg-emerald-600" />
          </div>
        </section>

        <section className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <AlertTriangle className="h-4 w-4 text-maroon-800" /> Consultations by Academic Program
          </h3>
          <div className="mt-4">
            <HorizontalBars items={analytics.by_course || []} emptyText="No consultation program data in this range." />
          </div>
        </section>
      </div>
    </div>
  );
}
