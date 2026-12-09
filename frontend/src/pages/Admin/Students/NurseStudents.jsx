import { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Archive, IdCard, RotateCcw, Trash2, X } from 'lucide-react';
import NursePageTitle from '../../../components/NursePageTitle';
import { NurseToast } from '../../../components/NurseFeedback';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import api from '../../../services/api';
import useNurseSync from '../../../hooks/useNurseSync';
import useDebouncedValue from '../../../hooks/useDebouncedValue';
import { StudentDirectory, StudentFilters, Pagination } from './StudentDirectory';
import { StudentDetailsModal, ArchiveStudentModal, RestoreStudentModal, DeleteStudentModal, EmergencyModal } from './StudentDetailsModal';
import { appliedDirectoryFilters, directoryDefaultFilters, nextDirectoryFilters, secondary, focus } from './directoryOptions';
import { archiveReasonError } from './archiveReason';

const emptyEmergency = { incident_datetime: '', reason: '', symptoms: '', assessment: '', intervention: '', disposition: '', notes: '' };
export default function NurseStudents() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(directoryDefaultFilters);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, last_page: 1, from: 0, to: 0 });
  const [students, setStudents] = useState([]);
  const [selectedId, setSelectedId] = useState(params.get('student'));
  const [selected, setSelected] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState('Overview');
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [emergencyError, setEmergencyError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergency, setEmergency] = useState(emptyEmergency);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [listRefresh, setListRefresh] = useState(0);
  const [statusSaving, setStatusSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'success' });

  // Batch selection state (supports per-row picks or all students matching the active filter).
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [excludedIds, setExcludedIds] = useState(() => new Set());
  const [bulkArchiveOpen, setBulkArchiveOpen] = useState(false);
  const [bulkRestoreOpen, setBulkRestoreOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);

  const filtered = appliedDirectoryFilters(filters).length > 0;
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const archiveSubmitting = useRef(false);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectAllMatching(false);
    setExcludedIds(new Set());
  };

  const isRowSelected = id => (selectAllMatching ? !excludedIds.has(id) : selectedIds.has(id));
  const selectedCount = selectAllMatching
    ? Math.max(0, (meta.total || 0) - excludedIds.size)
    : selectedIds.size;
  const pageIds = students.map(s => s.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every(isRowSelected);
  const somePageSelected = pageIds.some(isRowSelected);

  const toggleOne = id => {
    if (selectAllMatching) {
      setExcludedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePage = () => {
    if (allPageSelected) {
      if (selectAllMatching) {
        setExcludedIds(prev => {
          const next = new Set(prev);
          pageIds.forEach(id => next.add(id));
          return next;
        });
      } else {
        setSelectedIds(prev => {
          const next = new Set(prev);
          pageIds.forEach(id => next.delete(id));
          return next;
        });
      }
      return;
    }
    if (selectAllMatching) {
      setExcludedIds(prev => {
        const next = new Set(prev);
        pageIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        pageIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const buildBulkPayload = () => (selectAllMatching
    ? { select_all_matching: true, filters, excluded_ids: [...excludedIds] }
    : { student_ids: [...selectedIds] });

  useNurseSync(['students', 'academic', 'appointments', 'consultations'], async signal => {
    const listId = ++listRequest.current;
    const list = await api.get('/nurse/students', { params: { ...filters, page }, signal });
    if (signal.aborted || listId !== listRequest.current) return;
    setStudents(list.data.data.data);
    const latest = list.data.data;
    setMeta({ total: latest.total, last_page: latest.last_page, from: latest.from, to: latest.to });
    setListError('');
    if (selectedId) {
      const detailId = ++detailRequest.current;
      const [detail, visits, records] = await Promise.all([
        api.get(`/nurse/students/${selectedId}`, { signal }),
        api.get(`/nurse/students/${selectedId}/appointments`, { signal }),
        api.get(`/nurse/students/${selectedId}/clinic-history`, { signal }),
      ]);
      if (signal.aborted || detailId !== detailRequest.current) return;
      setSelected(detail.data.data); setAppointments(visits.data.data); setHistory(records.data.data);
    }
  }, JSON.stringify([filters, page, selectedId]));

  const debouncedSearch = useDebouncedValue(filters.search, 250);

  useEffect(() => {
    const request = ++listRequest.current;
    const controller = new AbortController();
    setLoading(true); setListError('');
    api.get('/nurse/students', { params: { ...filters, search: debouncedSearch, page }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted || request !== listRequest.current) return;
        setStudents(data.data.data);
        setMeta({ total: data.data.total, last_page: data.data.last_page, from: data.data.from, to: data.data.to });
      })
      .catch(err => { if (!controller.signal.aborted && err.code !== 'ERR_CANCELED') setListError('Unable to load students. Please try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, filters.course, filters.year, filters.section, filters.status, filters.date, page, listRefresh]);

  useEffect(() => {
    const request = ++detailRequest.current;
    if (!selectedId) { setSelected(null); return; }
    const controller = new AbortController();
    setDetailLoading(true); setSelected(null); setHistory([]); setAppointments([]); setDetailError('');
    Promise.all([
      api.get(`/nurse/students/${selectedId}`, { signal: controller.signal }),
      api.get(`/nurse/students/${selectedId}/appointments`, { signal: controller.signal }),
      api.get(`/nurse/students/${selectedId}/clinic-history`, { signal: controller.signal }),
    ]).then(([detail, visits, records]) => {
      if (controller.signal.aborted || request !== detailRequest.current) return;
      setSelected(detail.data.data); setAppointments(visits.data.data); setHistory(records.data.data);
    }).catch(err => { if (!controller.signal.aborted && err.code !== 'ERR_CANCELED') setDetailError('Unable to load student record. Close and try again.'); }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, refresh]);

  const changeFilter = (key, value) => { setFilters(previous => nextDirectoryFilters(previous, key, value)); setPage(1); clearSelection(); };
  const clearFilters = () => { setFilters({ ...directoryDefaultFilters }); setPage(1); clearSelection(); };
  const submitEmergency = async event => {
    event.preventDefault(); if (saving) return; setSaving(true); setEmergencyError('');
    try { await api.post('/nurse/emergency-encounters', { ...emergency, student_id: selectedId }); setEmergencyOpen(false); setEmergency(emptyEmergency); setTab('Clinic History'); setRefresh(value => value + 1); }
    catch (err) { setEmergencyError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Unable to save emergency encounter.'); }
    finally { setSaving(false); }
  };
  const resetArchive = () => { setArchiveOpen(false); setArchiveReason(''); setArchiveError(''); };
  const openArchive = () => { if (statusSaving) return; setArchiveReason(''); setArchiveError(''); setDetailError(''); setArchiveOpen(true); };
  const closeArchive = () => { if (!statusSaving && !archiveSubmitting.current) resetArchive(); };
  const archiveStudent = async event => {
    event.preventDefault();
    if (statusSaving || archiveSubmitting.current) return;
    const error = archiveReasonError(archiveReason);
    if (error) { setArchiveError(error); return; }
    archiveSubmitting.current = true;
    setStatusSaving(true); setDetailError('');
    try {
      await api.patch(`/nurse/students/${selectedId}/archive`, { reason: archiveReason.trim() });
      resetArchive();
      setRefresh(value => value + 1); setListRefresh(value => value + 1);
    } catch (err) {
      const reasonErrors = err.response?.status === 422 ? err.response.data?.errors?.reason : null;
      const reasonError = Array.isArray(reasonErrors) ? reasonErrors[0] : reasonErrors;
      if (reasonError) setArchiveError(reasonError);
      else { resetArchive(); setDetailError(err.response?.data?.message || 'Unable to archive student.'); }
    } finally { archiveSubmitting.current = false; setStatusSaving(false); }
  };
  const restoreStudent = () => {
    if (statusSaving) return;
    setRestoreOpen(true);
  };
  const confirmRestoreStudent = async () => {
    if (statusSaving || !selectedId) return;
    setStatusSaving(true); setDetailError('');
    try {
      await api.patch(`/nurse/students/${selectedId}/restore`);
      setRestoreOpen(false);
      setRefresh(value => value + 1); setListRefresh(value => value + 1);
    } catch (err) {
      setRestoreOpen(false);
      setDetailError(err.response?.data?.message || 'Unable to restore student.');
    } finally { setStatusSaving(false); }
  };
  // Delete for good (row button → pop-up → admin password).
  const openDelete = student => { setDeleteTarget(student); setDeletePassword(''); setDeleteError(''); };
  const closeDelete = () => { if (!deleting) { setDeleteTarget(null); setDeletePassword(''); setDeleteError(''); } };
  const deleteStudent = async event => {
    event.preventDefault();
    if (deleting || !deleteTarget) return;
    if (!deletePassword) { setDeleteError('Enter the admin password.'); return; }
    setDeleting(true); setDeleteError('');
    try {
      const { data } = await api.delete(`/nurse/students/${deleteTarget.id}`, { data: { password: deletePassword } });
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null); setDeletePassword('');
      setToast({ message: data?.message || 'Student deleted.', type: 'success' });
      setListRefresh(value => value + 1);
    } catch (err) {
      const passwordErrors = err.response?.data?.errors?.password;
      setDeleteError((Array.isArray(passwordErrors) ? passwordErrors[0] : passwordErrors)
        || (err.response?.status === 429 ? 'Too many tries. Please wait a minute and try again.' : err.response?.data?.message)
        || 'Unable to delete student. Please try again.');
    } finally { setDeleting(false); }
  };

  // Batch Archive / Restore / Delete handlers.
  const openBulkArchive = () => { setArchiveReason(''); setArchiveError(''); setBulkArchiveOpen(true); };
  const closeBulkArchive = () => { if (!bulkSaving) { setBulkArchiveOpen(false); setArchiveReason(''); setArchiveError(''); } };
  const submitBulkArchive = async event => {
    event.preventDefault();
    if (bulkSaving || selectedCount === 0) return;
    const errText = archiveReasonError(archiveReason);
    if (errText) { setArchiveError(errText); return; }
    setBulkSaving(true); setArchiveError('');
    try {
      const { data } = await api.post('/nurse/students/bulk-archive', {
        ...buildBulkPayload(),
        reason: archiveReason.trim(),
      });
      setBulkArchiveOpen(false); setArchiveReason('');
      clearSelection();
      setToast({ message: data?.message || 'Students archived.', type: 'success' });
      setListRefresh(value => value + 1);
    } catch (err) {
      const reasonErrors = err.response?.status === 422 ? err.response.data?.errors?.reason : null;
      const reasonErr = Array.isArray(reasonErrors) ? reasonErrors[0] : reasonErrors;
      if (reasonErr) setArchiveError(reasonErr);
      else {
        setBulkArchiveOpen(false);
        setToast({ message: err.response?.data?.message || 'Unable to archive selected students.', type: 'error' });
      }
    } finally { setBulkSaving(false); }
  };

  const submitBulkRestore = async () => {
    if (bulkSaving || selectedCount === 0) return;
    setBulkSaving(true);
    try {
      const { data } = await api.post('/nurse/students/bulk-restore', buildBulkPayload());
      setBulkRestoreOpen(false);
      clearSelection();
      setToast({ message: data?.message || 'Students restored.', type: 'success' });
      setListRefresh(value => value + 1);
    } catch (err) {
      setBulkRestoreOpen(false);
      setToast({ message: err.response?.data?.message || 'Unable to restore selected students.', type: 'error' });
    } finally { setBulkSaving(false); }
  };

  const openBulkDelete = () => { setDeletePassword(''); setDeleteError(''); setBulkDeleteOpen(true); };
  const closeBulkDelete = () => { if (!bulkSaving) { setBulkDeleteOpen(false); setDeletePassword(''); setDeleteError(''); } };
  const submitBulkDelete = async event => {
    event.preventDefault();
    if (bulkSaving || selectedCount === 0) return;
    if (!deletePassword) { setDeleteError('Enter the admin password.'); return; }
    setBulkSaving(true); setDeleteError('');
    try {
      const { data } = await api.post('/nurse/students/bulk-delete', {
        ...buildBulkPayload(),
        password: deletePassword,
      });
      setBulkDeleteOpen(false); setDeletePassword('');
      if (selectedId && isRowSelected(selectedId)) setSelectedId(null);
      clearSelection();
      setToast({ message: data?.message || 'Selected students deleted.', type: 'success' });
      setListRefresh(value => value + 1);
    } catch (err) {
      const passwordErrors = err.response?.data?.errors?.password;
      setDeleteError((Array.isArray(passwordErrors) ? passwordErrors[0] : passwordErrors)
        || (err.response?.status === 429 ? 'Too many tries. Please wait a minute and try again.' : err.response?.data?.message)
        || 'Unable to delete selected students. Please try again.');
    } finally { setBulkSaving(false); }
  };

  const close = () => { setSelectedId(null); setEmergencyOpen(false); setEmergency(emptyEmergency); resetArchive(); setDetailError(''); setEmergencyError(''); };
  const isArchivedFilter = filters.status === 'archived';
  const showSelectAllBanner = !loading && allPageSelected && meta.total > students.length && !selectAllMatching;

  return <div className="mx-auto max-w-[1440px] space-y-5 text-gray-900 dark:text-gray-100">
    <NursePageTitle path="/nurse/students" />
    {/* Batch & single action result toast */}
    <NurseToast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />
    <NurseListCard
      aria-label="Student directory"
      aria-busy={loading}
      icon={IdCard}
      title={<>Student directory<CountChip>{loading ? '…' : listError ? '—' : meta.total.toLocaleString()}</CountChip></>}
      description={`${filtered ? 'Students matching your filters, sorted' : 'Registered students, sorted'} by last name, A–Z. Select checkboxes for batch archive, restore, or delete.`}
      toolbar={<StudentFilters embedded filters={filters} onChange={changeFilter} onClear={clearFilters} dateLabel="Registered" />}
    >
      {selectedCount > 0 && (
        <div role="region" aria-label="Batch student actions" className="flex flex-wrap items-center justify-between gap-3 border-b border-maroon-200 bg-maroon-50/80 px-4 py-3 text-sm dark:border-maroon-900/50 dark:bg-maroon-950/30">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-maroon-900 dark:text-maroon-200">
              {selectedCount.toLocaleString()} {selectedCount === 1 ? 'student' : 'students'} selected
            </span>
            {selectAllMatching && (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-maroon-800 ring-1 ring-maroon-200 dark:bg-gray-800 dark:text-maroon-300 dark:ring-maroon-800">
                All matching filter
              </span>
            )}
            <button type="button" onClick={clearSelection} className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-gray-600 hover:bg-white/70 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 ${focus}`}>
              <X size={13} aria-hidden="true" />Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isArchivedFilter ? (
              <button type="button" onClick={() => setBulkRestoreOpen(true)} className={`inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-maroon-900 ${focus}`}>
                <RotateCcw size={14} aria-hidden="true" />Restore Selected
              </button>
            ) : (
              <button type="button" onClick={openBulkArchive} className={`inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-maroon-900 ${focus}`}>
                <Archive size={14} aria-hidden="true" />Archive Selected
              </button>
            )}
            <button type="button" onClick={openBulkDelete} className={`inline-flex items-center gap-1.5 rounded-[10px] border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:bg-gray-800 dark:text-red-300 dark:hover:bg-red-950/40 ${focus}`}>
              <Trash2 size={14} aria-hidden="true" />Delete Selected
            </button>
          </div>
        </div>
      )}
      {showSelectAllBanner && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
          <span>All {students.length} students on this page are selected.</span>
          <button
            type="button"
            onClick={() => { setSelectAllMatching(true); setExcludedIds(new Set()); }}
            className={`font-semibold text-maroon-800 underline underline-offset-2 hover:text-maroon-900 dark:text-maroon-300 ${focus}`}
          >
            Select all {meta.total.toLocaleString()} students matching this filter
          </button>
        </div>
      )}
      {listError ? <div role="alert" className="space-y-3 p-8 text-center"><p className="text-sm text-red-600">{listError}</p><button className={secondary} onClick={() => setListRefresh(value => value + 1)}>Try again</button></div> : <><StudentDirectory students={students} loading={loading} filtered={filtered} onClear={clearFilters} onView={id => { setSelectedId(id); setTab('Overview'); }} onDelete={openDelete} selectable isSelected={isRowSelected} allPageSelected={allPageSelected} somePageSelected={somePageSelected} onToggleOne={toggleOne} onTogglePage={togglePage} /><Pagination meta={meta} page={page} onPage={setPage} loading={loading} summary="pages" /></>}
    </NurseListCard>
    {selectedId && <StudentDetailsModal student={selected} loading={detailLoading} error={detailError} appointments={appointments} history={history} tab={tab} onTab={setTab} onClose={close} emergencyOpen={emergencyOpen} archiveOpen={archiveOpen} onEmergency={() => { setEmergencyError(''); setEmergencyOpen(true); }} onArchive={openArchive} onRestore={restoreStudent} onMedicalRecordSaved={() => setRefresh(value => value + 1)} statusSaving={statusSaving} />}
    {archiveOpen && selectedId && <ArchiveStudentModal reason={archiveReason} reasonError={archiveError} onReasonChange={value => { setArchiveReason(value); setArchiveError(''); }} onSubmit={archiveStudent} onClose={closeArchive} saving={statusSaving} />}
    {bulkArchiveOpen && <ArchiveStudentModal count={selectedCount} reason={archiveReason} reasonError={archiveError} onReasonChange={value => { setArchiveReason(value); setArchiveError(''); }} onSubmit={submitBulkArchive} onClose={closeBulkArchive} saving={bulkSaving} />}
    {restoreOpen && selectedId && <RestoreStudentModal count={1} onConfirm={confirmRestoreStudent} onClose={() => { if (!statusSaving) setRestoreOpen(false); }} saving={statusSaving} />}
    {bulkRestoreOpen && <RestoreStudentModal count={selectedCount} onConfirm={submitBulkRestore} onClose={() => { if (!bulkSaving) setBulkRestoreOpen(false); }} saving={bulkSaving} />}
    {deleteTarget && <DeleteStudentModal student={deleteTarget} password={deletePassword} error={deleteError} onPasswordChange={value => { setDeletePassword(value); setDeleteError(''); }} onSubmit={deleteStudent} onClose={closeDelete} saving={deleting} />}
    {bulkDeleteOpen && <DeleteStudentModal count={selectedCount} password={deletePassword} error={deleteError} onPasswordChange={value => { setDeletePassword(value); setDeleteError(''); }} onSubmit={submitBulkDelete} onClose={closeBulkDelete} saving={bulkSaving} />}
    {emergencyOpen && selectedId && <EmergencyModal emergency={emergency} onChange={(field, value) => setEmergency(previous => ({ ...previous, [field]: value }))} onSubmit={submitEmergency} onClose={() => setEmergencyOpen(false)} saving={saving} error={emergencyError} />}
  </div>;
}
