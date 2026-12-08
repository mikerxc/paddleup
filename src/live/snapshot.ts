import type { Player, Round, Session } from "../model.ts";

/** One court as players should see it: display names and the score, nothing else. */
export interface LiveMatch {
  court: number;
  teamA: [string, string];
  teamB: [string, string];
  scoreA: number;
  scoreB: number;
}

export interface LiveRoundView {
  number: number;
  matches: LiveMatch[];
  sitting: string[];
}

/**
 * Public session snapshot. Built from an allowlist so skill ratings, the skill
 * log, undo history, and other operator-only fields cannot ride along.
 */
export interface LiveSnapshot {
  sessionId: string;
  ownerUid: string;
  title: string;
  status: "live" | "ended";
  updatedAt: number;
  courts: number;
  pointsToWin: number;
  winBy: number;
  current: LiveRoundView | null;
  upcoming: LiveRoundView[];
}

function displayName(players: readonly Player[], id: string): string {
  const name = players.find((player) => player.id === id)?.name.trim();
  return name ? name : "Player";
}

function toRound(round: Round, players: readonly Player[]): LiveRoundView {
  return {
    number: round.number,
    matches: [...round.matches]
      .sort((a, b) => a.court - b.court)
      .map((match) => ({
        court: match.court,
        teamA: [displayName(players, match.teamA[0]), displayName(players, match.teamA[1])],
        teamB: [displayName(players, match.teamB[0]), displayName(players, match.teamB[1])],
        scoreA: match.scoreA,
        scoreB: match.scoreB,
      })),
    sitting: round.sittingOut.map((id) => displayName(players, id)),
  };
}

export function buildLiveSnapshot(
  session: Session,
  players: readonly Player[],
  ownerUid: string,
  now: number,
): LiveSnapshot {
  const active = session.rounds.find((round) => round.status === "active") ?? null;
  const upcoming = session.rounds.filter((round) => round.status === "pending");
  return {
    sessionId: session.id,
    ownerUid,
    title: session.title,
    status: "live",
    updatedAt: now,
    courts: session.rules.courts,
    pointsToWin: session.rules.pointsToWin,
    winBy: session.rules.winBy,
    current: active ? toRound(active, players) : null,
    upcoming: upcoming.map((round) => toRound(round, players)),
  };
}

export function buildEndedSnapshot(
  sessionId: string,
  ownerUid: string,
  now: number,
  details?: { title?: string; courts?: number; pointsToWin?: number; winBy?: number },
): LiveSnapshot {
  return {
    sessionId,
    ownerUid,
    title: details?.title?.trim() || "Open play",
    status: "ended",
    updatedAt: now,
    courts: details?.courts ?? 0,
    pointsToWin: details?.pointsToWin ?? 0,
    winBy: details?.winBy ?? 0,
    current: null,
    upcoming: [],
  };
}

/** Ignores updatedAt so a refresh of the same lineup is not uploaded again. */
export function snapshotFingerprint(snapshot: LiveSnapshot): string {
  const { updatedAt: _updatedAt, ...rest } = snapshot;
  return JSON.stringify(rest);
}

function isNamePair(value: unknown): value is [string, string] {
  return Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === "string");
}

function readMatch(value: unknown): LiveMatch | null {
  if (!value || typeof value !== "object") return null;
  const match = value as Partial<LiveMatch>;
  if (typeof match.court !== "number" || !Number.isFinite(match.court)) return null;
  if (!isNamePair(match.teamA) || !isNamePair(match.teamB)) return null;
  if (typeof match.scoreA !== "number" || typeof match.scoreB !== "number") return null;
  if (!Number.isFinite(match.scoreA) || !Number.isFinite(match.scoreB)) return null;
  return {
    court: match.court,
    teamA: [match.teamA[0], match.teamA[1]],
    teamB: [match.teamB[0], match.teamB[1]],
    scoreA: match.scoreA,
    scoreB: match.scoreB,
  };
}

function readRound(value: unknown): LiveRoundView | null {
  if (!value || typeof value !== "object") return null;
  const round = value as Partial<LiveRoundView>;
  if (typeof round.number !== "number" || !Number.isFinite(round.number)) return null;
  if (!Array.isArray(round.matches) || !Array.isArray(round.sitting)) return null;
  if (!round.sitting.every((name) => typeof name === "string")) return null;
  const matches: LiveMatch[] = [];
  for (const item of round.matches) {
    const match = readMatch(item);
    if (!match) return null;
    matches.push(match);
  }
  return {
    number: round.number,
    matches,
    sitting: [...round.sitting],
  };
}

/**
 * Allowlist parse of a database value. Extra fields, including skill, are dropped.
 * Missing `upcoming` is treated as none, because Realtime Database omits empty arrays.
 */
export function parseLiveSnapshot(value: unknown): LiveSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<LiveSnapshot>;
  if (typeof raw.sessionId !== "string" || raw.sessionId.length === 0) return null;
  if (typeof raw.ownerUid !== "string") return null;
  if (raw.status !== "live" && raw.status !== "ended") return null;
  if (typeof raw.title !== "string") return null;
  if (typeof raw.updatedAt !== "number" || !Number.isFinite(raw.updatedAt)) return null;
  if (typeof raw.courts !== "number" || typeof raw.pointsToWin !== "number" || typeof raw.winBy !== "number") return null;
  let current: LiveRoundView | null = null;
  if (raw.current != null) {
    current = readRound(raw.current);
    if (!current) return null;
  }
  const upcomingRaw = Array.isArray(raw.upcoming) ? raw.upcoming : [];
  const upcoming: LiveRoundView[] = [];
  for (const item of upcomingRaw) {
    const round = readRound(item);
    if (!round) return null;
    upcoming.push(round);
  }
  return {
    sessionId: raw.sessionId,
    ownerUid: raw.ownerUid,
    title: raw.title,
    status: raw.status,
    updatedAt: raw.updatedAt,
    courts: raw.courts,
    pointsToWin: raw.pointsToWin,
    winBy: raw.winBy,
    current,
    upcoming,
  };
}
