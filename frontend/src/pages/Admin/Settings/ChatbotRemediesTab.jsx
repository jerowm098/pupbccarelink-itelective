import { useState, useEffect, useCallback } from 'react';
import {
  Bot, CheckCircle2, AlertTriangle, ShieldAlert, Search, Pencil, Loader2, Sparkles, Save, X,
} from 'lucide-react';
import api from '../../../services/api';
import { ModalShell, cancelButton } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';

const SAMPLE_PROBES = [
  'Masakit puson ko, may dysmenorrhea ako',
  'Natapilok ako sa hagdan, namamaga paa ko',
  'Nag-LBM ako simula kaninang umaga',
  'Naninikip dibdib ko at hirap akong huminga',
  'Masakit umihi, parang may UTI ako',
];

const pct = (v) => (typeof v === 'number' ? `${(v * 100).toFixed(1)}%` : '—');

export default function ChatbotRemediesTab({ showToast }) {
  const [remedies, setRemedies] = useState([]);
  const [mlMeta, setMlMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Live ML Tester
  const [probeText, setProbeText] = useState('');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState(null);

  // Edit Remedy Modal
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    tagalog_name: '',
    keywords: '',
    remedy: '',
    escalation_signs: '',
    is_active: true,
    is_nurse_verified: false,
  });
  const [saving, setSaving] = useState(false);

  const loadRemedies = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/nurse/chatbot-remedies');
      setRemedies(Array.isArray(data?.data) ? data.data : []);
      setMlMeta(data?.ml || null);
    } catch {
      showToast('Unable to load chatbot remedies.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRemedies();
  }, [loadRemedies]);

  const runProbe = async (customText) => {
    const text = (customText ?? probeText).trim();
    if (!text || probeLoading) return;
    setProbeText(text);
    setProbeLoading(true);
    try {
      const { data } = await api.post('/nurse/chatbot-remedies/test', { message: text });
      setProbeResult(data?.data || null);
    } catch {
      showToast('Unable to run ML classifier test.', 'error');
    } finally {
      setProbeLoading(false);
    }
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      name: item.name || '',
      tagalog_name: item.tagalog_name || '',
      keywords: item.keywords || '',
      remedy: item.remedy || '',
      escalation_signs: item.escalation_signs || '',
      is_active: Boolean(item.is_active),
      is_nurse_verified: Boolean(item.is_nurse_verified),
    });
  };

  const saveEdit = async (e, verifyNow = null) => {
    e?.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        is_nurse_verified: verifyNow !== null ? verifyNow : form.is_nurse_verified,
      };
      const { data } = await api.put(`/nurse/chatbot-remedies/${editing.id}`, payload);
      setRemedies((prev) => prev.map((r) => (r.id === editing.id ? data.data : r)));
      setEditing(null);
      showToast(data?.message || 'Remedy updated.');
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to save remedy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const verifiedCount = remedies.filter((r) => r.is_nurse_verified).length;
  const filtered = remedies.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.tagalog_name, r.keywords, r.remedy]
      .filter(Boolean)
      .some((v) => v.toLowerCase().includes(q));
  });

  const inputCls = 'w-full rounded-[10px] border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white';

  return (
    <div className="space-y-6">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
          <Bot className="h-5 w-5 text-maroon-800 dark:text-maroon-400" />
          <span>AI Chatbot — Nurse Remedies &amp; ML Classifier</span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Manage the Top 15 common clinic symptom remedies used by the student AI chatbot. High-confidence mild matches strictly follow the nurse remedy below; severe or out-of-scope queries automatically refer students to the PUP Biñan Campus Clinic.
        </p>
      </div>

      {/* ML Model Performance Summary */}
      <div className="rounded-[10px] border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-maroon-800 dark:text-maroon-300">
              Trained ML Classifier Status
            </p>
            <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300">
              {mlMeta?.available ? mlMeta.algorithm : 'Model file not found — run ml/train_symptom_classifier.py'}
            </p>
          </div>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
            mlMeta?.available
              ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
          }`}>
            <Sparkles className="h-3.5 w-3.5" />
            {mlMeta?.available ? `Active · v${mlMeta.version}` : 'Not Trained'}
          </span>
        </div>

        {mlMeta?.available && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">80/20 Holdout Accuracy</p>
              <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">{pct(mlMeta.metrics?.holdout_accuracy)}</p>
            </div>
            <div className="rounded-[10px] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">5-Fold CV Accuracy</p>
              <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">{pct(mlMeta.metrics?.cv5_mean_accuracy)}</p>
            </div>
            <div className="rounded-[10px] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">Macro F1-Score</p>
              <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">{pct(mlMeta.metrics?.holdout_macro_f1)}</p>
            </div>
            <div className="rounded-[10px] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">Dataset / Verified</p>
              <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">
                {mlMeta.dataset_size || 0} <span className="text-xs font-normal text-gray-500">· {verifiedCount}/{remedies.length} verified</span>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Live ML Classifier Test Bench */}
      <div className="rounded-[10px] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">Test ML Symptom Classifier Live</p>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          Try any English, Tagalog, or Taglish symptom message to check the predicted symptom, confidence score, and whether the chatbot gives a nurse remedy or escalates to the clinic.
        </p>

        <form onSubmit={(e) => { e.preventDefault(); runProbe(); }} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={probeText}
            onChange={(e) => setProbeText(e.target.value)}
            placeholder="e.g. Ang sakit ng puson ko ngayon, may dysmenorrhea ako..."
            className={inputCls}
          />
          <button
            type="submit"
            disabled={probeLoading || !probeText.trim()}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2 text-sm font-semibold text-white hover:bg-maroon-900 disabled:opacity-50 ${focus}`}
          >
            {probeLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Test
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {SAMPLE_PROBES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => runProbe(sample)}
              className="rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-medium text-gray-600 hover:border-maroon-300 hover:bg-maroon-50 hover:text-maroon-800 dark:border-gray-600 dark:bg-gray-700/60 dark:text-gray-300"
            >
              {sample}
            </button>
          ))}
        </div>

        {probeResult && (
          <div className="mt-4 space-y-2.5 rounded-[10px] border border-gray-200 bg-gray-50 p-3.5 text-xs dark:border-gray-700 dark:bg-gray-900/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {probeResult.red_flags?.length > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Emergency Red Flag → Immediate Clinic / ER Escalation
                  </span>
                ) : probeResult.matched ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 font-semibold text-green-800 dark:bg-green-900/40 dark:text-green-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Matched Top 15 Remedy: {probeResult.remedy?.name || probeResult.label}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Out of Scope / Below Threshold → Refer to Clinic
                  </span>
                )}
              </div>
              <span className="font-mono text-gray-600 dark:text-gray-300">
                Predicted: <strong>{probeResult.label}</strong> ({pct(probeResult.confidence)})
              </span>
            </div>

            {probeResult.top_candidates?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                <span>Top candidates:</span>
                {probeResult.top_candidates.map((c) => (
                  <span key={c.label} className="rounded bg-white px-2 py-0.5 font-mono text-gray-700 ring-1 ring-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:ring-gray-700">
                    {c.label}: {pct(c.confidence)}
                  </span>
                ))}
              </div>
            )}

            {probeResult.matched && probeResult.remedy && (
              <div className="rounded-[8px] border border-green-200 bg-white p-2.5 text-gray-700 dark:border-green-900/40 dark:bg-gray-800 dark:text-gray-200">
                <p className="font-semibold text-maroon-800 dark:text-maroon-300">Nurse Remedy:</p>
                <p className="mt-0.5 leading-relaxed">{probeResult.remedy.remedy}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top 15 Remedies List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white">
              Top {remedies.length} Common Clinic Symptoms ({verifiedCount} Verified)
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Review each draft remedy, customize it to match PUP Biñan Clinic guidelines, and mark it Verified.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symptom or keyword..."
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="h-20 animate-pulse rounded-[10px] bg-gray-100 dark:bg-gray-700" />
            ))}
          </div>
        ) : (
          <div className="divide-y divide-gray-200 rounded-[10px] border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
            {filtered.map((item, idx) => (
              <div key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-full bg-maroon-50 px-1.5 text-[11px] font-bold text-maroon-800 dark:bg-maroon-950/60 dark:text-maroon-300">
                      #{item.sort_order || idx + 1}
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
                    <strong>Escalate if:</strong> {item.escalation_signs}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit / Verify
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Remedy Modal */}
      {editing && (
        <ModalShell
          labelledBy="remedy-edit-title"
          busy={saving}
          width="max-w-xl"
          onClose={() => { if (!saving) setEditing(null); }}
        >
          <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <div>
              <h2 id="remedy-edit-title" className="text-base font-bold text-gray-900 dark:text-white">
                Edit Remedy — {editing.name}
              </h2>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Changes go live in the Student AI Chatbot immediately upon saving.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(null)}
              aria-label="Close modal"
              className="rounded-[10px] p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
            >
              <X className="h-4 w-4" />
            </button>
          </header>
          <form onSubmit={(e) => saveEdit(e)} className="space-y-4 p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Symptom Name</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Tagalog / Common Name</span>
                <input
                  value={form.tagalog_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, tagalog_name: e.target.value }))}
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
                className={`${inputCls} resize-y`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">When to Visit Clinic Immediately (Escalation Signs) *</span>
              <textarea
                required
                rows={3}
                value={form.escalation_signs}
                onChange={(e) => setForm((prev) => ({ ...prev, escalation_signs: e.target.value }))}
                className={`${inputCls} resize-y`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Reference Keywords (EN / TL)</span>
              <input
                value={form.keywords}
                onChange={(e) => setForm((prev) => ({ ...prev, keywords: e.target.value }))}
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
              <button type="button" disabled={saving} onClick={() => setEditing(null)} className={cancelButton}>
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
                onClick={(e) => saveEdit(e, true)}
                className={`inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2 text-sm font-semibold text-white hover:bg-maroon-900 disabled:opacity-50 ${focus}`}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Save &amp; Mark Verified
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
