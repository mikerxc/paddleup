import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("same-origin isolation", () => {
  it("keeps the service worker on a paddleup-live cache and off Firebase", () => {
    const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
    expect(source).toContain('const CACHE = "paddleup-live-v1"');
    expect(source).toContain('const CACHE_PREFIX = "paddleup-live-"');
    expect(source).toContain("key.startsWith(CACHE_PREFIX)");
    expect(source).not.toMatch(/const CACHE = "paddle-up/);
    expect(source).not.toContain("keys.filter((key) => key !== CACHE)");
    expect(source).toContain("url.origin !== self.location.origin");
    expect(source).toContain("caches.open(CACHE)");
  });

  it("lets anyone read a session and only its owner write it", () => {
    const rules = JSON.parse(readFileSync(new URL("../database.rules.json", import.meta.url), "utf8")) as {
      rules: {
        sessions: { $sessionId: { ".read": string; ".write": string; ".validate": string } };
        $denied: { ".read": boolean; ".write": boolean };
      };
    };
    const session = rules.rules.sessions.$sessionId;
    expect(session[".read"]).toBe(true);
    expect(session[".write"]).toContain("auth != null");
    expect(session[".write"]).toContain("ownerUid");
    expect(session[".write"]).toContain("auth.uid");
    expect(session[".validate"]).toContain("skill");
    expect(rules.rules.$denied[".read"]).toBe(false);
    expect(rules.rules.$denied[".write"]).toBe(false);
  });
});
