import { useEffect, useMemo, useState, useRef } from 'react';
import { FileText, ClipboardList, Search, X } from 'lucide-react';
import api from '../../../services/api';
import RecordDirectory, { RecordDetailsModal, RECORD_SORTS } from './RecordDirectory';
import useNurseSync from '../../../hooks/useNurseSync';
import { Pagination } from '../Students/StudentDirectory';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NursePageTitle from '../../../components/NursePageTitle';
import NurseListCard from '../../../components/NurseListCard';
import { NurseConfirmModal, NurseToast } from '../../../components/NurseFeedback';
import { secondary } from '../Students/directoryOptions';

const PER_PAGE = 10;
export default function NurseRecords({ embedded = false }) {
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [archiveTab, setArchiveTab] = useState('active');
  const [archivingId, setArchivingId] = useState(null);
  const [recordToArchive, setRecordToArchive] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  // Column sort, like the student's Health Records: first click newest/Z-A (descending), second ascending, third back to newest first.
  const [columnSort, setColumnSort] = useState(null);
  const cycleSort = key => { setColumnSort(current => current?.key !== key ? { key, dir: 'desc' } : current.dir === 'desc' ? { key, dir: 'asc' } : null); setPage(1); };
  const requestId = useRef(0);
  useNurseSync(['consultations', 'students', 'academic'], async signal => {
    const request = ++requestId.current;
    const { data } = await api.get('/nurse/clinic-history', { params: { include_archived: 1 }, signal });
    if (signal.aborted || request !== requestId.current) return;
    const latest = Array.isArray(data.data) ? data.data : [];
    setRecords(latest);
    setError('');
    setSelectedRecord(previous => previous ? latest.find(record => record.id === previous.id && record.record_type === previous.record_type) || null : null);
  });
  useEffect(() => {
    const request = ++requestId.current;
    const controller = new AbortController();
    setLoading(true); setError('');
    api.get('/nurse/clinic-history', { params: { include_archived: 1 }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted && request === requestId.current) setRecords(Array.isArray(data.data) ? data.data : []); })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load clinic history. Please try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  const showToast = (msg, type = 'success') => {
    setNotice(msg); setNoticeType(type);
    setTimeout(() => setNotice(''), 3000);
  };

  const handleArchive = (record) => {
    if (archivingId || record.record_type !== 'consultation') return;
    setRecordToArchive(record);
  };

  const confirmArchive = async () => {
    const record = recordToArchive;
    if (!record || archivingId || record.record_type !== 'consultation') return;
    setArchivingId(record.id);
    try {
      await api.patch(`/nurse/consultations/${record.id}/archive`, {}, {
        headers: record.sync_version ? { 'If-Match': record.sync_version } : undefined,
      });
      if (selectedRecord?.id === record.id) setSelectedRecord(null);
      setRecordToArchive(null);
      showToast('Consultation record archived.');
      setRefresh(v => v + 1);
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to archive consultation record.', 'error');
    } finally {
      setArchivingId(null);
    }
  };

  const handleRestore = async (record) => {
    if (archivingId || record.record_type !== 'consultation') return;
    setArchivingId(record.id);
    try {
      await api.patch(`/nurse/consultations/${record.id}/restore`, {}, {
        headers: record.sync_version ? { 'If-Match': record.sync_version } : undefined,
      });
      showToast('Consultation record restored.');
      setRefresh(v => v + 1);
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to restore consultation record.', 'error');
    } finally {
      setArchivingId(null);
    }
  };

  const activeCount = useMemo(() => records.filter(r => !r.archived_at).length, [records]);
  const archivedCount = useMemo(() => records.filter(r => Boolean(r.archived_at)).length, [records]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const scoped = records.filter(r => {
      const matchesTab = archiveTab === 'archived' ? Boolean(r.archived_at) : !r.archived_at;
      if (!matchesTab) return false;
      if (!term) return true;
      return [
        r.student_name,
        r.student_number,
        r.student?.full_name,
        r.student?.student_number,
        r.chief_complaint,
        r.complaint,
        r.reason,
        r.diagnosis,
        r.assessment,
      ].some(val => String(val || '').toLowerCase().includes(term));
    });
    if (!columnSort) return scoped;
    const value = RECORD_SORTS[columnSort.key];
    const sign = columnSort.dir === 'asc' ? 1 : -1;
    return [...scoped].sort((a, b) => {
      const x = value(a); const y = value(b);
      return sign * (typeof x === 'number' ? x - y : x.localeCompare(y));
    });
  }, [records, archiveTab, search, columnSort]);
  const lastPage = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const currentPage = Math.min(page, lastPage);
  const visibleRecords = filtered.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);
  const pageMeta = { total: filtered.length, last_page: lastPage, from: filtered.length ? (currentPage - 1) * PER_PAGE + 1 : 0, to: Math.min(currentPage * PER_PAGE, filtered.length) };
  // Shown inside Consultation → Individual Release, under the patients being seen; it then has no page title of its own.
  return <div className={embedded ? 'space-y-5' : 'mx-auto max-w-[1440px] space-y-5 text-gray-900 dark:text-gray-100'}>
    {!embedded && <NursePageTitle path="/nurse/records" />}
    <NurseToast message={notice} type={noticeType} onClose={() => setNotice('')} />

    <NurseListCard
      aria-label="Clinic history directory"
      aria-busy={loading}
      icon={ClipboardList}
      title="Past visits"
      description="Completed consultations and emergency encounters, newest first."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student or complaint..."
              aria-label="Search past visits"
              className="h-9 w-56 rounded-[10px] border border-gray-200 bg-white pl-8 pr-7 text-xs text-gray-800 placeholder:text-gray-400 focus:border-maroon-700 focus:outline-none sm:w-64"
            />
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(''); setPage(1); }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div role="tablist" aria-label="Filter records by archive status" className="flex rounded-[10px] bg-gray-100 p-1">
            {[['active', `Active (${activeCount})`], ['archived', `Archived (${archivedCount})`]].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={archiveTab === key}
                onClick={() => { setArchiveTab(key); setPage(1); }}
                className={`rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors ${archiveTab === key
                  ? 'bg-white text-maroon-800 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {error ? <div role="alert" className="space-y-3 p-8 text-center"><p className="text-sm text-red-600">{error}</p><button type="button" className={secondary} onClick={() => setRefresh(current => current + 1)}>Try again</button></div> : <>
        {loading ? <div className="p-4"><NursePageSkeleton contentOnly label="Loading clinic records" /></div> : visibleRecords.length ? <><RecordDirectory records={visibleRecords} onView={setSelectedRecord} onArchive={handleArchive} onRestore={handleRestore} busyId={archivingId} sort={columnSort} onSort={cycleSort} /><Pagination meta={pageMeta} page={currentPage} onPage={setPage} loading={false} entity="records" hideShowingText centered /></> : <div className="px-6 py-16 text-center"><span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[10px] bg-gray-50"><FileText size={30} aria-hidden="true" className="text-gray-300" /></span><h2 className="font-semibold">{search.trim() ? 'No matching clinic records.' : archiveTab === 'archived' ? 'No archived clinic records.' : 'No clinic records found yet.'}</h2><p className="mt-2 text-sm text-gray-500">{search.trim() ? 'Try a different student name, number, or complaint.' : archiveTab === 'archived' ? 'Archived consultation records can be viewed or restored here.' : 'Completed consultations and emergency encounters will appear here.'}</p></div>}
      </>}
    </NurseListCard>
    {selectedRecord && <RecordDetailsModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />}
    <NurseConfirmModal
      open={Boolean(recordToArchive)}
      title="Archive consultation record?"
      message="You can restore this consultation record anytime from the Archived tab."
      confirmLabel="Archive"
      tone="primary"
      busy={Boolean(archivingId)}
      onConfirm={confirmArchive}
      onClose={() => setRecordToArchive(null)}
    />
  </div>;
}
