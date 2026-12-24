export const HEARTBEAT_INTERVAL_MS = 3 * 60 * 1000;
export const HEARTBEAT_CLIENT_MIN_INTERVAL_MS = 2 * 60 * 1000;
export const HEARTBEAT_SERVER_MIN_INTERVAL_MS = 60 * 1000;

export const ONLINE_THRESHOLD_MINUTES = 5;
export const ONLINE_THRESHOLD_MS = ONLINE_THRESHOLD_MINUTES * 60 * 1000;
export const RECENT_THRESHOLD_MS = 15 * 60 * 1000;

export type PresenceStatusKind = "online" | "recent" | "offline";

export function shouldDispatchPresencePing({
  lastPingAt,
  now,
  isVisible,
}: {
  lastPingAt: number;
  now: number;
  isVisible: boolean;
}): boolean {
  if (!isVisible) return false;
  if (lastPingAt <= 0) return true;
  return now - lastPingAt >= HEARTBEAT_CLIENT_MIN_INTERVAL_MS;
}

export function classifyPresenceStatus(
  lastSeenAt: string | null | undefined,
  now = Date.now(),
): PresenceStatusKind {
  if (!lastSeenAt) return "offline";
  const timestamp = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(timestamp)) return "offline";
  const age = now - timestamp;
  if (age <= ONLINE_THRESHOLD_MS) return "online";
  if (age <= RECENT_THRESHOLD_MS) return "recent";
  return "offline";
}
