import { describe, expect, it } from "vitest";
import { isSafeSessionId, livePlayerUrl, sessionIdFromHash } from "./route.ts";

describe("player route", () => {
  it("reads a live hash and ignores the operator app", () => {
    expect(sessionIdFromHash("#/live/abc-DEF_1")).toBe("abc-DEF_1");
    expect(sessionIdFromHash("#/live/abc/")).toBe("abc");
    expect(sessionIdFromHash("")).toBeNull();
    expect(sessionIdFromHash("#/")).toBeNull();
    expect(sessionIdFromHash("#/live/")).toBeNull();
    expect(sessionIdFromHash("#/live/a.b")).toBeNull();
    expect(sessionIdFromHash("#/live/a/b")).toBeNull();
    expect(isSafeSessionId("abc-DEF_1")).toBe(true);
    expect(isSafeSessionId("../etc")).toBe(false);
  });

  it("builds a hash URL on the current page", () => {
    expect(livePlayerUrl("session-1", "https://mikerxc.github.io/paddleup/")).toBe(
      "https://mikerxc.github.io/paddleup/#/live/session-1",
    );
    expect(livePlayerUrl("session-1", "https://mikerxc.github.io/paddleup/index.html")).toBe(
      "https://mikerxc.github.io/paddleup/index.html#/live/session-1",
    );
    expect(sessionIdFromHash(new URL(livePlayerUrl("session-1", "http://127.0.0.1:43123/")).hash)).toBe("session-1");
  });
});
