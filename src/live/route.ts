const LIVE_HASH = /^#\/live\/([A-Za-z0-9_-]{1,128})\/?$/;

/** Session ids used in paths and hashes. Rejects characters Realtime Database treats specially. */
export function isSafeSessionId(sessionId: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(sessionId);
}

export function sessionIdFromHash(hash: string): string | null {
  const match = LIVE_HASH.exec(hash.trim());
  return match?.[1] ?? null;
}

export function livePlayerUrl(sessionId: string, locationHref = "https://mikerxc.github.io/paddleup/"): string {
  const url = new URL(locationHref);
  url.hash = `/live/${encodeURIComponent(sessionId)}`;
  return url.toString();
}
