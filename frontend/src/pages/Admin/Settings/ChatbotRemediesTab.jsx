import { useState, useEffect, useCallback } from 'react';
import {
  Bot, CheckCircle2, Search, Pencil, Trash2, Plus, Loader2, Save, X,
} from 'lucide-react';
import api from '../../../services/api';
import { ModalShell, cancelButton } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';
import { searchOnly } from '../../../utils/inputFilters';

const EMPTY_FORM = {
  name: '',
  tagalog_name: '',
  keywords: '',
  remedy: '',
  escalation_signs: '',
  is_active: true,
  is_nurse_verified: true,
};

export default function ChatbotRemediesTab({ showToast }) {
  const [remedies, setRemedies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Add / Edit Remedy Modal
  const [modalMode, setModalMode] = useState(null); // 'add' | 'edit' | null
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadRemedies = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/nurse/chatbot-remedies');
      setRemedies(Array.isArray(data?.data) ? data.data : []);
    } catch {
      showToast('Unable to load chatbot remedies.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRemedies();
  }, [loadRemedies]);

  const openAdd = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setModalMode('add');
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({
      name: item.name || '',
      tagalog_name: item.tagalog_name || '',
      keywords: item.keywords || '',
      remedy: item.remedy || '',
      escalation_signs: item.escalation_signs || '',
      is_active: Boolean(item.is_active),
      is_nurse_verified: Boolean(item.is_nurse_verified),
    });
    setModalMode('edit');
  };

  const closeModal = () => {
    if (saving) return;
    setModalMode(null);
    setEditingItem(null);
  };

  const saveForm = async (e, verifyNow = null) => {
    e?.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        is_nurse_verified: verifyNow !== null ? verifyNow : form.is_nurse_verified,
      };
      if (modalMode === 'add') {
        const { data } = await api.post('/nurse/chatbot-remedies', payload);
        setRemedies((prev) => [...prev, data.data]);
        showToast(data?.message || 'Remedy added.');
      } else if (editingItem) {
        const { data } = await api.put(`/nurse/chatbot-remedies/${editingItem.id}`, payload);
        setRemedies((prev) => prev.map((r) => (r.id === editingItem.id ? data.data : r)));
        showToast(data?.message || 'Remedy updated.');
      }
      setModalMode(null);
      setEditingItem(null);
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to save remedy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/nurse/chatbot-remedies/${deleteTarget.id}`);
      setRemedies((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast(data?.message || 'Remedy removed.');
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to delete remedy.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const verifiedCount = remedies.filter((r) => r.is_nurse_verified).length;
  const activeCount = remedies.filter((r) => r.is_active).length;
  const filtered = remedies.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.tagalog_name, r.keywords, r.remedy]
      .filter(Boolean)
      .some((v) => v.toLowerCase().includes(q));
  });

  const inputCls = 'w-full rounded-[10px] border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
            <Bot className="h-5 w-5 text-maroon-800 dark:text-maroon-400" />
            <span>Chatbot Clinic Remedies</span>
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            The Student AI Chatbot answers mild symptom questions directly from these nurse-approved remedies. Any symptom not listed here or showing severe signs is automatically referred to the PUP Biñan Campus Clinic.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-[10px] bg-maroon-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-maroon-900 ${focus}`}
        >
          <Plus className="h-4 w-4" />
          Add Remedy
        </button>
      </div>

      {/* Summary Bar + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/40">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-gray-700 ring-1 ring-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:ring-gray-700">
            {remedies.length} Symptoms
          </span>
          <span className="rounded-full bg-green-50 px-2.5 py-1 font-semibold text-green-700 dark:bg-green-900/30 dark:text-green-300">
            {verifiedCount} Nurse Verified
          </span>
          <span className="rounded-full bg-maroon-50 px-2.5 py-1 font-semibold text-maroon-800 dark:bg-maroon-950/50 dark:text-maroon-300">
            {activeCount} Active in Chatbot
          </span>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(searchOnly(e.target.value))}
            placeholder="Search symptom or keyword..."
            className={`${inputCls} pl-9`}
          />
        </div>
      </div>

      {/* Remedies List */}
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="h-20 animate-pulse rounded-[10px] bg-gray-100 dark:bg-gray-700" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
          No symptom remedies match your search.
        </div>
      ) : (
        <div className="divide-y divide-gray-200 rounded-[10px] border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
          {filtered.map((item, idx) => (
            <div key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-full bg-maroon-50 px-1.5 text-[11px] font-bold text-maroon-800 dark:bg-maroon-950/60 dark:text-maroon-300">
                    #{idx + 1}
                  </span>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">
                    {item.name}
                    {item.tagalog_name && <span className="ml-1.5 font-normal text-gray-500 dark:text-gray-400">({item.tagalog_name})</span>}
                  </p>
                  {item.is_nurse_verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700 dark:bg-green-900/30 dark:text-green-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Nurse Verified
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                      Draft
                    </span>
                  )}
                  {!item.is_active && (
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                      Disabled
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">{item.remedy}</p>
                <p className="text-[11px] text-red-700/90 dark:text-red-300/90">
                  <strong>Visit clinic if:</strong> {item.escalation_signs}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`Delete ${item.name}`}
                  className={`inline-flex items-center justify-center rounded-[10px] border border-gray-200 bg-white p-1.5 text-gray-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-red-950/30 dark:hover:text-red-400 ${focus}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Remedy Modal */}
      {modalMode && (
        <ModalShell
          labelledBy="remedy-modal-title"
          busy={saving}
          width="max-w-xl"
          onClose={closeModal}
        >
          <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <div>
              <h2 id="remedy-modal-title" className="text-base font-bold text-gray-900 dark:text-white">
                {modalMode === 'add' ? 'Add Clinic Symptom Remedy' : `Edit Remedy — ${editingItem?.name}`}
              </h2>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Updates apply to the Student AI Chatbot immediately upon saving.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={closeModal}
              aria-label="Close modal"
              className="rounded-[10px] p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
            >
              <X className="h-4 w-4" />
            </button>
          </header>
          <form onSubmit={(e) => saveForm(e)} className="space-y-4 p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Symptom Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Nosebleed"
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Tagalog / Common Name</span>
                <input
                  value={form.tagalog_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, tagalog_name: e.target.value }))}
                  placeholder="e.g. Balinguyngoy"
                  className={inputCls}
                />
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Nurse-Recommended First-Aid / Comfort Remedy *</span>
              <textarea
                required
                rows={4}
                value={form.remedy}
                onChange={(e) => setForm((prev) => ({ ...prev, remedy: e.target.value }))}
                placeholder="Write the exact safe first-aid or comfort guidance from the campus nurse..."
                className={`${inputCls} resize-y`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">When to Visit Clinic Immediately *</span>
              <textarea
                required
                rows={3}
                value={form.escalation_signs}
                onChange={(e) => setForm((prev) => ({ ...prev, escalation_signs: e.target.value }))}
                placeholder="Warning signs when the student should visit the clinic or ER right away..."
                className={`${inputCls} resize-y`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Keywords / Tagalog Aliases (optional)</span>
              <input
                value={form.keywords}
                onChange={(e) => setForm((prev) => ({ ...prev, keywords: e.target.value }))}
                placeholder="e.g. nosebleed, balinguyngoy, dumudugo ilong"
                className={inputCls}
              />
            </label>

            <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-gray-700 dark:text-gray-200">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  className="h-4 w-4 rounded border-gray-300 accent-maroon-800"
                />
                Active in Chatbot
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-gray-700 dark:text-gray-200">
                <input
                  type="checkbox"
                  checked={form.is_nurse_verified}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_nurse_verified: e.target.checked }))}
                  className="h-4 w-4 rounded border-gray-300 accent-maroon-800"
                />
                Verified by Campus Nurse
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4 dark:border-gray-700">
              <button type="button" disabled={saving} onClick={closeModal} className={cancelButton}>
                <X className="h-4 w-4" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`inline-flex items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 ${focus}`}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => saveForm(e, true)}
                className={`inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2 text-sm font-semibold text-white hover:bg-maroon-900 disabled:opacity-50 ${focus}`}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Save &amp; Mark Verified
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <ModalShell
          labelledBy="remedy-delete-title"
          busy={deleting}
          width="max-w-md"
          onClose={() => { if (!deleting) setDeleteTarget(null); }}
        >
          <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
            <h2 id="remedy-delete-title" className="text-base font-bold text-gray-900 dark:text-white">
              Remove Remedy
            </h2>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              aria-label="Close modal"
              className="rounded-[10px] p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="space-y-4 p-5 text-sm text-gray-600 dark:text-gray-300">
            <p>
              Remove <strong className="text-gray-900 dark:text-white">{deleteTarget.name}</strong> from the chatbot remedies list? The chatbot will refer students asking about this symptom to visit the clinic instead.
            </p>
            <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 dark:border-gray-700">
              <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className={cancelButton}>
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className={`inline-flex items-center gap-1.5 rounded-[10px] bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 ${focus}`}
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Remove
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
