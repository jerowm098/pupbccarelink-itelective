import { useState, useEffect, useRef } from 'react';
import { SquarePen, FilePenLine, Newspaper, ScrollText, Trash2, Edit2, Loader2, X, Send, Search, ChevronDown, Plus, AlertTriangle } from 'lucide-react';
import api from '../../../services/api';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NursePageTitle from '../../../components/NursePageTitle';
import NurseListCard, { CountChip } from '../../../components/NurseListCard';
import { ModalShell, cancelButton } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';
import useNurseSync from '../../../hooks/useNurseSync';
import { NurseToast } from '../../../components/NurseFeedback';
import { filterTyped, searchOnly, textOnly } from '../../../utils/inputFilters';

const CATEGORIES = ['General', 'Clinic Advisory', 'Health Advisory', 'School Events', 'Emergency'];

const NurseAnnouncements = () => {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ title: '', content: '', category: 'General' });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [editVersion, setEditVersion] = useState(null);
  const requestId = useRef(0);
  useNurseSync(['announcements'], () => fetchAnnouncements());

  const fetchAnnouncements = async () => {
    const request = ++requestId.current;
    try {
      const res = await api.get('/nurse/announcements');
      if (request !== requestId.current) return;
      if (res.data.success) {
        const data = res.data.data;
        setAnnouncements(Array.isArray(data) ? data : (data?.data || []));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAnnouncements(); }, []);

  const getErrorDetail = (err, fallback) => {
    const res = err?.response;
    if (res?.data?.errors) {
      const first = Object.values(res.data.errors)[0];
      if (Array.isArray(first) && first.length) return first[0];
    }
    return res?.data?.message || err?.message || fallback;
  };

  const openCreate = () => {
    setEditingId(null);
    setEditVersion(null);
    setForm({ title: '', content: '', category: 'General' });
    setModalOpen(true);
  };

  const handleEdit = (ann) => {
    setEditVersion(ann.sync_version);
    setForm({ title: ann.title, content: ann.content, category: ann.category || 'General' });
    setEditingId(ann.id);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditingId(null);
    setForm({ title: '', content: '', category: 'General' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !form.title.trim() || !form.content.trim()) return;

    setSaving(true);
    try {
      if (editingId) {
        const response = await api.put(`/nurse/announcements/${editingId}`, form, {
          headers: { 'If-Match': editVersion },
          timeout: 120000,
        });
        setAnnouncements((current) => current.map((announcement) => (
          announcement.id === editingId ? { ...announcement, ...response.data.data } : announcement
        )));
        setMessageType('success');
        setMessage('Announcement updated!');
      } else {
        const response = await api.post('/nurse/announcements', form, { timeout: 120000 });
        setAnnouncements((current) => [response.data.data, ...current]);
        setMessageType('success');
        setMessage('Announcement posted!');
      }
      setModalOpen(false);
      setEditingId(null);
      setForm({ title: '', content: '', category: 'General' });
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Save announcement failed:', err?.response?.status, err?.response?.data || err);
      setMessageType('error');
      setMessage(`Failed to save announcement. ${getErrorDetail(err, 'Please try again.')}`);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deletingId !== null) return;
    const id = deleteTarget.id;
    setDeletingId(id);
    try {
      await api.delete(`/nurse/announcements/${id}`, {
        headers: { 'If-Match': deleteTarget.sync_version },
      });
      setAnnouncements((current) => current.filter((announcement) => announcement.id !== id));
      setDeleteTarget(null);
      setMessage('Announcement deleted.');
      setMessageType('success');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setMessageType('error');
      setMessage(err.response?.data?.message || 'Failed to delete.');
      setDeleteTarget(null);
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = announcements.filter(a => {
    const annCategory = a.category || 'General';
    if (categoryFilter !== 'All' && annCategory !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.title?.toLowerCase().includes(q) ||
      a.content?.toLowerCase().includes(q) ||
      annCategory.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return <NursePageSkeleton label="Loading announcements" />;
  }

  const inputClass = 'w-full rounded-[10px] border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';
  const labelClass = 'mb-1.5 block text-xs font-semibold text-gray-600 dark:text-gray-300';
  const formatDate = (value) => value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <NursePageTitle path="/nurse/announcements" />
      <NurseToast message={message} type={messageType} onClose={() => setMessage('')} />

      <NurseListCard
        aria-label="Announcement list"
        icon={Newspaper}
        title={<>Posted Announcements<CountChip>{announcements.length}</CountChip></>}
        description="Updates and advisories visible to all students on their portal."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className={`inline-flex h-10 items-center gap-2 rounded-[10px] bg-maroon-800 px-4 text-sm font-semibold text-white transition hover:bg-maroon-900 ${focus}`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Announcement
          </button>
        }
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                className="h-10 w-full rounded-[10px] border border-gray-200 bg-white pl-10 pr-4 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                value={search}
                onChange={(e) => setSearch(searchOnly(e.target.value))}
                placeholder="Search announcements by title, content, or category..."
                aria-label="Search announcements"
              />
            </div>
            <div className="relative sm:w-56">
              <select
                aria-label="Filter announcements by category"
                className="h-10 w-full cursor-pointer appearance-none rounded-[10px] border border-gray-200 bg-white pl-3.5 pr-10 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="All">All Categories</option>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
        }
      >
        <div className="p-3 sm:p-4">
          {filtered.length === 0 ? (
            <div className="py-14 text-center">
              <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[10px] bg-gray-50 dark:bg-gray-700/50">
                <Newspaper className="h-8 w-8 text-gray-300 dark:text-gray-500" />
              </span>
              <h3 className="text-base font-semibold text-gray-600 dark:text-gray-300">{(search || categoryFilter !== 'All') ? 'No announcements match your filters.' : 'No announcements yet.'}</h3>
              <p className="mt-1 text-sm text-gray-400">{(search || categoryFilter !== 'All') ? 'Try a different keyword or category.' : 'Use New Announcement to post your first clinic update.'}</p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filtered.map(ann => (
                <li key={ann.id} className="flex items-start gap-3 rounded-[10px] border border-gray-100 bg-white p-4 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700/40">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-400">
                    <ScrollText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words font-semibold text-gray-900 dark:text-white">{ann.title}</h3>
                    <p className="mt-1 line-clamp-2 break-words text-sm text-gray-500 dark:text-gray-400">{ann.content}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">{ann.category || 'General'}</span>
                      {ann.created_at && <span className="text-gray-400">{formatDate(ann.created_at)}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => handleEdit(ann)} aria-label="Edit announcement"
                      className={`rounded-[10px] p-2 text-gray-400 hover:bg-gray-100 hover:text-maroon-700 dark:hover:bg-gray-700 dark:hover:text-maroon-400 ${focus}`}>
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setDeleteTarget(ann)} disabled={deletingId === ann.id} aria-label="Delete announcement"
                      className={`rounded-[10px] p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-900/20 ${focus}`}>
                      {deletingId === ann.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </NurseListCard>

      {modalOpen && (
        <ModalShell labelledBy="announcement-modal-title" onClose={closeModal} busy={saving} width="max-w-2xl">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-400">
              {editingId ? <FilePenLine className="h-5 w-5" /> : <SquarePen className="h-5 w-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="announcement-modal-title" className="font-bold text-gray-900 dark:text-white">
                {editingId ? 'Edit Announcement' : 'New Announcement'}
              </h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                {editingId
                  ? 'Update the details below. Students will immediately see the revised post.'
                  : 'Write a clinic or school update to publish on the student portal.'}
              </p>
            </div>
            <button type="button" onClick={closeModal} disabled={saving} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
            <div className="space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
                <div>
                  <label htmlFor="ann-title" className={labelClass}>Title *</label>
                  <input id="ann-title" className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: filterTyped(form.title, e.target.value, textOnly) })} placeholder="e.g. Clinic Schedule Advisory" autoFocus required />
                </div>
                <div>
                  <label htmlFor="ann-category" className={labelClass}>Category</label>
                  <div className="relative">
                    <select id="ann-category" className={`${inputClass} cursor-pointer appearance-none pr-10`} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  </div>
                </div>
              </div>
              <div>
                <label htmlFor="ann-content" className={labelClass}>Content *</label>
                <textarea id="ann-content" className={inputClass} rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: filterTyped(form.content, e.target.value, textOnly) })} placeholder="Write the full announcement details..." required />
              </div>
            </div>
            <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
              <button type="button" onClick={closeModal} disabled={saving} className={cancelButton}>Cancel</button>
              <button type="submit" disabled={saving} className={`inline-flex h-11 items-center gap-2 rounded-[10px] bg-maroon-800 px-5 text-sm font-semibold text-white transition hover:bg-maroon-900 disabled:opacity-60 ${focus}`}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>{saving ? 'Saving...' : editingId ? 'Update Announcement' : 'Post Announcement'}</span>
              </button>
            </footer>
          </form>
        </ModalShell>
      )}

      {deleteTarget && (
        <ModalShell labelledBy="delete-announcement-title" onClose={() => { if (!deletingId) setDeleteTarget(null); }} busy={Boolean(deletingId)} width="max-w-md">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="delete-announcement-title" className="font-bold text-gray-900 dark:text-white">Delete Announcement</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">This action cannot be undone.</p>
            </div>
            <button type="button" onClick={() => setDeleteTarget(null)} disabled={Boolean(deletingId)} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="px-5 py-5 text-sm text-gray-600 dark:text-gray-300 sm:px-6">
            Are you sure you want to permanently delete <span className="font-semibold text-gray-900 dark:text-white">&ldquo;{deleteTarget.title}&rdquo;</span>? Students will no longer see this post.
          </div>
          <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <button type="button" onClick={() => setDeleteTarget(null)} disabled={Boolean(deletingId)} className={cancelButton}>Cancel</button>
            <button type="button" onClick={confirmDelete} disabled={Boolean(deletingId)} className={`inline-flex h-11 items-center gap-2 rounded-[10px] bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60 ${focus}`}>
              {deletingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              <span>{deletingId ? 'Deleting...' : 'Delete Announcement'}</span>
            </button>
          </footer>
        </ModalShell>
      )}
    </div>
  );
};

export default NurseAnnouncements;
