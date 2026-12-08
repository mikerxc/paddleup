import { getDatabase, onValue, ref } from "firebase/database";
import { firebaseApp } from "./firebase-app.ts";
import { parseLiveSnapshot, type LiveSnapshot } from "./snapshot.ts";

export function subscribeLiveSession(
  sessionId: string,
  handlers: {
    onSnapshot: (snapshot: LiveSnapshot | null) => void;
    onConnection: (connected: boolean) => void;
    onError: (error: unknown) => void;
  },
): () => void {
  const db = getDatabase(firebaseApp());
  const stopSession = onValue(
    ref(db, `sessions/${sessionId}`),
    (snap) => {
      handlers.onSnapshot(parseLiveSnapshot(snap.val()));
    },
    (error) => {
      handlers.onError(error);
    },
  );
  const stopConnection = onValue(ref(db, ".info/connected"), (snap) => {
    handlers.onConnection(snap.val() === true);
  });
  return () => {
    stopSession();
    stopConnection();
  };
}
