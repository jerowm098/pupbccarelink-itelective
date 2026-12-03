import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { BookMarked, CalendarDays, Layers, Search, X, Pencil, Plus, Trash2, AlertCircle, ChevronDown, TableProperties } from 'lucide-react';
import api from '../../../services/api';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NursePageTitle from '../../../components/NursePageTitle';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import { Pagination } from '../Students/StudentDirectory';
import { inputStyle, primary, secondary, focus } from '../Students/directoryOptions';
import { searchOnly } from '../../../utils/inputFilters';
import AcademicFormModal, { AcademicDeleteModal } from './AcademicFormModal';
import useNurseSync from '../../../hooks/useNurseSync';
import { periodLabel, academicNames } from './academicOptions';
import { NurseToast } from '../../../components/NurseFeedback';

const tabs = [
  { key: 'course', label: 'Academic Programs', icon: BookMarked, note: 'Degree programs offered on campus' },
  { key: 'section', label: 'Sections', icon: Layers, note: 'Year levels & section codes' },
  { key: 'period', label: 'Academic Periods', icon: CalendarDays, note: 'School years & semesters' },
];
const defaults = {
  period: { academic_year_start: '', academic_year_end: '', semester: '1st Semester', is_active: true },
  course: { code: '', name: '', is_active: true },
  section: { academic_period_id: '', course_id: '', year_level: '1st Year', section_code: '', is_active: true },
};
const paths = { period: '/nurse/academic-periods', course: '/nurse/courses', section: '/nurse/course-sections' };
const statusBadge = active => (
  <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${active ? 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
    {active ? 'Active' : 'Inactive'}
  </span>
);

export default function CourseManagement() {
  const [data, setData] = useState({ period: [], course: [], section: [] });
  const [tab, setTab] = useState('course');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [courseId, setCourseId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async signal => {
    const request = ++requestId.current;
    setRefreshing(true); setLoadError('');
    try {
      const responses = await Promise.all([api.get(paths.period, { signal }), api.get(paths.course, { signal }), api.get(paths.section, { signal })]);
      if (signal?.aborted || request !== requestId.current) return;
      setData({ period: responses[0].data.data || [], course: (responses[1].data.data || []).filter(item => !item.deleted_at), section: responses[2].data.data || [] });
    } catch (err) { if (!signal?.aborted) setLoadError(err.response?.data?.message || 'Unable to load academic data. Please try again.'); }
    finally { if (!signal?.aborted) { setLoading(false); setRefreshing(false); } }
  }, []);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  useNurseSync(['academic'], load);

  const courses = data.course;
  const periods = data.period;
  const sections = data.section;
  const courseFor = item => courses.find(course => course.id === item.course_id) || item.course;
  const periodFor = item => periods.find(period => period.id === item.academic_period_id) || item.academic_period;
  const sectionCount = (type, id) => sections.filter(section => section[type === 'course' ? 'course_id' : 'academic_period_id'] === id).length;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data[tab] || []).filter(item => {
      const course = data.course.find(c => c.id === item.course_id) || item.course;
      const period = data.period.find(p => p.id === item.academic_period_id) || item.academic_period;
      const text = tab === 'course'
        ? `${item.code} ${item.name}`
        : tab === 'period'
          ? periodLabel(item)
          : `${course?.code || ''} ${course?.name || ''} ${item.year_level} ${item.section_code} ${periodLabel(period)}`;
      return (!query || text.toLowerCase().includes(query))
        && (!status || Boolean(item.is_active) === (status === 'active'))
        && (tab !== 'section' || ((!courseId || item.course_id === courseId) && (!periodId || item.academic_period_id === periodId)));
    }).sort((a, b) => (
      tab === 'period'
        ? Number(b.academic_year_start) - Number(a.academic_year_start) || String(a.semester).localeCompare(String(b.semester))
        : tab === 'course'
          ? a.code.localeCompare(b.code)
          : `${a.course_id} ${a.year_level} ${a.section_code}`.localeCompare(`${b.course_id} ${b.year_level} ${b.section_code}`, undefined, { numeric: true })
    ));
  }, [data, tab, search, status, courseId, periodId]);

  const activeFilters = Boolean(search || status || (tab === 'section' && (courseId || periodId)));
  const last = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, last);
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const meta = { total: filtered.length, last_page: last, from: filtered.length ? (currentPage - 1) * 10 + 1 : 0, to: Math.min(currentPage * 10, filtered.length) };
  const clearFilters = () => { setSearch(''); setStatus(''); setCourseId(''); setPeriodId(''); setPage(1); };
  const switchTab = key => { setTab(key); clearFilters(); };

  const openForm = (type, item = null) => {
    const values = { ...defaults[type] };
    if (item) Object.keys(values).forEach(key => { values[key] = key === 'is_active' ? Boolean(item[key]) : item[key] ?? values[key]; });
    else if (type === 'section') { values.course_id = courseId; values.academic_period_id = periodId; }
    setModal({ type, id: item?.id, version: item?.sync_version }); setForm(values); setErrors({}); setFormError('');
  };
  const changeField = (key, value) => { setForm(previous => ({ ...previous, [key]: value })); setErrors(previous => ({ ...previous, [key]: undefined })); };

  const submit = async event => {
    event.preventDefault(); if (saving) return;
    const body = { ...form };
    ['code', 'name', 'section_code'].forEach(key => { if (key in body) body[key] = body[key].trim(); });
    const validation = {};
    if (modal.type === 'course') {
      if (!body.code) validation.code = 'Program abbreviation is required.';
      if (!body.name) validation.name = 'Program name is required.';
    }
    if (modal.type === 'section' && !body.section_code) validation.section_code = 'Section code is required.';
    if (Object.keys(validation).length) { setErrors(validation); return; }
    setSaving(true); setFormError(''); setErrors({}); setMessage('');
    try {
      const response = modal.id
        ? await api.put(`${paths[modal.type]}/${modal.id}`, body, { headers: { 'If-Match': modal.version } })
        : await api.post(paths[modal.type], body);
      const saved = response.data.data;
      setData(previous => ({
        ...previous,
        [modal.type]: modal.id
          ? previous[modal.type].map(item => item.id === modal.id ? { ...item, ...saved } : item)
          : [...previous[modal.type], saved],
      }));
      const label = modal.type === 'period' ? 'Academic period' : modal.type === 'course' ? 'Academic program' : 'Section';
      setMessage(`${label} ${modal.id ? 'updated' : 'added'} successfully.`);
      setModal(null);
    } catch (err) {
      setErrors(err.response?.data?.errors || {});
      setFormError(err.response?.status === 422 ? 'Please review the fields below.' : err.response?.data?.message || 'Unable to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const canAddSection = periods.length > 0 && courses.some(course => course.is_active);
  const itemLabel = item => tab === 'course' ? item.code : tab === 'section' ? `${courseFor(item)?.code || 'Program'} ${item.section_code}` : periodLabel(item);
  const closeForm = () => { if (!saving) setModal(null); };
  const openDelete = item => { setDeleteTarget({ type: tab, item }); setDeleteError(''); };
  const closeDelete = () => { if (!deleting) setDeleteTarget(null); };

  const confirmDelete = async () => {
    const { type, item } = deleteTarget;
    setDeleting(true); setDeleteError('');
    try {
      await api.delete(`${paths[type]}/${item.id}`, { headers: { 'If-Match': item.sync_version } });
      setData(previous => ({ ...previous, [type]: previous[type].filter(entry => entry.id !== item.id) }));
      const label = type === 'period' ? 'Academic period' : type === 'course' ? 'Academic program' : 'Section';
      setMessage(`${label} deleted successfully.`);
      setDeleteTarget(null);
    } catch (err) { setDeleteError(err.response?.data?.message || 'Unable to delete. Please try again.'); }
    finally { setDeleting(false); }
  };

  const edit = item => (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => openForm(tab, item)} className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold text-maroon-800 hover:bg-maroon-50 dark:text-maroon-300 dark:hover:bg-maroon-950 ${focus}`} aria-label={`Edit ${itemLabel(item)}`}>
        <Pencil size={14} />Edit
      </button>
      <button type="button" onClick={() => openDelete(item)} className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40 ${focus}`} aria-label={`Delete ${itemLabel(item)}`}>
        <Trash2 size={14} />Delete
      </button>
    </div>
  );

  const title = tabs.find(item => item.key === tab).label;
  const headers = tab === 'course'
    ? ['Academic Program', 'Sections', 'Status', 'Actions']
    : tab === 'section'
      ? ['Academic Program', 'Year & Section', 'Academic Period', 'Status', 'Actions']
      : ['Academic Year', 'Semester', 'Sections', 'Status', 'Actions'];

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 text-gray-900 dark:text-gray-100">
      <NursePageTitle path="/nurse/academic" />
      <NurseToast message={message} type="success" onClose={() => setMessage('')} />

      {/* Clickable section summary cards double as clean primary navigation */}
      <div role="tablist" aria-label="Academic setup sections" className="grid gap-3 sm:grid-cols-3">
        {tabs.map(({ key, label, icon: Icon, note }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(key)}
              className={`flex min-w-0 items-center gap-4 rounded-[10px] border p-4 text-left transition sm:p-5 ${focus} ${
                active
                  ? 'border-maroon-800 bg-maroon-50/60 ring-1 ring-maroon-800/15 dark:border-maroon-400 dark:bg-maroon-950/30'
                  : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/70 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-600'
              }`}
            >
              <span className={`rounded-[10px] p-3 ${active ? 'bg-maroon-800 text-white' : 'bg-maroon-50 text-maroon-800 dark:bg-maroon-950/40 dark:text-maroon-300'}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-gray-900 dark:text-white">{label}</span>
                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{note}</span>
              </span>
              {loading ? (
                <span role="status" className="h-6 w-8 animate-pulse rounded bg-gray-200 dark:bg-gray-600"><span className="sr-only">Loading count</span></span>
              ) : (
                <span className={`text-2xl font-bold tabular-nums ${active ? 'text-maroon-800 dark:text-maroon-300' : 'text-gray-700 dark:text-gray-200'}`}>
                  {data[key].length.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[10px] border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300">
          <AlertCircle size={18} />
          <p className="min-w-0 flex-1">{loadError}</p>
          <button type="button" onClick={() => load()} disabled={refreshing} className={`${secondary} bg-white dark:bg-gray-800`}>Try again</button>
        </div>
      )}

      {modal && (
        <AcademicFormModal
          type={modal.type}
          editing={Boolean(modal.id)}
          form={form}
          onChange={changeField}
          onClose={closeForm}
          onSubmit={submit}
          saving={saving}
          errors={errors}
          error={formError}
          courses={courses}
          periods={periods}
          disabled={loading || (modal.type === 'section' && !modal.id && !canAddSection)}
        />
      )}
      {deleteTarget && (
        <AcademicDeleteModal
          type={deleteTarget.type}
          label={itemLabel(deleteTarget.item)}
          onClose={closeDelete}
          onConfirm={confirmDelete}
          deleting={deleting}
          error={deleteError}
        />
      )}

      <NurseListCard
        aria-label={title}
        aria-busy={loading || refreshing}
        icon={TableProperties}
        title={<>{tab === 'course' ? 'Academic Programs' : tab === 'section' ? 'Sections' : 'Academic Periods'}<CountChip>{loading ? '…' : filtered.length}</CountChip></>}
        description={
          tab === 'course'
            ? 'Academic programs offered on campus and their linked sections.'
            : tab === 'section'
              ? 'Sections organized by academic program, year level, and academic period.'
              : 'School years and semesters used by student sections.'
        }
        actions={
          <button type="button" onClick={() => openForm(tab)} disabled={loading || (tab === 'section' && !canAddSection)} className={`${primary} h-10`}>
            <Plus size={16} />Add {academicNames[tab]}
          </button>
        }
        toolbar={
          <>
            <div className="space-y-3">
              <div className={`grid min-w-0 grid-cols-1 gap-3 ${tab === 'section' ? 'sm:grid-cols-2 xl:grid-cols-[minmax(220px,2fr)_repeat(3,minmax(150px,1fr))]' : 'sm:grid-cols-[minmax(0,1fr)_180px]'}`}>
                <label className="relative block min-w-0">
                  <span className="sr-only">Search {title.toLowerCase()}</span>
                  <Search size={17} className="absolute left-3 top-3 text-gray-400" aria-hidden="true" />
                  <input
                    type="text"
                    role="searchbox"
                    value={search}
                    onChange={event => { setSearch(searchOnly(event.target.value)); setPage(1); }}
                    placeholder={tab === 'course' ? 'Search program abbreviation or name…' : tab === 'section' ? 'Search program or section…' : 'Search academic year or semester…'}
                    className={`${inputStyle} h-10 pl-10 pr-10`}
                  />
                  {search && (
                    <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Clear search" className={`absolute right-0 top-0 flex h-10 w-10 items-center justify-center rounded-[10px] text-gray-500 dark:text-gray-300 ${focus}`}>
                      <X size={16} />
                    </button>
                  )}
                </label>
                {tab === 'section' && (
                  <>
                    <label className="relative block">
                      <span className="sr-only">Filter by academic program</span>
                      <select value={courseId} onChange={event => { setCourseId(event.target.value); setPage(1); }} className={`${inputStyle} h-10 cursor-pointer appearance-none pr-10`}>
                        <option value="">All academic programs</option>
                        {courses.map(item => <option key={item.id} value={item.id}>{item.code} ({item.name})</option>)}
                      </select>
                      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    </label>
                    <label className="relative block">
                      <span className="sr-only">Filter by academic period</span>
                      <select value={periodId} onChange={event => { setPeriodId(event.target.value); setPage(1); }} className={`${inputStyle} h-10 cursor-pointer appearance-none pr-10`}>
                        <option value="">All academic periods</option>
                        {periods.map(item => <option key={item.id} value={item.id}>{periodLabel(item)}</option>)}
                      </select>
                      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    </label>
                  </>
                )}
                <label className="relative block">
                  <span className="sr-only">Filter by status</span>
                  <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className={`${inputStyle} h-10 cursor-pointer appearance-none pr-10`}>
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                  <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                </label>
              </div>
              {activeFilters && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-gray-500 dark:text-gray-400">{filtered.length} {title.toLowerCase()} match your filters</p>
                  <button type="button" onClick={clearFilters} className={`rounded-[10px] px-2 py-1 text-xs font-semibold text-maroon-800 hover:underline dark:text-maroon-300 ${focus}`}>Clear filters</button>
                </div>
              )}
            </div>
            {tab === 'section' && !loading && !canAddSection && !loadError && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800/40 dark:bg-amber-900/15 dark:text-amber-200">
                <AlertCircle size={17} />
                <p className="min-w-0 flex-1">Add an academic period and an active academic program before creating sections.</p>
                <button type="button" onClick={() => switchTab(!periods.length ? 'period' : 'course')} className={`rounded-[10px] px-2 py-1 font-semibold underline ${focus}`}>
                  Go to {!periods.length ? 'academic periods' : 'academic programs'}
                </button>
              </div>
            )}
          </>
        }
      >
        {loading ? (
          <div className="p-5"><NursePageSkeleton contentOnly label="Loading academic records" /></div>
        ) : !visible.length ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="rounded-[10px] bg-gray-50 p-4 text-gray-400 dark:bg-gray-900/50"><BookMarked size={28} /></span>
            <h2 className="mt-4 font-semibold">{loadError ? 'Academic records unavailable' : activeFilters ? 'No matching records' : `No ${title.toLowerCase()} yet`}</h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              {loadError ? 'Retry loading to view your academic records.' : activeFilters ? 'Try a different search term or clear your filters.' : `Add your first ${academicNames[tab]} to get started.`}
            </p>
            {activeFilters && <button type="button" onClick={clearFilters} className={`${secondary} mt-5`}>Clear filters</button>}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{title}</caption>
                <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
                  <tr>{headers.map(label => <th key={label} scope="col" className="px-5 py-3.5 font-medium">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {visible.map(item => (
                    <tr key={item.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                      {tab === 'course' ? (
                        <>
                          <td className="px-5 py-4">
                            <span className="font-semibold text-maroon-800 dark:text-maroon-300">{item.code}</span>
                            <p className="mt-0.5 max-w-xl break-words text-sm text-gray-600 dark:text-gray-300">{item.name}</p>
                          </td>
                          <td className="px-5 py-4 tabular-nums">{sectionCount('course', item.id)}</td>
                        </>
                      ) : tab === 'section' ? (
                        <>
                          <td className="px-5 py-4">
                            <p className="font-semibold">{courseFor(item)?.code || 'Program unavailable'}</p>
                            <p className="mt-0.5 max-w-xs text-xs text-gray-500 dark:text-gray-400">{courseFor(item)?.name}</p>
                          </td>
                          <td className="px-5 py-4">
                            <p className="font-semibold">{item.section_code}</p>
                            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{item.year_level}</p>
                          </td>
                          <td className="px-5 py-4 text-gray-600 dark:text-gray-300">{periodLabel(periodFor(item))}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-5 py-4 font-semibold">{item.academic_year_start}–{item.academic_year_end}</td>
                          <td className="px-5 py-4 text-gray-600 dark:text-gray-300">{item.semester}</td>
                          <td className="px-5 py-4 tabular-nums">{sectionCount('period', item.id)}</td>
                        </>
                      )}
                      <td className="px-5 py-4">{statusBadge(item.is_active)}</td>
                      <td className="px-4 py-4">{edit(item)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-gray-100 lg:hidden dark:divide-gray-700">
              {visible.map(item => (
                <article key={item.id} className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold">
                        {tab === 'course' ? item.code : tab === 'section' ? `${courseFor(item)?.code || 'Program'} ${item.section_code}` : `${item.academic_year_start}–${item.academic_year_end}`}
                      </h3>
                      <p className="mt-1 break-words text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                        {tab === 'course' ? item.name : tab === 'section' ? courseFor(item)?.name : item.semester}
                      </p>
                    </div>
                    {statusBadge(item.is_active)}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="min-w-0 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      {tab === 'section' ? `${item.year_level} · ${periodLabel(periodFor(item))}` : `${sectionCount(tab, item.id)} linked sections`}
                    </p>
                    {edit(item)}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        <Pagination meta={meta} page={currentPage} onPage={setPage} loading={loading} entity={title.toLowerCase()} />
      </NurseListCard>
    </div>
  );
}
