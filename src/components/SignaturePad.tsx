import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Maximize2, PenTool, Undo2, X } from 'lucide-react';
import {
  parseSignature,
  pointsToSvgPath,
  serializeSignature,
  SIGNATURE_VIEWBOX_HEIGHT,
  SIGNATURE_VIEWBOX_WIDTH,
  SignaturePoint,
} from '../utils/signature';

interface SignaturePadProps {
  value: string;
  onChange: (serializedValue: string) => void;
  label?: string;
  signerNameLabel?: string;
  showSignerNameInput?: boolean;
  modalTitle?: string;
  emptyHint?: string;
}

function drawStrokesOnCanvas(
  canvas: HTMLCanvasElement,
  paths: string[],
  activePoints: SignaturePoint[]
) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const scaleX = canvas.width / SIGNATURE_VIEWBOX_WIDTH;
  const scaleY = canvas.height / SIGNATURE_VIEWBOX_HEIGHT;

  ctx.save();
  ctx.scale(scaleX, scaleY);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const d of paths) {
    try {
      const p2d = new Path2D(d);
      ctx.stroke(p2d);
    } catch {
      // Ignore malformed path
    }
  }

  if (activePoints.length > 0) {
    const activeD = pointsToSvgPath(activePoints);
    if (activeD) {
      ctx.stroke(new Path2D(activeD));
    }
  }

  ctx.restore();
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  value,
  onChange,
  label = 'Customer Signature (ลายเซ็นลูกค้า)',
  signerNameLabel = 'ชื่อผู้ลงนามฝั่งลูกค้า (ตัวบรรจง — ไม่บังคับ)',
  showSignerNameInput = true,
  modalTitle = 'ลงลายเซ็นลูกค้า (Customer Signature)',
  emptyHint = 'ใช้นิ้ว ปากกา หรือเมาส์เซ็นชื่อในกรอบนี้',
}) => {
  const parsed = parseSignature(value);
  const [paths, setPaths] = useState<string[]>(parsed.paths);
  const [signerName, setSignerName] = useState<string>(parsed.signerName);
  const [legacyImageUrl, setLegacyImageUrl] = useState<string | undefined>(parsed.legacyImageUrl);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const lastEmittedRef = useRef<string>(value);
  const inlineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointsRef = useRef<SignaturePoint[]>([]);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    const next = parseSignature(value);
    setPaths(next.paths);
    setSignerName(next.signerName);
    setLegacyImageUrl(next.legacyImageUrl);
  }, [value]);

  const emitUpdate = useCallback(
    (nextName: string, nextPaths: string[]) => {
      const serialized = serializeSignature(nextName, nextPaths);
      lastEmittedRef.current = serialized;
      onChange(serialized);
    },
    [onChange]
  );

  const redrawAllCanvases = useCallback(() => {
    if (inlineCanvasRef.current) {
      drawStrokesOnCanvas(inlineCanvasRef.current, paths, activePointsRef.current);
    }
    if (modalCanvasRef.current && isExpanded) {
      drawStrokesOnCanvas(modalCanvasRef.current, paths, activePointsRef.current);
    }
  }, [paths, isExpanded]);

  useEffect(() => {
    redrawAllCanvases();
  }, [redrawAllCanvases]);

  useEffect(() => {
    const target = inlineCanvasRef.current;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redrawAllCanvases());
    ro.observe(target);
    return () => ro.disconnect();
  }, [redrawAllCanvases]);

  useEffect(() => {
    if (!isExpanded) return;
    const target = modalCanvasRef.current;
    if (!target) return;
    drawStrokesOnCanvas(target, paths, activePointsRef.current);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redrawAllCanvases());
    ro.observe(target);
    return () => ro.disconnect();
  }, [isExpanded, paths, redrawAllCanvases]);

  const getCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): SignaturePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(
        SIGNATURE_VIEWBOX_WIDTH,
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * SIGNATURE_VIEWBOX_WIDTH
      )
    );
    const y = Math.max(
      0,
      Math.min(
        SIGNATURE_VIEWBOX_HEIGHT,
        ((e.clientY - rect.top) / Math.max(1, rect.height)) * SIGNATURE_VIEWBOX_HEIGHT
      )
    );
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    if (legacyImageUrl) {
      setLegacyImageUrl(undefined);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    const pt = getCanvasPoint(e);
    activePointsRef.current = [pt];
    setIsDrawing(true);
    drawStrokesOnCanvas(e.currentTarget, paths, activePointsRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const pts = activePointsRef.current;
    const last = pts[pts.length - 1];
    if (last) {
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy < 3) return;
    }
    pts.push(pt);
    drawStrokesOnCanvas(e.currentTarget, paths, pts);
  };

  const commitStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const pts = activePointsRef.current;
    activePointsRef.current = [];
    setIsDrawing(false);

    if (pts.length > 0) {
      const d = pointsToSvgPath(pts);
      if (d) {
        const nextPaths = [...paths, d];
        setPaths(nextPaths);
        emitUpdate(signerName, nextPaths);
      }
    }
  };

  const handleUndo = () => {
    if (paths.length === 0) return;
    const nextPaths = paths.slice(0, -1);
    setPaths(nextPaths);
    emitUpdate(signerName, nextPaths);
  };

  const handleClear = () => {
    activePointsRef.current = [];
    setPaths([]);
    setLegacyImageUrl(undefined);
    emitUpdate(signerName, []);
  };

  const handleSignerNameChange = (nextName: string) => {
    setSignerName(nextName);
    emitUpdate(nextName, paths);
  };

  const hasSignature = paths.length > 0 || Boolean(legacyImageUrl);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-700">{label}</label>
          <span
            className={`text-[11px] font-medium ${
              hasSignature ? 'text-emerald-700' : 'text-slate-400'
            }`}
          >
            {hasSignature ? '· เซ็นชื่อแล้ว' : '· ยังไม่ได้เซ็น'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={paths.length === 0}
            className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none rounded-lg inline-flex items-center gap-1 transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>ย้อนกลับ</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={!hasSignature}
            className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none rounded-lg inline-flex items-center gap-1 transition-colors"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>ล้างลายเซ็น</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>ขยายเซ็นเต็มจอ</span>
          </button>
        </div>
      </div>

      {/* Inline Signature Canvas */}
      <div className="relative w-full max-w-xl aspect-[420/150] bg-slate-50/60 border border-slate-300 rounded-xl overflow-hidden">
        {legacyImageUrl ? (
          <img
            src={legacyImageUrl}
            alt="Customer Signature"
            className="w-full h-full object-contain p-2 pointer-events-none"
          />
        ) : (
          <canvas
            ref={inlineCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={commitStroke}
            onPointerCancel={commitStroke}
            className="w-full h-full block touch-none select-none cursor-crosshair"
          />
        )}

        <div className="pointer-events-none absolute bottom-5 left-6 right-6 border-b border-dashed border-slate-300" />

        {!hasSignature && !isDrawing && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400">
            <PenTool className="w-4 h-4" />
            <span className="text-xs font-medium">{emptyHint}</span>
          </div>
        )}
      </div>

      {/* Optional Printed Name Underneath */}
      {showSignerNameInput && (
        <div className="max-w-xl">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            {signerNameLabel}
          </label>
          <input
            type="text"
            value={signerName}
            onChange={(e) => handleSignerNameChange(e.target.value)}
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      )}

      {/* Fullscreen Modal Signature Pad for Mobile / Tablet */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{modalTitle}</h3>
                <p className="text-xs text-slate-500">
                  เซ็นชื่อบนพื้นที่ด้านล่างแล้วกดปุ่มเสร็จสิ้น
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="relative w-full aspect-[420/150] bg-slate-50 border-2 border-slate-300 rounded-xl overflow-hidden">
                <canvas
                  ref={modalCanvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={commitStroke}
                  onPointerCancel={commitStroke}
                  className="w-full h-full block touch-none select-none cursor-crosshair"
                />
                <div className="pointer-events-none absolute bottom-7 left-8 right-8 border-b border-dashed border-slate-300" />
                {paths.length === 0 && !isDrawing && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-slate-400">
                    <PenTool className="w-5 h-5" />
                    <span className="text-sm font-medium">เซ็นลายเซ็นลูกค้าที่นี่</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={paths.length === 0}
                    className="min-h-[42px] px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span>ย้อนกลับ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={!hasSignature}
                    className="min-h-[42px] px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Eraser className="w-4 h-4" />
                    <span>ล้างลายเซ็น</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="min-h-[42px] px-5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>เสร็จสิ้น</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
