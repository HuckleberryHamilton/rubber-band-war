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

## Online play

The browser talks to this app's own `/api/duel` server, with WebSocket on `/ws` when the host supports it. Rooms, shots, boosts, rematches, and disconnect grace live on the server so two phones or browsers can duel without Claude.

## Putting it online

See [HANDOFF.md](HANDOFF.md) for the plan: GitHub, a Cloudflare tunnel from a Windows PC, and phone testing.
