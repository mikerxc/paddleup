import { describe, expect, it } from "vitest";
import { createInitialStore, reduce } from "../engine/session.ts";
import { defaultSettings, type Player, type Store } from "../model.ts";
import { planPublish, PUBLISH_CURSOR_KEY, type PublishCursor } from "./publish.ts";
import { parseLiveSnapshot, snapshotFingerprint } from "./snapshot.ts";

function roster(): Player[] {
  const playing = Array.from({ length: 6 }, (_, index) => ({
    id: `p${index}`,
    name: `Player ${index}`,
    skill: 3.5,
    createdAt: index,
  }));
  return [...playing, { id: "secret", name: "Secret Sam", skill: 5.4, createdAt: 9 }];
}

function startedStore(): Store {
  const players = roster();
  let store: Store = {
    ...createInitialStore(),
    players,
    checkedIn: players.filter((player) => player.id !== "secret").map((player) => player.id),
    settings: { ...defaultSettings, courts: 1, initialRounds: 2, defaultSkill: 4.7, hostSkills: true },
    skillLog: [{ at: 1, playerId: "p0", before: 3.5, after: 4.7, source: "manual" }],
  };
  store = reduce(store, { type: "start-session" }, 80).store;
  store = {
    ...store,
    players: store.players.map((player) => (player.id === "p0" ? { ...player, skill: 4.7 } : player)),
    settings: { ...store.settings, defaultSkill: 4.7, hostSkills: true },
  };
  const match = store.active?.rounds[0]?.matches[0];
  if (!match) throw new Error("expected a match");
  store = reduce(store, { type: "nudge-score", matchId: match.id, side: "A", delta: 1 }, 81).store;
  return store;
}

const allowedKeys = new Set([
  "sessionId",
  "ownerUid",
  "title",
  "status",
  "updatedAt",
  "courts",
  "pointsToWin",
  "winBy",
  "current",
  "upcoming",
  "number",
  "matches",
  "sitting",
  "court",
  "teamA",
  "teamB",
  "scoreA",
  "scoreB",
]);

function keysOf(value: unknown, found: string[] = []): string[] {
  if (!value || typeof value !== "object") return found;
  if (Array.isArray(value)) {
    for (const child of value) keysOf(child, found);
    return found;
  }
  for (const [key, child] of Object.entries(value)) {
    found.push(key);
    keysOf(child, found);
  }
  return found;
}

