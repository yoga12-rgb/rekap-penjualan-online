"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const HEARTBEAT_INTERVAL_MS = 60_000;
const CLIENT_MIN_INTERVAL_MS = 30_000;
const PATH_CHANGE_THROTTLE_MS = 3_000;

export function PresenceHeartbeat() {
  const pathname = usePathname();
  const lastPingAtRef = useRef(0);
  const lastPathRef = useRef<string | null>(null);

  const sendPing = useCallback(
    (forcePathChange = false) => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      const elapsed = now - lastPingAtRef.current;

      if (forcePathChange) {
        if (elapsed < PATH_CHANGE_THROTTLE_MS) return;
      } else if (elapsed < CLIENT_MIN_INTERVAL_MS) {
        return;
      }

      lastPingAtRef.current = now;
      lastPathRef.current = pathname;

      void fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: pathname,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        keepalive: true,
      }).catch(() => undefined);
    },
    [pathname],
  );

  useEffect(() => {
    const pathChanged = lastPathRef.current !== null && lastPathRef.current !== pathname;
    sendPing(pathChanged);
  }, [pathname, sendPing]);

  useEffect(() => {
    const onActive = () => sendPing(false);
    const interval = window.setInterval(() => sendPing(false), HEARTBEAT_INTERVAL_MS);
    window.addEventListener("focus", onActive);
    document.addEventListener("visibilitychange", onActive);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onActive);
      document.removeEventListener("visibilitychange", onActive);
    };
  }, [sendPing]);

  return null;
}
