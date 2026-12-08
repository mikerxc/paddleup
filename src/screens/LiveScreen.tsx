import { useEffect, useReducer } from "react";
import { browserStorage } from "../storage.ts";
import { clearCachedLive, readCachedLive, writeCachedLive } from "../live/cache.ts";
import { subscribeLiveSession } from "../live/subscribe.ts";
import { initialLiveView, reduceLiveView } from "../live/view-state.ts";
import type { LiveRoundView } from "../live/snapshot.ts";

export function LiveScreen({ sessionId }: { sessionId: string }) {
  const [state, dispatch] = useReducer(reduceLiveView, sessionId, (id) => initialLiveView(readCachedLive(id, browserStorage())));

  useEffect(() => {
    return subscribeLiveSession(sessionId, {
      onConnection(connected) {
        dispatch({ type: "connected", connected });
      },
      onSnapshot(snapshot) {
        const storage = browserStorage();
        const ours = snapshot && snapshot.sessionId === sessionId ? snapshot : null;
        if (!ours || ours.status !== "live") clearCachedLive(sessionId, storage);
        else writeCachedLive(sessionId, ours, storage);
        dispatch({ type: "snapshot", snapshot: ours });
      },
      onError(error) {
        dispatch({ type: "listener-error", permission: isPermissionDenied(error) });
      },
    });
  }, [sessionId]);

  const showBanner = state.phase === "connecting" || state.phase === "reconnecting";

  return (
    <div className="min-h-dvh bg-bench text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-paper shadow-[0_0_0_2px_#1a140c]" data-screen="live">
        <header className="border-b-2 border-ink bg-court px-4 py-4 text-white">
          <p className="text-xs font-black tracking-[0.16em] text-ball uppercase">PaddleUp Live</p>
          <h1 className="mt-1 text-3xl leading-none font-black">{state.snapshot?.title ?? "Open play"}</h1>
          {state.snapshot && state.phase !== "ended" && state.phase !== "missing" && (
            <p className="mt-2 text-sm font-semibold text-white/90">
              To {state.snapshot.pointsToWin}, win by {state.snapshot.winBy}
            </p>
          )}
        </header>
        {showBanner && (
          <p role="status" data-testid="reconnecting" className="bg-ball px-3 py-2 text-center text-base font-black text-ink">
            {state.phase === "reconnecting" ? "Reconnecting…" : "Connecting…"}
          </p>
        )}
        <div className="flex flex-1 flex-col gap-3 px-3 py-3 pb-10">
          {state.phase === "ended" && (
            <section role="status" data-testid="session-ended" className="rounded-2xl border-2 border-ink bg-card p-4">
              <h2 className="text-2xl font-black">This session has ended</h2>
              <p className="mt-2 font-semibold">The operator closed open play. Ask them for a new link if another session starts.</p>
            </section>
          )}
          {state.phase === "missing" && (
            <section role="status" data-testid="session-missing" className="rounded-2xl border-2 border-ink bg-card p-4">
              <h2 className="text-2xl font-black">No live session</h2>
              <p className="mt-2 font-semibold">This link doesn't have an open play running.</p>
            </section>
          )}
          {state.phase === "unavailable" && (
            <section role="status" data-testid="session-unavailable" className="rounded-2xl border-2 border-ink bg-card p-4">
              <h2 className="text-2xl font-black">Can't read this session</h2>
              <p className="mt-2 font-semibold">The live database refused the read. Publish the database rules, then open the link again.</p>
            </section>
          )}
          {state.snapshot && state.phase !== "ended" && state.phase !== "missing" && (
            <div data-testid="live-board" className="flex flex-col gap-3">
              {state.snapshot.current ? (
                <RoundBlock round={state.snapshot.current} heading={`Round ${state.snapshot.current.number}`} live />
              ) : (
                <section className="rounded-2xl border-2 border-ink bg-card p-4">
                  <h2 className="text-2xl font-black">Next round is being planned</h2>
                </section>
              )}
              {state.snapshot.upcoming.length > 0 && (
                <section data-testid="live-upcoming">
                  <h2 className="text-lg font-black">Up next</h2>
                  {state.snapshot.upcoming.map((round) => (
                    <RoundBlock key={round.number} round={round} heading={`Round ${round.number}`} />
                  ))}
                </section>
              )}
            </div>
          )}
          <p className="mt-auto text-center text-sm font-bold text-muted">View only. Scores are kept on the operator's phone.</p>
        </div>
      </div>
    </div>
  );
}

function isPermissionDenied(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  const code = String((error as { code: unknown }).code);
  return code === "PERMISSION_DENIED" || code === "permission-denied";
}

function RoundBlock({ round, heading, live = false }: { round: LiveRoundView; heading: string; live?: boolean }) {
  return (
    <article className={live ? "rounded-2xl border-2 border-ink bg-white p-3" : "mt-2 rounded-2xl border-2 border-ink bg-white p-3"}>
      <h2 className={live ? "text-2xl font-black" : "text-lg font-black"}>{heading}</h2>
      {round.matches.length === 0 && <p className="mt-2 font-semibold">No court yet. Need 4 players to make a game.</p>}
      {round.matches.map((match) => (
        <div key={`${round.number}-${match.court}`} className="mt-3">
          <p className="text-xs font-black tracking-[0.14em] text-muted">COURT {match.court}</p>
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className={live ? "text-xl leading-tight font-black" : "text-base font-bold"}>{match.teamA.join(" & ")}</p>
            {live && <p className="text-3xl font-black tabular-nums">{match.scoreA}</p>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className={live ? "text-xl leading-tight font-black" : "text-base font-bold"}>{match.teamB.join(" & ")}</p>
            {live && <p className="text-3xl font-black tabular-nums">{match.scoreB}</p>}
          </div>
        </div>
      ))}
      <p className="mt-3 text-sm font-semibold text-muted">
        {round.sitting.length ? `Sitting: ${round.sitting.join(", ")}` : "Nobody sitting"}
      </p>
    </article>
  );
}
