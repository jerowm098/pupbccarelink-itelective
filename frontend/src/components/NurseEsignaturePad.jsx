import { useEffect, useRef, useState } from 'react';
import { Check, Eraser, Loader2, PenTool, Trash2, Type } from 'lucide-react';
import api from '../services/api';
import { saveNurseEsignatureCache } from '../services/documentSignatory';

const CANVAS_WIDTH = 520;
const CANVAS_HEIGHT = 170;

export default function NurseEsignaturePad({ onNotify }) {
  const [mode, setMode] = useState('draw'); // 'draw' | 'text'
  const [typedText, setTypedText] = useState('');
  const [saved, setSaved] = useState(null); // { type, data, updated_at, staff_name }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    let active = true;
    api.get('/nurse/esignature')
      .then(({ data }) => {
        if (!active) return;
        const payload = data?.data || null;
        setSaved(payload);
        if (payload?.type === 'text' && payload?.data) {
          setTypedText(payload.data);
        }
        saveNurseEsignatureCache(payload?.data ? { type: payload.type, data: payload.data } : null);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const getPoint = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(event.pointerId);
    const ctx = canvas.getContext('2d');
    const pt = getPoint(event);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const moveDraw = (event) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(event);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleSave = async () => {
    let payloadData = '';
    if (mode === 'draw') {
      if (!hasStroke || !canvasRef.current) {
        onNotify?.('Please draw your signature on the pad first.', 'error');
        return;
      }
      payloadData = canvasRef.current.toDataURL('image/png');
    } else {
      const clean = typedText.trim();
      if (!clean) {
        onNotify?.('Please type your signature name first.', 'error');
        return;
      }
      payloadData = clean;
    }

    setSaving(true);
    try {
      const { data } = await api.put('/nurse/esignature', {
        type: mode,
        data: payloadData,
      });
      const updated = data?.data || { type: mode, data: payloadData };
      setSaved(updated);
      saveNurseEsignatureCache({ type: updated.type, data: updated.data });
      onNotify?.('E-signature saved and linked to clinic documents.', 'success');
    } catch (err) {
      onNotify?.(err.response?.data?.message || 'Unable to save e-signature.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await api.delete('/nurse/esignature');
      setSaved(null);
      setTypedText('');
      clearCanvas();
      saveNurseEsignatureCache(null);
      onNotify?.('E-signature removed.', 'success');
    } catch (err) {
      onNotify?.(err.response?.data?.message || 'Unable to remove e-signature.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 border-t border-gray-200 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-gray-900">
            <PenTool className="h-4 w-4 text-maroon-800" aria-hidden="true" />
            Nurse E-Signature
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">
            Draw or type your electronic signature. It is stored securely and appears automatically on clinic documents and printed records.
          </p>
        </div>
        {saved?.data && (
          <button
            type="button"
            disabled={saving}
            onClick={handleRemove}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove Signature
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-gray-200 bg-gray-50 p-4 text-xs text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading saved e-signature…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-[10px] border border-gray-200 bg-white p-4 space-y-3">
            <div className="inline-flex rounded-[10px] border border-gray-200 bg-gray-50 p-1">
              <button
                type="button"
                onClick={() => setMode('draw')}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold ${
                  mode === 'draw' ? 'bg-maroon-800 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" /> Draw Signature
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold ${
                  mode === 'text' ? 'bg-maroon-800 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Type className="h-3.5 w-3.5" /> Type Signature
              </button>
            </div>

            {mode === 'draw' ? (
              <div className="space-y-2">
                <div className="relative overflow-hidden rounded-[10px] border-2 border-dashed border-gray-300 bg-slate-50/70">
                  <canvas
                    ref={canvasRef}
                    width={CANVAS_WIDTH}
                    height={CANVAS_HEIGHT}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    className="h-40 w-full cursor-crosshair touch-none bg-transparent"
                  />
                  {!hasStroke && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-gray-400">
                      Sign here using your mouse, trackpad, or touch screen
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={clearCanvas}
                    disabled={!hasStroke || saving}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    <Eraser className="h-3.5 w-3.5" /> Clear Pad
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!hasStroke || saving}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2 text-xs font-semibold text-white hover:bg-maroon-900 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {saving ? 'Saving…' : 'Save Drawn Signature'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="nurse-typed-signature" className="mb-1 block text-xs font-semibold text-gray-600">
                    Typed Signature Name
                  </label>
                  <input
                    id="nurse-typed-signature"
                    type="text"
                    maxLength={120}
                    value={typedText}
                    onChange={(e) => setTypedText(e.target.value)}
                    placeholder="e.g. Maria Clara Santos, RN"
                    className="h-10 w-full rounded-[10px] border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-maroon-700 focus:outline-none focus:ring-2 focus:ring-maroon-500/20"
                  />
                </div>
                <div className="flex min-h-[84px] items-center justify-center rounded-[10px] border border-gray-200 bg-slate-50 px-4 py-3">
                  {typedText.trim() ? (
                    <span className="font-signature text-3xl text-slate-800">{typedText.trim()}</span>
                  ) : (
                    <span className="text-xs text-gray-400">Live signature preview</span>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!typedText.trim() || saving}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-maroon-800 px-4 py-2 text-xs font-semibold text-white hover:bg-maroon-900 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {saving ? 'Saving…' : 'Save Typed Signature'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-[10px] border border-gray-200 bg-slate-50/70 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Active Saved Signature</p>
              <div className="mt-3 flex min-h-[120px] items-center justify-center rounded-[10px] border border-gray-200 bg-white p-3">
                {saved?.data ? (
                  saved.type === 'draw' ? (
                    <img src={saved.data} alt="Saved nurse e-signature" className="max-h-24 max-w-full object-contain" />
                  ) : (
                    <span className="font-signature text-3xl text-slate-900">{saved.data}</span>
                  )
                ) : (
                  <span className="text-xs text-gray-400">No e-signature saved yet</span>
                )}
              </div>
            </div>
            {saved?.updated_at && (
              <p className="mt-3 text-[11px] text-gray-500">
                Last updated: {new Date(saved.updated_at).toLocaleString('en-PH')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
