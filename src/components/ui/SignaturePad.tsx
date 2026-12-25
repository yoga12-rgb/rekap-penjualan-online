/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine, RotateCcw, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Point = { x: number; y: number };
type Stroke = Point[];

const INK_COLOR = "#0f172a";
const LINE_WIDTH = 2.6;

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.length === 0) return;
  ctx.strokeStyle = INK_COLOR;
  ctx.fillStyle = INK_COLOR;
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (stroke.length === 1) {
    const p = stroke[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, LINE_WIDTH / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(stroke[0].x, stroke[0].y);
  for (let i = 1; i < stroke.length - 1; i++) {
    const curr = stroke[i];
    const next = stroke[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  const last = stroke[stroke.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export function SignaturePad({
  id,
  label,
  required = false,
  disabled = false,
  initialPreview = null,
  helperText,
  heightClassName = "h-44 sm:h-48",
  onChange,
}: {
  id?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  initialPreview?: string | null;
  helperText?: string;
  heightClassName?: string;
  onChange: (dataUrl: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const logicalSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const drawingRef = useRef(false);

  const [showPreview, setShowPreview] = useState(Boolean(initialPreview));
  const [strokeCount, setStrokeCount] = useState(0);

  useEffect(() => {
    setShowPreview(Boolean(initialPreview));
    if (initialPreview) {
      strokesRef.current = [];
      setStrokeCount(0);
    }
  }, [initialPreview]);

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { w, h } = logicalSizeRef.current;
    ctx.clearRect(0, 0, w, h);
    for (const stroke of strokesRef.current) {
      drawStroke(ctx, stroke);
    }
    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current);
    }
  }, []);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const prev = logicalSizeRef.current;
    if (prev.w === width && prev.h === height && canvas.width > 0) return;

    // Skala ulang goresan yang sudah ada jika ukuran berubah.
    if (prev.w > 0 && prev.h > 0 && strokesRef.current.length > 0) {
      const sx = width / prev.w;
      const sy = height / prev.h;
      strokesRef.current = strokesRef.current.map((stroke) =>
        stroke.map((pt) => ({ x: pt.x * sx, y: pt.y * sy })),
      );
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    logicalSizeRef.current = { w: width, h: height };

    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    redrawAll();
  }, [redrawAll]);

  useEffect(() => {
    if (showPreview) return;
    syncCanvasSize();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", syncCanvasSize);
      return () => window.removeEventListener("resize", syncCanvasSize);
    }
    const observer = new ResizeObserver(() => syncCanvasSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [showPreview, syncCanvasSize]);

  const emitSignature = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || strokesRef.current.length === 0) {
      onChange(null);
      return;
    }
    try {
      const dataUrl = canvas.toDataURL("image/png");
      onChange(dataUrl);
    } catch {
      onChange(null);
    }
  }, [onChange]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || showPreview) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Abaikan jika browser menolak pointer capture
    }
    drawingRef.current = true;
    const pt = getPoint(e);
    activeStrokeRef.current = [pt];
    redrawAll();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getPoint(e);
    const current = activeStrokeRef.current;
    const prev = current[current.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    current.push(pt);
    redrawAll();
  }

  function finishStroke() {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    strokesRef.current.push(activeStrokeRef.current);
    activeStrokeRef.current = null;
    setStrokeCount(strokesRef.current.length);
    redrawAll();
    emitSignature();
  }

  function handleUndo() {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redrawAll();
    emitSignature();
  }

  function handleClear() {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    redrawAll();
    onChange(null);
  }

  function handleRedrawFromPreview() {
    setShowPreview(false);
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    onChange(null);
  }

  return (
    <div className="space-y-2">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={id} className="label flex items-center gap-1.5">
            <PenLine size={14} aria-hidden />
            <span>
              {label}
              {required && <span className="ml-0.5 text-red-600 dark:text-red-400">*</span>}
            </span>
          </label>
          {showPreview ? (
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              disabled={disabled}
              onClick={handleRedrawFromPreview}
            >
              <RotateCcw size={13} />
              Tanda Tangan Ulang
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                disabled={disabled || strokeCount === 0}
                onClick={handleUndo}
              >
                <Undo2 size={13} />
                Undo
              </button>
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                disabled={disabled || strokeCount === 0}
                onClick={handleClear}
              >
                <Eraser size={13} />
                Hapus
              </button>
            </div>
          )}
        </div>
      )}

      {showPreview && initialPreview ? (
        <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-3 text-center">
          <img
            src={initialPreview}
            alt={label ?? "Preview tanda tangan"}
            className={cn("mx-auto w-auto max-w-full object-contain", heightClassName)}
          />
          {!label && (
            <div className="mt-2">
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                disabled={disabled}
                onClick={handleRedrawFromPreview}
              >
                <RotateCcw size={13} />
                Tanda Tangan Ulang
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={containerRef}
          className={cn(
            "relative w-full overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-white transition",
            heightClassName,
            disabled && "opacity-60 pointer-events-none",
          )}
        >
          {/* Garis bantu tanda tangan di kertas putih */}
          <div
            className="pointer-events-none absolute bottom-8 left-6 right-6 border-b border-slate-300/80"
            aria-hidden
          />
          {strokeCount === 0 && (
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-xs sm:text-sm text-slate-600 select-none"
              aria-hidden
            >
              Goreskan tanda tangan di kotak ini (jari / mouse / stylus)
            </div>
          )}
          <canvas
            id={id}
            ref={canvasRef}
            className="relative z-10 block h-full w-full cursor-crosshair select-none"
            style={{ touchAction: "none" }}
            aria-label={label ?? "Area tanda tangan"}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={finishStroke}
          />
        </div>
      )}

      {helperText && (
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          {helperText}
        </p>
      )}
    </div>
  );
}
