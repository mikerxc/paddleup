import type { StorageLike } from "../storage.ts";
import { parseLiveSnapshot, type LiveSnapshot } from "./snapshot.ts";

/** Player-view cache. Separate from the operator store and from the production app. */
export const LIVE_VIEW_PREFIX = "paddleup-live-view:";

export function liveViewCacheKey(sessionId: string): string {
  return `${LIVE_VIEW_PREFIX}${sessionId}`;
}

export function readCachedLive(sessionId: string, storage: StorageLike | null): LiveSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(liveViewCacheKey(sessionId));
    if (!raw) return null;
    const snapshot = parseLiveSnapshot(JSON.parse(raw) as unknown);
    if (!snapshot || snapshot.sessionId !== sessionId || snapshot.status !== "live") return null;
    return snapshot;
  } catch {
    return null;
  }
}

export function writeCachedLive(sessionId: string, snapshot: LiveSnapshot, storage: StorageLike | null): void {
  if (!storage || snapshot.status !== "live" || snapshot.sessionId !== sessionId) return;
  try {
    storage.setItem(liveViewCacheKey(sessionId), JSON.stringify(snapshot));
  } catch {
    // The screen still shows the last in-memory lineup.
  }
}

export function clearCachedLive(sessionId: string, storage: StorageLike | null): void {
  if (!storage) return;
  const key = liveViewCacheKey(sessionId);
  try {
    if (storage.removeItem) storage.removeItem(key);
    else storage.setItem(key, "");
  } catch {
    // A stale cache entry is ignored once the server says the session is gone.
  }
}
