import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Timer, X } from 'lucide-react';
import api from '../../../services/api';

/*
 * Consultation → Queue list → Options. The arrival time is how long a called student has to
 * arrive before the server skips the visit. It is clinic-wide (every nurse device) and
 * saved on the server (QueueSettingsController), capped at 1 minute.
 */
const PRESETS = [10, 30, 60];

export const formatDuration = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (!minutes) return `${rest} sec`;
  return rest ? `${minutes} min ${rest} sec` : `${minutes} min${minutes === 1 ? '' : 's'}`;
};

const QueueOptionsModal = ({ open, callTimeout, onClose, onSaved }) => {
  const [selected, setSelected] = useState(() => (PRESETS.includes(callTimeout) ? callTimeout : 60));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelected(PRESETS.includes(callTimeout) ? callTimeout : 60);
    setError('');
  }, [open, callTimeout]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const valid = PRESETS.includes(selected);

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.put('/nurse/queue-settings', { call_timeout_seconds: selected });
      onSaved(data.data.call_timeout_seconds);
      onClose();
    } catch (err) {
      setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Unable to save the arrival time.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-gray-900/50 px-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="queue-options-title"
            initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-h-[90vh] max-w-md overflow-y-auto rounded-[10px] bg-white p-6 shadow-2xl dark:bg-gray-800 sm:p-7"
          >
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700">
              <X className="h-5 w-5" />
            </button>
            <h4 id="queue-options-title" className="text-lg font-bold text-gray-900 dark:text-white">Queue Options</h4>
            <p className="text-xs text-gray-500 dark:text-gray-400">Applies to every nurse device.</p>

            <div className="mt-5">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 dark:text-gray-100">
                <Timer className="h-4 w-4 text-maroon-700 dark:text-maroon-300" /> Arrival time
              </p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                How long a called student has to arrive (up to 1 minute). This exact time limit is also included in the student&apos;s email and portal notification when called.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {PRESETS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected === value}
                    onClick={() => { setSelected(value); setError(''); }}
                    className={`rounded-[10px] border px-3 py-2.5 text-sm font-semibold transition-colors ${selected === value
                      ? 'border-maroon-800 bg-maroon-800 text-white shadow-sm'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50'}`}
                  >
                    {formatDuration(value)}
                  </button>
                ))}
              </div>

              {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Takes effect right away, also for a student who is being called now.</p>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-[10px] border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50">Cancel</button>
              <button type="button" onClick={save} disabled={!valid || saving || selected === callTimeout}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-maroon-900 disabled:opacity-50">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default QueueOptionsModal;
