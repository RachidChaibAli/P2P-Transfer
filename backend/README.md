# P2P Transfer Backend

FastAPI WebSocket server for presence, pairing and WebRTC signaling. It keeps all state in memory, relays `offer`, `answer` and `ice-candidate` messages between paired clients, and never receives file data.

- Endpoint: `/ws` (JSON messages, see [`docs/WEBSOCKET_PROTOCOL.md`](../docs/WEBSOCKET_PROTOCOL.md))
- Health check: `GET /health` (also reachable through nginx at `https://<domain>/health`)
- Specs: [`openspec/specs/signaling-presence`](../openspec/specs/signaling-presence/spec.md), [`peer-pairing`](../openspec/specs/peer-pairing/spec.md)

Because state is in memory, run a single instance (one container, one worker).

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `LOG_LEVEL` | `INFO` | Python log level (`DEBUG` logs every relayed signal) |

## Development

```bash
cd backend
uv sync
.venv/bin/pytest tests
.venv/bin/ruff check .
```

In production the server runs through `docker compose` (see the root `docker-compose.yml`).