describe("live snapshot", () => {
  it("publishes names, courts, scores, and the next lineup without ratings", () => {
    const store = startedStore();
    const plan = planPublish(null, store, "operator-1", 500);
    expect(plan).not.toBeNull();
    if (!plan) return;
    const body = JSON.stringify(plan.snapshot);
    expect(plan.snapshot.status).toBe("live");
    expect(plan.snapshot.ownerUid).toBe("operator-1");
    expect(plan.snapshot.sessionId).toBe(store.active?.id);
    expect(plan.snapshot.current?.matches[0]?.scoreA).toBe(1);
    expect(plan.snapshot.current?.matches[0]?.teamA.join(" ")).toMatch(/Player/);
    expect(plan.snapshot.current?.sitting.length).toBeGreaterThan(0);
    expect(plan.snapshot.upcoming.length).toBeGreaterThan(0);
    expect(plan.snapshot.upcoming[0]?.matches.length).toBeGreaterThan(0);
    expect(body).not.toContain("4.7");
    expect(body).not.toContain("5.4");
    expect(body).not.toContain("Secret Sam");
    expect(body).not.toContain("skill");
    expect(body).not.toContain("manual");
    for (const key of keysOf(plan.snapshot)) expect(allowedKeys.has(key)).toBe(true);
  });

  it("drops skill and other private fields if they are present on a downloaded value", () => {
    const store = startedStore();
    const plan = planPublish(null, store, "operator-1", 500);
    if (!plan) throw new Error("expected a plan");
    const dirty = {
      ...plan.snapshot,
      skill: 4.7,
      skillLog: [{ after: 4.7 }],
      settings: { defaultSkill: 4.7 },
      undo: [{ skill: 4.7 }],
      salt: 4.7,
      current: plan.snapshot.current && {
        ...plan.snapshot.current,
        skill: 4.7,
      },
    };
    const parsed = parseLiveSnapshot(dirty);
    expect(parsed).not.toBeNull();
    const body = JSON.stringify(parsed);
    expect(body).not.toContain("4.7");
    expect(body).not.toContain("skill");
    expect(parsed).not.toHaveProperty("skill");
  });

  it("accepts a database value that omitted an empty upcoming list", () => {
    const value = {
      sessionId: "s1",
      ownerUid: "u1",
      title: "Open play",
      status: "live",
      updatedAt: 5,
      courts: 2,
      pointsToWin: 11,
      winBy: 2,
      current: null,
    };
    const parsed = parseLiveSnapshot(value);
    expect(parsed?.upcoming).toEqual([]);
    expect(parsed?.current).toBeNull();
  });

  it("marks the previous link ended, and does not upload when nothing is live", () => {
    const store = startedStore();
    const live = planPublish(null, store, "operator-1", 500);
    if (!live) throw new Error("expected a live plan");
    const cursor: PublishCursor = {
      sessionId: live.snapshot.sessionId,
      status: "live",
      title: live.snapshot.title,
      courts: live.snapshot.courts,
      pointsToWin: live.snapshot.pointsToWin,
      winBy: live.snapshot.winBy,
    };
    const endedStore = reduce(store, { type: "end-session" }, 90).store;
    const ended = planPublish(cursor, endedStore, "operator-1", 900);
    expect(ended?.snapshot.status).toBe("ended");
    expect(ended?.snapshot.current).toBeNull();
    expect(ended?.snapshot.upcoming).toEqual([]);
    expect(JSON.stringify(ended?.snapshot)).not.toContain("4.7");
    expect(planPublish({ ...cursor, status: "ended" }, endedStore, "operator-1", 901)).toBeNull();
    expect(planPublish(null, createInitialStore(), "operator-1", 1)).toBeNull();
    expect(PUBLISH_CURSOR_KEY.startsWith("paddleup-live-")).toBe(true);
    expect(PUBLISH_CURSOR_KEY).not.toBe("paddle-up-v1");
  });

  it("closes the old link before publishing a different session", () => {
    const first = startedStore();
    const live = planPublish(null, first, "operator-1", 500);
    if (!live || !first.active) throw new Error("expected a session");
    const cursor: PublishCursor = {
      sessionId: first.active.id,
      status: "live",
      title: live.snapshot.title,
      courts: 1,
      pointsToWin: 11,
      winBy: 2,
    };
    const second = startedStore();
    const closing = planPublish(cursor, second, "operator-1", 600);
    expect(closing?.snapshot.status).toBe("ended");
    expect(closing?.snapshot.sessionId).toBe(first.active.id);
    expect(snapshotFingerprint(live.snapshot)).not.toBe(snapshotFingerprint(closing!.snapshot));
  });

  it("ignores updatedAt when deciding the lineup changed", () => {
    const store = startedStore();
    const first = planPublish(null, store, "operator-1", 500);
    const second = planPublish(null, store, "operator-1", 900);
    if (!first || !second) throw new Error("expected plans");
    expect(snapshotFingerprint(first.snapshot)).toBe(snapshotFingerprint(second.snapshot));
    expect(first.snapshot.updatedAt).not.toBe(second.snapshot.updatedAt);
  });
});

describe("snapshot type guard", () => {
  it("rejects junk", () => {
    expect(parseLiveSnapshot(null)).toBeNull();
    expect(parseLiveSnapshot({ status: "live" })).toBeNull();
    expect(parseLiveSnapshot({ sessionId: "s", ownerUid: "u", title: "t", status: "nope", updatedAt: 1, courts: 1, pointsToWin: 11, winBy: 2 })).toBeNull();
  });
});
