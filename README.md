# PaddleUp

Phone-first scoreboard for pickleball open play, with a live view players can open from a link or QR code.

One person runs the session on their phone: check people in, build fair doubles, tap in the scores, reshuffle, and end the session. That phone is the only writer. Players, ratings, and the live session stay in the browser first, so the courts keep moving with no signal. When the phone is online it publishes a public snapshot of the current round, the upcoming lineups, the bench, and the scores. Hidden skill ratings are not part of that snapshot.

## Live view

During a session, tap **Live link** on the play screen, the home screen, or the hold-up board. The sheet shows a QR code and a URL like:

`https://mikerxc.github.io/paddleup/#/live/{sessionId}`

Players open that page with no login. It listens to Firebase Realtime Database and picks up a reshuffle or score change within about a second. If the connection drops, the last lineup stays on screen with a **Reconnecting…** line, and that line goes away when the socket is back. An ended or missing session replaces the lineup with a clear message.

The operator signs in with Firebase Anonymous Auth. Players only read. Rules in [`database.rules.json`](database.rules.json) allow anyone to read `sessions/{sessionId}`, let an authenticated user create a session, and after that let only the recorded `ownerUid` write it. Publish that file yourself in the Firebase console (Realtime Database → Rules). This repo does not deploy the rules.

There are no push notifications. Offline writes are queued by the Firebase SDK and sent when the phone reconnects. The newest snapshot wins.

## Run it locally

```bash
npm install
npm test
npm run dev
```

Open the URL Vite prints (port **43123**). On a phone, use the same Wi-Fi and the network address Vite shows.

`npm run build` writes a static site to `dist/`. `npm run preview` serves that folder.

## Deploy to GitHub Pages

The production build uses relative asset paths (`base: './'`), so the same `dist/` folder works at `https://mikerxc.github.io/paddleup/`.

1. Push this repo to GitHub.
2. In the repo, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Push to `main`. The workflow in `.github/workflows/pages.yml` runs the tests, builds `dist/`, and deploys it.

`public/.nojekyll` is copied into the build so a branch-based Pages setup will not drop files. The Actions workflow is the path to use.

This site shares `mikerxc.github.io` with the production app at `/Paddle-up/`. Operator data is stored under `paddleup-live-v1`, not `paddle-up-v1`. The service worker is scoped to `/paddleup/`, caches only this app's files, and uses cache names that start with `paddleup-live-`. It does not intercept Firebase or other cross-origin requests.

## Defaults

| Setting | Default |
| --- | --- |
| Hidden skill | Kept on the operator's phone, from **2.0 to 5.5**. Only a host edit changes it. Numbers stay off Players until PIN **000** unlocks them, and Lock or a refresh hides them again. Ratings are never uploaded. |
| Courts | **2** (switch to 1 in one tap; 3–8 are available) |
| Game | First to **11**, **win by 2**, no cap. A final score stops on the exact winning total: **11–9** and **13–11** count; **15–5** and **12–5** do not |
| Starting hidden skill for a new player | **3.0** |
| Rounds planned at the start | **4**. Finishing a round tops the upcoming list back up to **8**. **Add round** adds one more with no cap |
| Sound when a round is ready | **On** |
| Host skill controls | **Off**. Enter PIN **000** in Settings to view or set a hidden skill. **Lock** hides the numbers again. |
| Undo history | **50** compact steps for the open round. The button is greyed once the next round starts, and it does not undo that boundary. |
| Past sessions kept | **40** |
| Highest score the keypad accepts | **99** (a sanity limit, not a game cap) |
| Team floor | Each team's ratings, rounded to 0.1, must add up to at least **5.0** when that is possible |

## How a session works

1. Add players once (name, and a hidden rating if host controls are unlocked). They stay in Players.
2. Open Setup Games, tap who's playing, choose the courts, and start.
3. The engine fills the courts with balanced teams. Extra people sit this round; the next rounds spread those sits.
4. Tap a name to sub, trade, or mark them out. **Undo** walks those taps back.
5. Enter scores with +/− or the number pad. Finish the round only when every winner has exactly the ending score: 11, or the other score plus 2 once the game is past 11.
6. **Reshuffle** remixes every unscored court, the bench, and the later rounds. A court that already has points stays as it is. A second reshuffle will not bring back a lineup you already saw.
7. **Add round** puts one more round at the end. Finishing a round keeps up to eight rounds planned ahead. The session continues until you end it.
8. End the session for wins, losses, games played, and point margin. **Copy recap** puts that summary on the clipboard. The log and the result stay in past sessions.

Pairing uses ratings only. Each team total has to reach 5.0 when the players on court allow it (2.0 with 3.0 is fine, 2.0 with 2.0 is not). If that is impossible, the round still plays and that court is flagged. Who sits follows games played and sit-outs first; ties use the session salt and prefer a bench that leaves 5.0 teams possible. Partners and opponents both rotate, with partner repeats weighed more heavily, and the same partnership does not repeat from the previous round when another lineup exists. Someone coming back from a sit is paired with someone who stayed on when that is possible. Someone added mid-session joins the normal rotation, even with the group. They do not skip the line, and they are not charged sits for the rounds they missed.

Settings can export a JSON backup (players, hidden skill history, settings, and past sessions) and restore it after a confirmation. Backup files still use the `paddle-up-backup` format so a file from the production app can be imported on purpose. The download name is `paddleup-live-backup`.
