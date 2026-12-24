import { describe, expect, it } from "vitest";
import {
  classifyPresenceStatus,
  HEARTBEAT_CLIENT_MIN_INTERVAL_MS,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_SERVER_MIN_INTERVAL_MS,
  ONLINE_THRESHOLD_MINUTES,
  ONLINE_THRESHOLD_MS,
  RECENT_THRESHOLD_MS,
  shouldDispatchPresencePing,
} from "./presence";

describe("presence helpers", () => {
  it("keeps heartbeat and threshold constants consistent", () => {
    expect(HEARTBEAT_INTERVAL_MS).toBe(180_000);
    expect(HEARTBEAT_CLIENT_MIN_INTERVAL_MS).toBe(120_000);
    expect(HEARTBEAT_SERVER_MIN_INTERVAL_MS).toBe(60_000);
    expect(ONLINE_THRESHOLD_MINUTES).toBe(5);
    expect(ONLINE_THRESHOLD_MS).toBe(300_000);
    expect(RECENT_THRESHOLD_MS).toBe(900_000);
    expect(ONLINE_THRESHOLD_MS).toBeGreaterThan(HEARTBEAT_INTERVAL_MS);
  });

  it("shouldDispatchPresencePing respects visibility and minimum interval", () => {
    expect(
      shouldDispatchPresencePing({
        lastPingAt: 0,
        now: 1_000_000,
        isVisible: false,
      }),
    ).toBe(false);

    expect(
      shouldDispatchPresencePing({
        lastPingAt: 0,
        now: 1_000_000,
        isVisible: true,
      }),
    ).toBe(true);

    expect(
      shouldDispatchPresencePing({
        lastPingAt: 1_000_000,
        now: 1_000_000 + HEARTBEAT_CLIENT_MIN_INTERVAL_MS - 1,
        isVisible: true,
      }),
    ).toBe(false);

    expect(
      shouldDispatchPresencePing({
        lastPingAt: 1_000_000,
        now: 1_000_000 + HEARTBEAT_CLIENT_MIN_INTERVAL_MS,
        isVisible: true,
      }),
    ).toBe(true);
  });

  it("classifyPresenceStatus maps lastSeenAt into online, recent, and offline", () => {
    const now = Date.parse("2026-12-24T16:00:00Z");

    expect(classifyPresenceStatus(null, now)).toBe("offline");
    expect(classifyPresenceStatus("", now)).toBe("offline");
    expect(classifyPresenceStatus("invalid-date", now)).toBe("offline");

    expect(
      classifyPresenceStatus(new Date(now - ONLINE_THRESHOLD_MS).toISOString(), now),
    ).toBe("online");
    expect(
      classifyPresenceStatus(new Date(now - ONLINE_THRESHOLD_MS - 1).toISOString(), now),
    ).toBe("recent");
    expect(
      classifyPresenceStatus(new Date(now - RECENT_THRESHOLD_MS).toISOString(), now),
    ).toBe("recent");
    expect(
      classifyPresenceStatus(new Date(now - RECENT_THRESHOLD_MS - 1).toISOString(), now),
    ).toBe("offline");
  });
});
