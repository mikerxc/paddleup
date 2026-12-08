import { describe, expect, it } from "vitest";
import { createInitialStore, reduce } from "../engine/session.ts";
import { defaultSettings, type Player, type Store } from "../model.ts";
import { readPublishCursor } from "./publish.ts";
import { createSyncController } from "./sync-controller.ts";
import type { LiveSnapshot } from "./snapshot.ts";
import type { StorageLike } from "../storage.ts";

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  readonly keys: string[] = [];
  getItem(key: string) {
    this.keys.push(key);
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.keys.push(key);
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.keys.push(key);
    this.map.delete(key);
  }
}

function startedStore(): Store {
  const players: Player[] = Array.from({ length: 4 }, (_, index) => ({
    id: `p${index}`,
    name: `Player ${index}`,
    skill: 4.7,
    createdAt: index,
  }));
  let store: Store = {
    ...createInitialStore(),
    players,
    checkedIn: players.map((player) => player.id),
    settings: { ...defaultSettings, courts: 1, initialRounds: 1, defaultSkill: 4.7 },
  };
  store = reduce(store, { type: "start-session" }, 10).store;
  return store;
}

function scored(store: Store, delta: number): Store {
  const match = store.active?.rounds[0]?.matches[0];
  if (!match) throw new Error("expected a match");
  return reduce(store, { type: "nudge-score", matchId: match.id, side: "A", delta }, 11).store;
}

describe("sync controller", () => {
  it("writes the latest sanitized snapshot and remembers the cursor on its own key", async () => {
    const memory = new MemoryStorage();
    const writes: LiveSnapshot[] = [];
    const controller = createSyncController({
      ownerUid: async () => "uid-1",
      write: async (snapshot) => {
        writes.push(snapshot);
      },
      storage: memory,
      now: () => 1000,
      debounceMs: 10_000,
    });
    const store = startedStore();
    const latest = scored(store, 3);
    controller.notify(scored(store, 1));
    controller.notify(latest);
    expect(writes).toHaveLength(0);
    await controller.flush();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.current?.matches[0]?.scoreA).toBe(3);
    expect(JSON.stringify(writes[0])).not.toContain("4.7");
    expect(JSON.stringify(writes[0])).not.toContain("skill");
    const cursor = readPublishCursor(memory);
    expect(cursor?.sessionId).toBe(store.active?.id);
    expect(cursor?.status).toBe("live");
    expect(memory.keys.every((key) => key.startsWith("paddleup-live-"))).toBe(true);
    expect(memory.map.has("paddle-up-v1")).toBe(false);
    controller.notify(latest);
    await controller.flush();
    expect(writes).toHaveLength(1);
  });

  it("retries a dropped write, then marks the session ended once", async () => {
    const memory = new MemoryStorage();
    const writes: LiveSnapshot[] = [];
    let online = false;
    const controller = createSyncController({
      ownerUid: async () => "uid-1",
      write: async (snapshot) => {
        if (!online) throw new Error("offline");
        writes.push(snapshot);
      },
      sleep: async () => {
        online = true;
      },
      storage: memory,
      now: () => 1000,
      debounceMs: 10_000,
    });
    const store = startedStore();
    controller.notify(store);
    await controller.flush();
    expect(writes).toHaveLength(1);
    expect(controller.status()).toBe("live");
    const ended = reduce(store, { type: "end-session" }, 20).store;
    controller.notify(ended);
    await controller.flush();
    expect(writes.map((snapshot) => snapshot.status)).toEqual(["live", "ended"]);
    expect(writes[1]?.current).toBeNull();
    controller.notify(ended);
    await controller.flush();
    expect(writes).toHaveLength(2);
    expect(readPublishCursor(memory)?.status).toBe("ended");
  });

  it("ends the previous link and then publishes the new session", async () => {
    const writes: LiveSnapshot[] = [];
    const controller = createSyncController({
      ownerUid: async () => "uid-1",
      write: async (snapshot) => {
        writes.push(snapshot);
      },
      now: () => 1000,
      debounceMs: 10_000,
    });
    const first = startedStore();
    controller.notify(first);
    await controller.flush();
    const second = startedStore();
    controller.notify(second);
    await controller.flush();
    expect(writes.map((snapshot) => snapshot.status)).toEqual(["live", "ended", "live"]);
    expect(writes[1]?.sessionId).toBe(first.active?.id);
    expect(writes[2]?.sessionId).toBe(second.active?.id);
    expect(writes[0]?.sessionId).not.toBe(writes[2]?.sessionId);
  });

  it("stops retrying when the database rejects the writer", async () => {
    let attempts = 0;
    const controller = createSyncController({
      ownerUid: async () => "uid-1",
      write: async () => {
        attempts += 1;
        throw Object.assign(new Error("denied"), { code: "PERMISSION_DENIED" });
      },
      sleep: async () => {
        throw new Error("should not retry a permission error");
      },
      debounceMs: 10_000,
    });
    controller.notify(startedStore());
    await controller.flush();
    expect(attempts).toBe(1);
    expect(controller.status()).toBe("error");
    await controller.flush();
    expect(attempts).toBe(1);
  });

  it("marks the session ended after a reload when the last acked cursor was live", async () => {
    const memory = new MemoryStorage();
    const first = createSyncController({
      ownerUid: async () => "uid-1",
      write: async () => undefined,
      storage: memory,
      now: () => 1000,
      debounceMs: 10_000,
    });
    const store = startedStore();
    first.notify(store);
    await first.flush();
    first.stop();
    const writes: LiveSnapshot[] = [];
    const second = createSyncController({
      ownerUid: async () => "uid-1",
      write: async (snapshot) => {
        writes.push(snapshot);
      },
      storage: memory,
      now: () => 2000,
      debounceMs: 10_000,
    });
    second.notify(reduce(store, { type: "end-session" }, 30).store);
    await second.flush();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.status).toBe("ended");
    expect(writes[0]?.sessionId).toBe(store.active?.id);
    expect(JSON.stringify(writes[0])).not.toContain("4.7");
  });

  it("does not upload a phone that has no session", async () => {
    const writes: LiveSnapshot[] = [];
    const controller = createSyncController({
      ownerUid: async () => "uid-1",
      write: async (snapshot) => {
        writes.push(snapshot);
      },
      debounceMs: 10_000,
    });
    controller.notify(createInitialStore());
    await controller.flush();
    expect(writes).toHaveLength(0);
    expect(controller.status()).toBe("idle");
  });
});
