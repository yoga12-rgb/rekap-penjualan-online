"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { shouldStartNavProgress, subscribeNavStart } from "@/lib/navProgress";

const SAFETY_TIMEOUT_MS = 10_000;

/**
 * Top progress bar yang mulai berjalan tepat saat link/navigasi ditekan (0 ms)
 * dan selesai begitu route tujuan tiba agar navigasi pertama terasa responsif.
 */
export function NavProgress() {
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  const hasMountedRef = useRef(false);
  const activeRef = useRef(false);
  const t1Ref = useRef<number | null>(null);
  const t2Ref = useRef<number | null>(null);
  const fadeRef = useRef<number | null>(null);
  const resetRef = useRef<number | null>(null);
  const safetyRef = useRef<number | null>(null);
  const trickleIntervalRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  const clearTimers = useCallback(() => {
    if (t1Ref.current !== null) {
      window.clearTimeout(t1Ref.current);
      t1Ref.current = null;
    }
    if (t2Ref.current !== null) {
      window.clearTimeout(t2Ref.current);
      t2Ref.current = null;
    }
    if (fadeRef.current !== null) {
      window.clearTimeout(fadeRef.current);
      fadeRef.current = null;
    }
    if (resetRef.current !== null) {
      window.clearTimeout(resetRef.current);
      resetRef.current = null;
    }
    if (safetyRef.current !== null) {
      window.clearTimeout(safetyRef.current);
      safetyRef.current = null;
    }
    if (trickleIntervalRef.current !== null) {
      window.clearInterval(trickleIntervalRef.current);
      trickleIntervalRef.current = null;
    }
  }, []);

  const finishNavigation = useCallback(() => {
    clearTimers();
    activeRef.current = false;
    setVisible(true);
    setProgress(100);
    fadeRef.current = window.setTimeout(() => {
      fadeRef.current = null;
      setVisible(false);
    }, 150);
    resetRef.current = window.setTimeout(() => {
      resetRef.current = null;
      setProgress(0);
    }, 300);
  }, [clearTimers]);

  const startNavigation = useCallback(() => {
    if (activeRef.current) return;
    clearTimers();
    activeRef.current = true;
    setVisible(true);
    setProgress(18);
    t1Ref.current = window.setTimeout(() => {
      t1Ref.current = null;
      setProgress((p) => Math.max(p, 42));
    }, 60);
    t2Ref.current = window.setTimeout(() => {
      t2Ref.current = null;
      setProgress((p) => Math.max(p, 65));
    }, 180);
    trickleIntervalRef.current = window.setInterval(() => {
      setProgress((p) => Math.min(88, p + (88 - p) * 0.22));
    }, 250);
    safetyRef.current = window.setTimeout(() => {
      finishNavigation();
    }, SAFETY_TIMEOUT_MS);
  }, [clearTimers, finishNavigation]);

  useEffect(() => {
    function handleDocumentClick(e: MouseEvent) {
      const anchor =
        e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (
        shouldStartNavProgress({
          href: anchor.getAttribute("href"),
          currentUrl: window.location.href,
          defaultPrevented: e.defaultPrevented,
          button: e.button,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          target: anchor.getAttribute("target"),
          hasDownload: anchor.hasAttribute("download"),
        })
      ) {
        startNavigation();
      }
    }

    document.addEventListener("click", handleDocumentClick, true);
    const unsubscribe = subscribeNavStart(() => {
      startNavigation();
    });

    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
      unsubscribe();
      clearTimers();
    };
  }, [clearTimers, startNavigation]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (activeRef.current) {
      finishNavigation();
      return;
    }
    clearTimers();
    setVisible(true);
    setProgress(35);
    t1Ref.current = window.setTimeout(() => {
      t1Ref.current = null;
      setProgress(100);
      fadeRef.current = window.setTimeout(() => {
        fadeRef.current = null;
        setVisible(false);
      }, 120);
      resetRef.current = window.setTimeout(() => {
        resetRef.current = null;
        setProgress(0);
      }, 270);
    }, 50);
  }, [pathname, search, clearTimers, finishNavigation]);

  return (
    <div
      aria-hidden="true"
      className="fixed left-0 top-0 z-[60] h-0.5 bg-red-600 transition-all duration-150 pointer-events-none"
      style={{
        width: `${progress}%`,
        opacity: visible ? 1 : 0,
        boxShadow: "0 0 8px rgba(220,38,38,.6)",
      }}
    />
  );
}
