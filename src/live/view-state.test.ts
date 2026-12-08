import { describe, expect, it } from "vitest";
import { initialLiveView, reduceLiveView, type LiveViewState } from "./view-state.ts";
import type { LiveSnapshot } from "./snapshot.ts";

const lineup: LiveSnapshot = {
  sessionId: "s1",
  ownerUid: "op",
  title: "Open play",
  status: "live",
  updatedAt: 1,
  courts: 1,
  pointsToWin: 11,
  winBy: 2,
  current: {
    number: 1,
    matches: [{ court: 1, teamA: ["Ann", "Bo"], teamB: ["Cy", "Di"], scoreA: 4, scoreB: 2 }],
    sitting: ["Ed"],
  },
  upcoming: [],
};

describe("player view state", () => {
  it("shows a cached lineup with Reconnecting until the socket is back", () => {
    let state = initialLiveView(lineup);
    expect(state.phase).toBe("reconnecting");
    expect(state.snapshot?.current?.matches[0]?.teamA).toEqual(["Ann", "Bo"]);
    state = reduceLiveView(state, { type: "connected", connected: true });
    expect(state.phase).toBe("live");
    expect(state.snapshot).toBe(lineup);
  });

  it("keeps the last lineup when the connection drops and clears the indicator when it returns", () => {
    let state: LiveViewState = { phase: "live", snapshot: lineup, connected: true };
    state = reduceLiveView(state, { type: "connected", connected: false });
    expect(state.phase).toBe("reconnecting");
    expect(state.snapshot?.current?.matches[0]?.scoreA).toBe(4);
    state = reduceLiveView(state, { type: "listener-error" });
    expect(state.phase).toBe("reconnecting");
    expect(state.snapshot).not.toBeNull();
    state = reduceLiveView(state, { type: "connected", connected: true });
    expect(state.phase).toBe("live");
    expect(state.snapshot).toBe(lineup);
  });

  it("clears the board when the session ends or is missing", () => {
    const live: LiveViewState = { phase: "live", snapshot: lineup, connected: true };
    const ended = reduceLiveView(live, { type: "snapshot", snapshot: { ...lineup, status: "ended", current: null } });
    expect(ended.phase).toBe("ended");
    expect(ended.snapshot).toBeNull();
    const missing = reduceLiveView(live, { type: "snapshot", snapshot: null });
    expect(missing.phase).toBe("missing");
    expect(missing.snapshot).toBeNull();
    const stillEnded = reduceLiveView(ended, { type: "connected", connected: false });
    expect(stillEnded.phase).toBe("ended");
    expect(stillEnded.snapshot).toBeNull();
    const denied = reduceLiveView(
      { phase: "connecting", snapshot: null, connected: false },
      { type: "listener-error", permission: true },
    );
    expect(denied.phase).toBe("unavailable");
    expect(denied.snapshot).toBeNull();
  });

  it("replaces the cached lineup when a new snapshot arrives", () => {
    let state = initialLiveView(lineup);
    const next: LiveSnapshot = {
      ...lineup,
      updatedAt: 2,
      current: lineup.current && {
        ...lineup.current,
        matches: [{ court: 1, teamA: ["Bo", "Cy"], teamB: ["Ann", "Di"], scoreA: 0, scoreB: 0 }],
      },
    };
    state = reduceLiveView(state, { type: "snapshot", snapshot: next });
    expect(state.phase).toBe("reconnecting");
    expect(state.snapshot?.current?.matches[0]?.teamA).toEqual(["Bo", "Cy"]);
    state = reduceLiveView(state, { type: "connected", connected: true });
    expect(state.phase).toBe("live");
  });
});
