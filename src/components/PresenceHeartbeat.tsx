"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  HEARTBEAT_INTERVAL_MS,
  shouldDispatchPresencePing,
} from "@/lib/presence";

export function PresenceHeartbeat() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const lastPingAtRef = useRef(0);

  const sendPing = useCallback(() => {
    const now = Date.now();
    const isVisible = document.visibilityState !== "hidden";
    if (
      !shouldDispatchPresencePing({
        lastPingAt: lastPingAtRef.current,
        now,
        isVisible,
      })
    ) {
      return;
    }

    lastPingAtRef.current = now;

    void fetch("/api/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: pathnameRef.current,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    pathnameRef.current = pathname;
    sendPing();
  }, [pathname, sendPing]);

  useEffect(() => {
    const onActive = () => sendPing();
    const interval = window.setInterval(sendPing, HEARTBEAT_INTERVAL_MS);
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
