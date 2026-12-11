import { useRef, useState } from 'react';
import { Eraser, PenTool, Trash2, Type } from 'lucide-react';

const CANVAS_WIDTH = 440;
const CANVAS_HEIGHT = 130;

export default function StaffEsignatureInput({
  type,
  data,
  cleared = false,
  staffName = '',
  onChange,
}) {
  const [mode, setMode] = useState(type === 'text' ? 'text' : 'draw');
  const [hasStroke, setHasStroke] = useState(false);
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  const getPoint = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDraw = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(event.pointerId);
    const ctx = canvas.getContext('2d');
    const pt = getPoint(event);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.4;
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
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      onChange({
        esignature_type: 'draw',
        esignature_data: canvas.toDataURL('image/png'),
        clear_esignature: false,
      });
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
    onChange({ esignature_type: null, esignature_data: '', clear_esignature: true });
  };

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'text' && type === 'text' && data) {
      return;
    }
    if (nextMode === 'text') {
      onChange({
        esignature_type: 'text',
        esignature_data: staffName || '',
        clear_esignature: !staffName,
      });
    }
  };

  const hasSavedSignature = Boolean(!cleared && data);

  return (
    <div className="space-y-2.5 rounded-[10px] border border-gray-200 bg-gray-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
            <PenTool className="h-3.5 w-3.5 text-maroon-800" aria-hidden="true" />
            Register E-Signature (Optional)
          </p>
          <p className="text-[11px] text-gray-500">
            Applied automatically to clinic records and certificates signed by this nurse or doctor.
          </p>
        </div>
        {hasSavedSignature && (
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex items-center gap-1 rounded-[8px] border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      <div className="inline-flex rounded-[8px] border border-gray-200 bg-white p-0.5">
        <button
          type="button"
          onClick={() => handleModeSwitch('draw')}
          className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition ${
            mode === 'draw' ? 'bg-maroon-800 text-white' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <PenTool className="h-3 w-3" aria-hidden="true" /> Draw
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('text')}
          className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition ${
            mode === 'text' ? 'bg-maroon-800 text-white' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Type className="h-3 w-3" aria-hidden="true" /> Type
        </button>
      </div>

      {mode === 'draw' ? (
        <div className="space-y-1.5">
          <div className="relative overflow-hidden rounded-[8px] border border-dashed border-gray-300 bg-white">
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={endDraw}
              onPointerCancel={endDraw}
              className="block h-[120px] w-full touch-none cursor-crosshair"
            />
            {!hasStroke && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-gray-400">
                {hasSavedSignature && type === 'draw' ? 'Draw here to replace current signature' : 'Draw signature here'}
              </span>
            )}
          </div>
          {hasStroke && (
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 hover:text-maroon-800"
            >
              <Eraser className="h-3 w-3" aria-hidden="true" /> Clear pad
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <input
            type="text"
            maxLength={120}
            value={type === 'text' && !cleared ? data : ''}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                esignature_type: val.trim() ? 'text' : null,
                esignature_data: val,
                clear_esignature: !val.trim(),
              });
            }}
            placeholder={staffName || 'e.g. Dr. Maria Clara, M.D.'}
            className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-maroon-700 focus:outline-none"
          />
          {type === 'text' && data?.trim() && !cleared && (
            <div className="rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-center">
              <p className="font-signature text-2xl text-slate-800">{data}</p>
            </div>
          )}
        </div>
      )}

      {hasSavedSignature && mode === 'draw' && !hasStroke && (
        <div className="flex items-center justify-between gap-2 rounded-[8px] border border-emerald-200 bg-emerald-50/60 px-3 py-2">
          <span className="text-[11px] font-semibold text-emerald-800">Current registered signature:</span>
          {type === 'draw' ? (
            <img src={data} alt="Registered signature" className="h-9 max-w-[160px] object-contain" />
          ) : (
            <span className="font-signature text-lg text-slate-800">{data}</span>
          )}
        </div>
      )}
    </div>
  );
}
