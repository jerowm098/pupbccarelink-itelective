import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Timer, X } from 'lucide-react';
import api from '../../../services/api';

/*
 * Consultation → Queue list → Options. The arrival time is how long a called student has to
 * arrive before the server closes the call as No Show. It is clinic-wide (every nurse device)
 * and saved on the server (QueueSettingsController), configurable from 10 seconds up to 15 minutes.
 */
const PRESETS = [30, 60, 180, 300];
const MIN_SECONDS = 10;
const MAX_SECONDS = 900;

export const formatDuration = (seconds) => {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  if (!minutes) return `${rest} sec`;
  return rest ? `${minutes} min ${rest} sec` : `${minutes} min${minutes === 1 ? '' : 's'}`;
};

const QueueOptionsModal = ({ open, callTimeout, onClose, onSaved }) => {
  const [minutes, setMinutes] = useState(() => String(Math.floor((callTimeout || 60) / 60)));
  const [seconds, setSeconds] = useState(() => String((callTimeout || 60) % 60));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const base = Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, Number(callTimeout) || 60));
    setMinutes(String(Math.floor(base / 60)));
    setSeconds(String(base % 60));
    setError('');
  }, [open, callTimeout]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const parsedMinutes = minutes === '' ? 0 : Number(minutes);
  const parsedSeconds = seconds === '' ? 0 : Number(seconds);
  const totalSeconds = Number.isInteger(parsedMinutes) && Number.isInteger(parsedSeconds)
    ? parsedMinutes * 60 + parsedSeconds
    : NaN;
  const valid = Number.isInteger(totalSeconds) && totalSeconds >= MIN_SECONDS && totalSeconds <= MAX_SECONDS;

  const pickPreset = (value) => {
    setMinutes(String(Math.floor(value / 60)));
    setSeconds(String(value % 60));
    setError('');
  };

  const handleDigitInput = (setter, max) => (event) => {
    const raw = event.target.value.replace(/\D/g, '');
    if (raw === '') {
      setter('');
      setError('');
      return;
    }
    const clamped = Math.min(max, Number(raw));
    setter(String(clamped));
    setError('');
  };

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.put('/nurse/queue-settings', { call_timeout_seconds: totalSeconds });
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
            className="relative w-full max-h-[90vh] max-w-md overflow-y-auto rounded-[10px] bg-white p-6 shadow-2xl sm:p-7"
          >
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
              <X className="h-5 w-5" />
            </button>
            <h4 id="queue-options-title" className="text-lg font-bold text-gray-900">Queue Options</h4>
            <p className="text-xs text-gray-500">Applies to every nurse device.</p>

            <div className="mt-5">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
                <Timer className="h-4 w-4 text-maroon-700" /> Arrival time
              </p>
              <p className="mt-0.5 text-xs text-gray-500">
                Set a quick preset or custom arrival time (10 sec to 15 mins). This exact limit is included in the student&apos;s email and portal notification when called.
              </p>

              <div className="mt-4 grid grid-cols-4 gap-2">
                {PRESETS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={totalSeconds === value}
                    onClick={() => pickPreset(value)}
                    className={`rounded-[10px] border px-2 py-2 text-xs font-semibold transition-colors ${totalSeconds === value
                      ? 'border-maroon-800 bg-maroon-800 text-white shadow-sm'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                  >
                    {formatDuration(value)}
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-[10px] border border-gray-200 bg-gray-50/70 p-3.5">
                <p className="mb-2.5 text-xs font-semibold text-gray-700">Custom duration</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600">Minutes (0–15)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={minutes}
                      onChange={handleDigitInput(setMinutes, 15)}
                      className="h-10 w-full rounded-[10px] border border-gray-300 bg-white px-3 text-sm font-semibold tabular-nums text-gray-900 focus:border-maroon-700 focus:outline-none focus:ring-2 focus:ring-maroon-500/20"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600">Seconds (0–59)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={seconds}
                      onChange={handleDigitInput(setSeconds, 59)}
                      className="h-10 w-full rounded-[10px] border border-gray-300 bg-white px-3 text-sm font-semibold tabular-nums text-gray-900 focus:border-maroon-700 focus:outline-none focus:ring-2 focus:ring-maroon-500/20"
                    />
                  </label>
                </div>
                <p className="mt-2.5 text-xs text-gray-600">
                  Selected limit:{' '}
                  <strong className={valid ? 'text-maroon-800' : 'text-red-600'}>
                    {valid ? formatDuration(totalSeconds) : 'Must be between 10 sec and 15 mins'}
                  </strong>
                </p>
              </div>

              {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
              <p className="mt-3 text-xs text-gray-500">Takes effect right away, also for a student who is being called now.</p>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-[10px] border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
              <button type="button" onClick={save} disabled={!valid || saving || totalSeconds === callTimeout}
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
