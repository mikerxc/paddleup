import type { Store } from "../model.ts";
import type { StorageLike } from "../storage.ts";
import {
  cursorFromSnapshot,
  planPublish,
  readPublishCursor,
  writePublishCursor,
  type PublishCursor,
} from "./publish.ts";
import { isSafeSessionId } from "./route.ts";
import type { LiveSnapshot } from "./snapshot.ts";

export type SyncStatus = "idle" | "saving" | "live" | "offline" | "error";

const DEFAULT_DEBOUNCE_MS = 200;
const DEFAULT_RETRY_MS = 1500;

function isPermissionError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  const code = String((error as { code: unknown }).code);
  return code === "PERMISSION_DENIED" || code === "permission-denied";
}

export interface SyncController {
  notify: (store: Store) => void;
  flush: () => Promise<void>;
  stop: () => void;
  status: () => SyncStatus;
  subscribe: (listener: (status: SyncStatus) => void) => () => void;
}

/**
 * Debounces operator edits and uploads the latest public snapshot.
 * A failed write is retried with the newest store. Last successful write wins.
 */
export function createSyncController(options: {
  ownerUid: () => Promise<string>;
  write: (snapshot: LiveSnapshot) => Promise<void>;
  storage?: StorageLike | null;
  now?: () => number;
  debounceMs?: number;
  retryMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): SyncController {
  const now = options.now ?? (() => Date.now());
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const retryMs = options.retryMs ?? DEFAULT_RETRY_MS;
  const storage = options.storage === undefined ? null : options.storage;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const sleep =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          resolve();
        }, ms);
      }));

  let cursor: PublishCursor | null = readPublishCursor(storage);
  let latest: Store | null = null;
  let dirty = false;
  let hold = false;
  let working = false;
  let stopped = false;
  let status: SyncStatus = "idle";
  let ackedFingerprint: string | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<(status: SyncStatus) => void>();

  const setStatus = (next: SyncStatus) => {
    status = next;
    for (const listener of listeners) listener(status);
  };

  async function loop(): Promise<void> {
    if (working || stopped || hold) return;
    working = true;
    try {
      while (!stopped && !hold) {
        if (!latest || !dirty) return;
        dirty = false;
        const store = latest;
        let uid: string;
        try {
          uid = await options.ownerUid();
        } catch {
          dirty = true;
          setStatus("offline");
          await sleep(retryMs);
          continue;
        }
        if (stopped || hold) return;
        const current = latest ?? store;
        const plan = planPublish(cursor, current, uid, now());
        if (!plan) {
          setStatus("idle");
          if (dirty) continue;
          return;
        }
        if (!isSafeSessionId(plan.snapshot.sessionId)) {
          setStatus("error");
          hold = true;
          return;
        }
        if (plan.fingerprint === ackedFingerprint) {
          setStatus("live");
          if (dirty) continue;
          return;
        }
        setStatus("saving");
        try {
          await options.write(plan.snapshot);
        } catch (error) {
          if (isPermissionError(error)) {
            setStatus("error");
            hold = true;
            return;
          }
          dirty = true;
          setStatus("offline");
          await sleep(retryMs);
          continue;
        }
        if (stopped) return;
        ackedFingerprint = plan.fingerprint;
        cursor = cursorFromSnapshot(plan.snapshot);
        writePublishCursor(storage, cursor);
        const follow = latest ? planPublish(cursor, latest, uid, now()) : null;
        if (follow && follow.fingerprint !== ackedFingerprint) {
          dirty = true;
          setStatus("saving");
          continue;
        }
        setStatus(plan.snapshot.status === "ended" ? "idle" : "live");
        if (dirty) continue;
        return;
      }
    } finally {
      working = false;
      if (dirty && !hold && !stopped) void loop();
    }
  }

  return {
    notify(store) {
      if (stopped) return;
      latest = store;
      dirty = true;
      hold = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void loop();
      }, debounceMs);
    },
    async flush() {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      await loop();
    },
    stop() {
      stopped = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (retryTimer) clearTimeout(retryTimer);
    },
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      listener(status);
      return () => listeners.delete(listener);
    },
  };
}
