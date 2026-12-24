# Handoff: put Rubber band war online for phones

> **Update, 24 December:** the code changes and Windows scripts in Step 3 are built.
> See [WINDOWSSERV/README.md](WINDOWSSERV/README.md). The phone checklist at the end still applies.
> The port is 8390, not 3000 (3000 is a common port for other dev servers).

Written 24 December 2026 for the Claude session that picks this up.

## The goal

This is a phone game. The owner (GitHub: `HuckleberryHamilton`) wants to:

1. Get this code into a GitHub repo.
2. Play it from a phone, **including online duels**, hosted from their own Windows
   PC with a free Cloudflare quick tunnel, the same way as their game
   [SomethingWicked](https://github.com/HuckleberryHamilton/SomethingWicked).

The owner is usually on a phone. Write steps for a phone unless a step has to
happen on the PC, and say so when it does.

## Where things stand

- **No repo yet.** On 24 December there was no Rubber band war repo on the account.
  The suggested name is `rubber-band-war`. Check with the owner before using
  another name or an existing repo.
- **Public or private:** public is the simple choice. The SomethingWicked updater
  clones without a login, and its landing page reads the play link without one.
- **All 33 tests passed** on Linux with Chrome installed.
- **Not tested yet:** real phones, Windows, and this game through a tunnel.

Fixed on 24 December, each with tests:

- `server.js`: a bad address (`/%` or `//`) or a malformed WebSocket frame used to
  crash the whole server. Request bodies and socket messages are now capped at 16 KB.
- `lib/duel.js`: Quick match used to pair players with someone who had left. It now
  skips a host who has been quiet for more than `AWAY_AFTER_MS` (4 seconds), and
  searching again closes that player's earlier search.

## How the game is built

| Part | What it does |
|---|---|
| `public/` | The whole game page. Plain scripts, no build step, relative paths. |
| `public/net.js` | Online play. WebSocket on `/ws`, falling back to `POST /api/duel`. |
| `server.js` | Serves `public/`, `/api/duel`, `/api/health` and `/ws`. Settings: `PORT` (3000), `HOST`. |
| `lib/duel.js` | Rooms, shots, boosts, scoring, rematches, disconnects. |
| `lib/db.js` | Postgres if `DATABASE_URL` is set, otherwise PGlite on disk. |
| `api/duel.js`, `cursor-app.json` | For hosting on Cursor. Not used by the tunnel setup. |

Needs Node 20 or newer. Use 22.13 or newer if you reuse SomethingWicked's scripts.

## Step 1: push the code

Push everything in this folder. `.gitignore` already leaves out `node_modules`,
`.pglite` and `.env` files. Never commit a token.

## Step 2: quick test with a tunnel (on the PC)

In PowerShell, in this folder:

```powershell
npm install
npm start
```

In a second window:

```powershell
cloudflared tunnel --url http://127.0.0.1:3000
```

Open the `https://....trycloudflare.com` address on two phones and run the phone
checklist below. If no address appears, look for `config.yml` in the PC's
`.cloudflared` folder: quick tunnels won't start while it exists.

## Step 3: build the permanent version

What the owner should end up with:

- The game server and tunnel start when the PC boots.
- A push to `main` updates the PC by itself.
- One fixed GitHub Pages link opens the game on any phone.
- With the PC off, the ladder and bots still work, and Online duel says the server
  is asleep.

### Keep the page on GitHub Pages. Use the tunnel only for duels.

This is a recommendation; the owner has heard it but not signed off on it.

SomethingWicked sends players to the tunnel address to play. Don't copy that part.
Here, ladder progress, gear and records live in the browser's `localStorage`, which
is separate for each address. The tunnel's address changes on every restart, so
players would lose their progress.

Changes this needs:

- **`public/net.js`**
  - It assumes the server is at the page's own address: `location.host` in
    `connect()` and `/api/duel` in `rpc()`. Give both a configurable server address.
  - On GitHub Pages, read that address from `server.json` on the `play-link` branch.
    `client/net/landing.js` in SomethingWicked shows how, including its fallbacks.
  - Accept only `https://*.trycloudflare.com` addresses from that file.
  - Read the file again when a connection drops, since the address may have changed.
  - When the page is served by `server.js` itself, keep using the page's own address,
    so local play and the current tests still work.
- **`lib/http.js` and `server.js`**
  - The page and server are now on different addresses, so `/api/duel` needs CORS
    headers and an `OPTIONS` reply. Without them the polling fallback fails.
  - Allow only the GitHub Pages address, tunnel addresses and localhost, for both
    `/api/duel` and `/ws`. Today `/ws` accepts any origin.
- **Invite links:** `inviteUrl()` in `public/main.js` builds on `location.href`, so
  links will use the GitHub Pages address and keep working after a tunnel restart.
  The room code itself still needs its room to exist on the server.
- **Pages workflow:** publish `public/` on each push to `main`. SomethingWicked's
  `.github/workflows/pages.yml` is a starting point, but there is no build step here
  (`npm run build` only runs database migrations). The owner must set
  Settings > Pages > Source to "GitHub Actions" once.

### Adapt the Windows scripts

Start from `WINDOWSSERV/` in SomethingWicked (read at commit `5073124`):
`setup.ps1`, `wicked.ps1`, and `ops/` (`common`, `supervise`, `update`, `tunnel`,
`status`). **Both games may run on the same PC, so nothing may collide:**

| Setting | SomethingWicked | Use here |
|---|---|---|
| Install folder | `C:\SomethingWicked` | `C:\RubberBandWar` |
| Port | 8080 | 3000 |
| Scheduled tasks | `SomethingWicked`, `-Update`, `-Tunnel` and others | `RubberBandWar`, `-Update`, `-Tunnel` |
| Command | `wicked` | a different word, such as `rubber` |

Differences that will break a straight copy:

- **Health checks:** `ops/common.mjs` asks for `/healthz`, and `ops/tunnel.mjs` asks
  for `/api/info` and expects `mode: "server"`. This game only has `/api/health`,
  returning `{"ok":true}`. The updater also compares `build` and `pid` values from the
  health check. Add those or change the scripts.
- **Dependencies:** each staged update needs `npm ci` before its tests and before the
  server restarts.
- **Build:** the updater runs `tools/build.js`, which doesn't exist here.
- **Tests:** `test/browser.test.js` expects Chrome at `/usr/bin/google-chrome` and
  fails on Windows. The updater should run only:

  ```
  node --test --test-concurrency=1 test/bugs.test.js test/duel.test.js test/server.test.js
  ```

- **Data folder:** set `RBW_PGLITE_DIR` to a folder outside the code, such as
  `C:\RubberBandWar\data`, so updates don't touch it. Start the server from the code
  folder, because `migrations/` is found relative to it.
- **Backups and save checks** can go. The server only holds short-lived rooms and
  sessions.
- **Listen on `127.0.0.1`**, so only the tunnel reaches the game.

### What only the owner can do

1. Create the repo, if the session can't.
2. Turn on GitHub Pages for it.
3. Run the setup script once, on the PC, as Administrator.
4. Make a fine-grained GitHub token for this repo only, with **Contents: Read and
   write**, and paste it into the settings file on the PC. It is a password: never
   ask for it in chat or put it in git.

### Done when

- [ ] The phone checklist passes on two phones, with at least one on mobile data.
- [ ] Ladder progress survives a tunnel restart.
- [ ] After a tunnel restart, a new duel works from the same GitHub Pages link.
- [ ] A push to `main` reaches the PC by itself.
- [ ] Turning the PC off leaves solo play working, with a clear message for duels.
- [ ] SomethingWicked still runs normally on the same PC.

## Phone checklist

**Controls:** flick left or right to dodge. Quick flick down to duck. Pull down, hold
and let go to fire; slide sideways while pulling to aim. Holding a hard pull too long
snaps the band.

1. **Private duel.** Phone A: Online duel, Create private duel, Share invite link.
   Phone B opens the link and should join by itself.
2. **Score.** Three hits win a round, two rounds win the match. Both phones should
   show the same score.
3. **Rematch.** A new match starts only after both players tap Rematch.
4. **Quick match.** Phone A taps Quick match, then closes the page. Wait 5 seconds,
   then tap Quick match on phone B: it should keep searching. Search again on phone A
   and the two should pair.
5. **Leaving.** Close the game on one phone mid-duel. The other should say "Your
   opponent left" after about 30 seconds.
6. **Coming back.** Switch apps for about 10 seconds mid-duel, then return. The duel
   should carry on.

## Know these limits

- Duels work only while the PC is on and awake.
- Cloudflare's quick tunnels are free, with no uptime promise. Fine for friends. A
  domain with a named tunnel would keep one address for good.
- Anyone who can push to `main` can run code on the owner's PC through the updater.
  Keep write access small.
