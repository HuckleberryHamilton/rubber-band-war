# Rubber band war duel server on Windows

This folder turns a Windows PC into the server for online duels, the same way
SomethingWicked runs from a PC: a free Cloudflare quick tunnel, no domain and no
router changes, and every push to `main` updates the PC by itself.

One difference from SomethingWicked: **players never go to the tunnel address.**
The game page lives on GitHub Pages (`https://<owner>.github.io/rubber-band-war/`)
and only online duels go through the tunnel. Ladder progress, gear and records
are kept in the browser per address, and the tunnel's address changes every time
it restarts, so keeping the page on one fixed address means nobody ever loses
progress. While the PC is off, the ladder and bots still work and Online duel
says the duel server is asleep, with a Look again button.

Both games can run on the same PC. Nothing here touches SomethingWicked:

| | SomethingWicked | Rubber band war |
|---|---|---|
| Folder | `C:\SomethingWicked` | `C:\RubberBandWar` |
| Port (this PC only) | 8080 | 8390 |
| Scheduled tasks | `SomethingWicked`, `-Update`, `-Tunnel`, ... | `RubberBandWar`, `RubberBandWar-Update`, `RubberBandWar-Tunnel` |
| Command | `wicked` | `rubber` |
| Settings | `wicked.env` | `rubber.env` |

The PC wakes and sleeps as it already does; SomethingWicked's morning wake task
wakes it for both games.

## How it works

- **`RubberBandWar`** starts the game server at boot (`ops/supervise.mjs`) on
  `127.0.0.1:8390`, so only the tunnel reaches it. It restarts the server if it
  ever stops. The duel database is in `C:\RubberBandWar\data`, outside the code.
- **`RubberBandWar-Tunnel`** (`ops/tunnel.mjs`) starts a quick tunnel, reads its
  random `https://....trycloudflare.com` address, and writes it to `server.json`
  on a branch called `play-link` in the GitHub repo (never `main`). The game page
  reads that file (`public/link.js`) and reads it again when a connection drops,
  so a new address is picked up by itself.
- **`RubberBandWar-Update`** (`ops/update.mjs`) checks git every minute. A new
  push is installed (`npm ci`) and tested in a separate copy while the game keeps
  running. Only if the tests pass does it go live, with a restart of a second or
  two; duels pause and carry on. If the new version will not start, the last good
  one is put back. A broken commit is not retried until the next push.
- **GitHub Pages** publishes `public/` on every push to `main`
  (`.github/workflows/pages.yml`), after the same tests.

## Set it up (once, on the PC)

1. In an **Administrator** PowerShell, in a copy of this repo:
   `powershell -ExecutionPolicy Bypass -File .\WINDOWSSERV\setup.ps1`
   It installs Git, Node.js and cloudflared with winget if they are missing,
   copies the game to `C:\RubberBandWar\app`, writes `C:\RubberBandWar\rubber.env`,
   adds the three tasks, starts everything and prints the tunnel address.
   Safe to run again. If it stops, it prints a line starting `STOP:`.
2. Make a GitHub token that can only write this repo: github.com, Settings,
   Developer settings, **Fine-grained tokens**, Generate new token. Repository
   access: **Only select repositories**, `rubber-band-war`. Permissions:
   **Contents: Read and write**. Nothing else.
3. `notepad C:\RubberBandWar\rubber.env`, replace `your-github-token-here` after
   `PLAYLINK_TOKEN=` with the token, save. It is a password: keep it in that file
   only (setup makes it readable by your account and Administrators only).
4. `Stop-ScheduledTask RubberBandWar-Tunnel; Start-ScheduledTask RubberBandWar-Tunnel`
5. `C:\RubberBandWar\app\WINDOWSSERV\rubber.cmd link` shows the address and
   whether the game page was told.

## Day to day: the `rubber` command

`C:\RubberBandWar\app\WINDOWSSERV\rubber.cmd <word>`

| Word | Does |
|---|---|
| `status` | Is it running, the tunnel, the last update, recent log lines. |
| `link` | The tunnel's address and what the game page was told. |
| `update` | Check git now (and restart even with nothing new). |
| `restart` | Restart the duel server (a few seconds). |
| `pause` / `resume` | Stop the server and auto-update (and turn them back on). |
| `logs` | Watch the server log. |
| `uninstall` | Remove this game's tasks. The folder is left for you to delete. |

Logs: `C:\RubberBandWar\logs\server.log` and `tunnel.log`; updates in
`C:\RubberBandWar\state\update.log`, with `install.log` and `test.log` beside it
when one fails.

## Know these first

- Duels work only while the PC is on and awake.
- A new tunnel address (after a reboot or a long sleep) drops duels in progress.
  The page finds the new address within about a minute.
- Quick tunnels are free, with no account and no uptime promise. Fine for
  friends. A domain with a named Cloudflare Tunnel would keep one address.
- Anyone who can push to `main` can run code on this PC through the updater.
  Keep write access to the repo small.
- A file named `config.yml` in your `.cloudflared` folder stops quick tunnels;
  setup warns about it.
- The scripts were tested on Linux (the updater and supervisor end to end, the
  tunnel's publishing against a stand-in GitHub). `setup.ps1` and `rubber.ps1`
  follow SomethingWicked's working scripts closely but have not been run on
  Windows yet, so the first run may need a fix.
