import type { LiveSnapshot } from "./snapshot.ts";

export type LivePhase = "connecting" | "live" | "reconnecting" | "ended" | "missing" | "unavailable";

export interface LiveViewState {
  phase: LivePhase;
  snapshot: LiveSnapshot | null;
  connected: boolean;
}

export type LiveViewEvent =
  | { type: "connected"; connected: boolean }
  | { type: "snapshot"; snapshot: LiveSnapshot | null }
  | { type: "listener-error"; permission?: boolean };

export function initialLiveView(cached: LiveSnapshot | null): LiveViewState {
  if (cached && cached.status === "live") {
    return { phase: "reconnecting", snapshot: cached, connected: false };
  }
  return { phase: "connecting", snapshot: null, connected: false };
}

function phaseFor(snapshot: LiveSnapshot | null, connected: boolean, terminal: LivePhase | null): LivePhase {
  if (terminal) return terminal;
  if (!snapshot) return "connecting";
  return connected ? "live" : "reconnecting";
}

/** Player screen state. A drop keeps the last lineup; ended and missing clear it. */
export function reduceLiveView(state: LiveViewState, event: LiveViewEvent): LiveViewState {
  if (event.type === "listener-error") {
    if (state.phase === "ended" || state.phase === "missing" || state.phase === "unavailable") return state;
    if (event.permission) return { ...state, snapshot: null, phase: "unavailable" };
    return { ...state, phase: state.snapshot ? "reconnecting" : "connecting" };
  }
  if (event.type === "connected") {
    const connected = event.connected;
    if (state.phase === "ended" || state.phase === "missing" || state.phase === "unavailable") return { ...state, connected };
    return { ...state, connected, phase: phaseFor(state.snapshot, connected, null) };
  }
  const snapshot = event.snapshot;
  if (!snapshot || snapshot.status !== "live") {
    const phase: LivePhase = snapshot?.status === "ended" ? "ended" : "missing";
    return { connected: state.connected, snapshot: null, phase };
  }
  return {
    connected: state.connected,
    snapshot,
    phase: state.connected ? "live" : "reconnecting",
  };
}
