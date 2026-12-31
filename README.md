# Rubber band war

A one-thumb 3D desk duel. Flick to dodge or duck, pull back a rubber band, and fire over books and mugs. Play the ladder, practice against bots, or challenge a friend online.

## Play locally

```bash
npm install
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

- **Quick match** pairs you with anyone else searching.
- **Private duel** creates a 4-character code and a shareable invite link (`?code=XXXX`).
- Arrow keys dodge and duck. Hold Space, Enter, or Arrow Up to charge and release to fire.

## Tests

```bash
npm test
```

`npm test` includes a browser test that needs Chrome. `npm run test:server` runs everything else, and is what the Windows server and GitHub run before an update goes live.

## Online play

Duels go through the duel server's `/api/duel`, with WebSocket on `/ws` when it can. Rooms, shots, boosts, rematches, and disconnect grace live on the server so two phones or browsers can duel without Claude.

When `server.js` serves the page, the duel server is the page's own address. On GitHub Pages the page reads the server's current address from `server.json` on the `play-link` branch (`public/link.js`), which the PC hosting duels keeps up to date.

## Co-op rooms for other games

The same server links players for co-op games on the site: Farvoid VII and The Last Tower Lite. The host's browser runs the game; the server only passes messages: the host opens a room on the `/coop` WebSocket and gets a 6-character code, up to three guests ask to join and the host lets each one in, the host's state goes to every guest and each guest's controls go to the host. Rooms live in memory, and a dropped player has 20 seconds to come back. See `lib/coop.js` and `test/coop.test.js`.

## Putting it online

The game page is published to GitHub Pages on every push to `main`. Online duels are served from a Windows PC through a free Cloudflare quick tunnel: see [WINDOWSSERV/README.md](WINDOWSSERV/README.md). [HANDOFF.md](HANDOFF.md) is the plan this was built from, plus the phone checklist.
