# Starlight Arcade

Small online mini-games for friends: join a room by code, pick a game, play with bean characters. Babylon.js web client and a WebSocket server in one repo.

Games: **Sàn sụp** (floor collapse), **Tranh sao** (star grab), **Bom nóng** (hot bomb), **Đá bóng đội** (team football), **Thanh quét** (sweeper), **Chiếm ô** (tile painting). Design and decisions: `docs/party/MILESTONE_1.md`.

## Layout

| Path | Purpose |
| --- | --- |
| `apps/web` | The browser game: home screens, room, arena, results, match history |
| `apps/server` | Online host: one `PartyRoom` per room code at `/party/<CODE>`, tick clock, origin allow-list, connection and room caps, heartbeat |
| `packages/party-sim` | Deterministic simulation: arena, beans, shove, one rule file per game (`rules/`), bots (`bots/`). Pure TypeScript, no DOM |
| `packages/party-net` | Wire protocol, `PartyRoom` (server side), `PartyClient` (prediction, interpolation), network simulator and its tests |
| `packages/render-babylon` | Babylon engine setup (`engine.ts`: WebGL2, WebGPU on request) |
| `tools` | Shared Vite aliases and the conventions test |

Coding conventions: [`CONVENTIONS.md`](CONVENTIONS.md).

## Run

    npm install
    npm run server         # online host on ws://127.0.0.1:8789/party
    npm run party          # web dev server on http://localhost:5199
    npm test               # all tests
    npm run typecheck
    npm run build          # production web build

To play over a LAN:

    PORT=8789 HOST=0.0.0.0 ALLOWED_ORIGINS=http://192.168.1.20:5199 npm run server

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8789` | Listening port. |
| `HOST` | `127.0.0.1` | Bind address. Anything beyond loopback needs `ALLOWED_ORIGINS`. |
| `ALLOWED_ORIGINS` | any (loopback only) | Comma-separated web origins allowed to connect. `*` accepts any page on purpose. |

A room exists while someone is in it (up to 32 rooms and 128 sockets); a socket that sends no `hello` within 10 s is closed. Open the web client's address, type a name, pick a game and press "Chơi", or enter a friend's code under "Nhập mã". The page finds the server at port 8789 of its own host (`?server=ws://host:port/party` overrides). A shared link carries `?room=CODE`.

The server bundles the game rules when it starts: restart it after changing them.

## Licenses

- Code: MIT (`LICENSE`).
- Content: see `LICENSE-CONTENT`.
