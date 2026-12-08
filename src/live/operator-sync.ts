import { browserLocalPersistence, getAuth, onAuthStateChanged, setPersistence, signInAnonymously, type Auth, type User } from "firebase/auth";
import { getDatabase, ref, set } from "firebase/database";
import type { Store } from "../model.ts";
import { browserStorage } from "../storage.ts";
import { firebaseApp } from "./firebase-app.ts";
import { createSyncController, type SyncController, type SyncStatus } from "./sync-controller.ts";

export type { SyncStatus };
import type { LiveSnapshot } from "./snapshot.ts";

let controller: SyncController | null = null;
let authUid: Promise<string> | null = null;

function restoredUser(auth: Auth): Promise<User | null> {
  return new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(
      auth,
      (user) => {
        stop();
        resolve(user);
      },
      (error) => {
        stop();
        reject(error);
      },
    );
  });
}

function ownerUid(): Promise<string> {
  if (!authUid) {
    authUid = (async () => {
      const auth = getAuth(firebaseApp());
      await setPersistence(auth, browserLocalPersistence);
      const existing = auth.currentUser ?? (await restoredUser(auth));
      if (existing) return existing.uid;
      const credential = await signInAnonymously(auth);
      return credential.user.uid;
    })().catch((error: unknown) => {
      authUid = null;
      throw error;
    });
  }
  return authUid;
}

async function writeSnapshot(snapshot: LiveSnapshot): Promise<void> {
  const db = getDatabase(firebaseApp());
  await set(ref(db, `sessions/${snapshot.sessionId}`), snapshot);
}

/** Starts anonymous auth and the uploader. Local storage stays the source of truth. */
export function startOperatorSync(): () => void {
  if (controller) return () => undefined;
  try {
    firebaseApp();
  } catch {
    return () => undefined;
  }
  const sync = createSyncController({
    ownerUid,
    write: writeSnapshot,
    storage: browserStorage(),
  });
  controller = sync;
  return () => {
    sync.stop();
    if (controller === sync) controller = null;
  };
}

export function notifyOperatorSync(store: Store): void {
  controller?.notify(store);
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): () => void {
  if (!controller) {
    listener("idle");
    return () => undefined;
  }
  return controller.subscribe(listener);
}
