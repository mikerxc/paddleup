import type { StorageLike } from "../storage.ts";
import type { Store } from "../model.ts";
import { buildEndedSnapshot, buildLiveSnapshot, snapshotFingerprint, type LiveSnapshot } from "./snapshot.ts";

/** Remembers which session this phone has published, so a later launch can mark it ended. */
export interface PublishCursor {
  sessionId: string;
  status: "live" | "ended";
  title: string;
  courts: number;
  pointsToWin: number;
  winBy: number;
}

export const PUBLISH_CURSOR_KEY = "paddleup-live-publish-cursor";

export interface PublishPlan {
  snapshot: LiveSnapshot;
  fingerprint: string;
}

export function cursorFromSnapshot(snapshot: LiveSnapshot): PublishCursor {
  return {
    sessionId: snapshot.sessionId,
    status: snapshot.status,
    title: snapshot.title,
    courts: snapshot.courts,
    pointsToWin: snapshot.pointsToWin,
    winBy: snapshot.winBy,
  };
}

export function readPublishCursor(storage: StorageLike | null): PublishCursor | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PUBLISH_CURSOR_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PublishCursor>;
    if (typeof value.sessionId !== "string" || (value.status !== "live" && value.status !== "ended")) return null;
    return {
      sessionId: value.sessionId,
      status: value.status,
      title: typeof value.title === "string" ? value.title : "Open play",
      courts: typeof value.courts === "number" ? value.courts : 0,
      pointsToWin: typeof value.pointsToWin === "number" ? value.pointsToWin : 0,
      winBy: typeof value.winBy === "number" ? value.winBy : 0,
    };
  } catch {
    return null;
  }
}

export function writePublishCursor(storage: StorageLike | null, cursor: PublishCursor): void {
  if (!storage) return;
  try {
    storage.setItem(PUBLISH_CURSOR_KEY, JSON.stringify(cursor));
  } catch {
    // The live link can still update during this visit.
  }
}

function endedFrom(cursor: PublishCursor, store: Store, ownerUid: string, now: number): LiveSnapshot {
  const past = store.past.find((session) => session.id === cursor.sessionId);
  return buildEndedSnapshot(cursor.sessionId, ownerUid, now, {
    title: past?.title ?? cursor.title,
    courts: past?.rules.courts ?? cursor.courts,
    pointsToWin: past?.rules.pointsToWin ?? cursor.pointsToWin,
    winBy: past?.rules.winBy ?? cursor.winBy,
  });
}

/**
 * What to upload next. A new session id first closes the previous live link,
 * then the caller asks again and publishes the new session.
 */
export function planPublish(cursor: PublishCursor | null, store: Store, ownerUid: string, now: number): PublishPlan | null {
  if (store.active && cursor && cursor.status === "live" && cursor.sessionId !== store.active.id) {
    const snapshot = endedFrom(cursor, store, ownerUid, now);
    return { snapshot, fingerprint: snapshotFingerprint(snapshot) };
  }
  if (store.active) {
    const snapshot = buildLiveSnapshot(store.active, store.players, ownerUid, now);
    return { snapshot, fingerprint: snapshotFingerprint(snapshot) };
  }
  if (cursor && cursor.status === "live") {
    const snapshot = endedFrom(cursor, store, ownerUid, now);
    return { snapshot, fingerprint: snapshotFingerprint(snapshot) };
  }
  return null;
}
