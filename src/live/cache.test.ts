import { describe, expect, it } from "vitest";
import type { StorageLike } from "../storage.ts";
import { clearCachedLive, liveViewCacheKey, readCachedLive, writeCachedLive, LIVE_VIEW_PREFIX } from "./cache.ts";
import type { LiveSnapshot } from "./snapshot.ts";

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

const snapshot: LiveSnapshot = {
  sessionId: "s1",
  ownerUid: "op",
  title: "Open play",
  status: "live",
  updatedAt: 4,
  courts: 1,
  pointsToWin: 11,
  winBy: 2,
  current: null,
  upcoming: [],
};

describe("player lineup cache", () => {
  it("uses a paddleup-live key and does not touch the production key", () => {
    const memory = new MemoryStorage();
    memory.setItem("paddle-up-v1", "production");
    writeCachedLive("s1", snapshot, memory);
    expect(liveViewCacheKey("s1").startsWith(LIVE_VIEW_PREFIX)).toBe(true);
    expect(memory.map.has("paddle-up-v1")).toBe(true);
    expect(memory.getItem("paddle-up-v1")).toBe("production");
    expect(readCachedLive("s1", memory)?.title).toBe("Open play");
    clearCachedLive("s1", memory);
    expect(readCachedLive("s1", memory)).toBeNull();
    expect(memory.getItem("paddle-up-v1")).toBe("production");
  });

  it("ignores a corrupt cache and refuses to store an ended snapshot", () => {
    const memory = new MemoryStorage();
    memory.setItem(liveViewCacheKey("s1"), "{");
    expect(readCachedLive("s1", memory)).toBeNull();
    writeCachedLive("s1", { ...snapshot, status: "ended" }, memory);
    expect(memory.getItem(liveViewCacheKey("s1"))).toBe("{");
  });
});
