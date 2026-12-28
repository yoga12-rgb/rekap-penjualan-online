"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X, type LucideIcon } from "lucide-react";

type ToastType = "info" | "error" | "success";

type ToastItem = {
  id: number;
  m: string;
  t: ToastType;
};

type TimerMeta = {
  timerId: number | null;
  startedAt: number;
  remainingMs: number;
  paused: boolean;
};

type PushFn = (m: string, t?: ToastType) => void;

let activePushFn: PushFn | null = null;

function registerToastHandler(fn: PushFn | null) {
  activePushFn = fn;
}

export function toast(m: string, t: ToastType = "info") {
  activePushFn?.(m, t);
}

const TONE: Record<ToastType, string> = {
  error: "bg-red-600 text-white",
  success: "bg-emerald-600 text-white",
  info: "bg-slate-800 text-white",
};

const ICON_MAP: Record<ToastType, LucideIcon> = {
  error: AlertCircle,
  success: CheckCircle2,
  info: Info,
};

const DEFAULT_DURATION: Record<ToastType, number> = {
  error: 5500,
  success: 4000,
  info: 4000,
};

const MIN_RESUME_MS = 800;
const TOAST_MAX = 4;

function clearEntryTimer(timers: Map<number, TimerMeta>, id: number) {
  const meta = timers.get(id);
  if (meta && meta.timerId !== null) {
    window.clearTimeout(meta.timerId);
    meta.timerId = null;
  }
}

function scheduleEntryTimer(
  timers: Map<number, TimerMeta>,
  id: number,
  durationMs: number,
  onExpire: (expiredId: number) => void,
) {
  clearEntryTimer(timers, id);
  const meta: TimerMeta = {
    timerId: null,
    startedAt: Date.now(),
    remainingMs: durationMs,
    paused: false,
  };
  meta.timerId = window.setTimeout(() => {
    timers.delete(id);
    onExpire(id);
  }, durationMs);
  timers.set(id, meta);
}

function pauseEntryTimer(timers: Map<number, TimerMeta>, id: number) {
  const meta = timers.get(id);
  if (!meta || meta.paused) return;
  if (meta.timerId !== null) {
    window.clearTimeout(meta.timerId);
    meta.timerId = null;
  }
  const elapsed = Date.now() - meta.startedAt;
  meta.remainingMs = Math.max(MIN_RESUME_MS, meta.remainingMs - elapsed);
  meta.paused = true;
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, TimerMeta>>(new Map());

  const removeItem = useCallback((id: number) => {
    setItems((s) => s.filter((i) => i.id !== id));
  }, []);

  const resumeTimer = useCallback(
    (id: number) => {
      const timers = timersRef.current;
      const meta = timers.get(id);
      if (!meta || !meta.paused) return;
      scheduleEntryTimer(
        timers,
        id,
        Math.max(MIN_RESUME_MS, meta.remainingMs),
        removeItem,
      );
    },
    [removeItem],
  );

  const pauseTimer = useCallback((id: number) => {
    pauseEntryTimer(timersRef.current, id);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    registerToastHandler((m, t = "info") => {
      const id = Date.now() + Math.random();
      setItems((s) => {
        const next = [...s, { id, m, t }];
        if (next.length > TOAST_MAX) {
          const evicted = next.slice(0, next.length - TOAST_MAX);
          for (const e of evicted) {
            clearEntryTimer(timers, e.id);
            timers.delete(e.id);
          }
          return next.slice(next.length - TOAST_MAX);
        }
        return next;
      });
      scheduleEntryTimer(timers, id, DEFAULT_DURATION[t], removeItem);
    });
    return () => {
      registerToastHandler(null);
      for (const meta of timers.values()) {
        if (meta.timerId !== null) {
          window.clearTimeout(meta.timerId);
        }
      }
      timers.clear();
    };
  }, [removeItem]);

  function dismiss(id: number) {
    clearEntryTimer(timersRef.current, id);
    timersRef.current.delete(id);
    removeItem(id);
  }

  return (
    <div className="pointer-events-none fixed left-3 right-3 top-16 z-[100] flex flex-col gap-2 sm:left-auto sm:top-16 sm:right-4 lg:top-20 sm:max-w-sm">
      {items.map((i) => {
        const Icon = ICON_MAP[i.t];
        const isError = i.t === "error";
        return (
          <div
            key={i.id}
            role={isError ? "alert" : "status"}
            aria-live={isError ? "assertive" : "polite"}
            onMouseEnter={() => pauseTimer(i.id)}
            onMouseLeave={() => resumeTimer(i.id)}
            onFocus={() => pauseTimer(i.id)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                resumeTimer(i.id);
              }
            }}
            className={`animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition-all ${TONE[i.t]}`}
            style={{ boxShadow: "var(--shadow-popover)" }}
          >
            <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words leading-snug">{i.m}</span>
            <button
              type="button"
              className="inline-flex h-7 w-7 -mr-1.5 -mt-0.5 shrink-0 items-center justify-center rounded-lg opacity-80 transition hover:bg-white/15 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              onClick={() => dismiss(i.id)}
              aria-label="Tutup notifikasi"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
