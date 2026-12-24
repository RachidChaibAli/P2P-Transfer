# RialtoSend

[![CI/CD](https://github.com/RachidChaibAli/RialtoSend/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/RachidChaibAli/RialtoSend/actions/workflows/ci-cd.yml)

Send files directly between two browsers. Each browser gets an alias such as `Red Strawberry#2233`. You pair two devices by alias, and the files then travel browser to browser over an encrypted WebRTC data channel. The server only introduces the peers and never sees the files.

## Architecture

```
   Browser A ◄──── WebRTC data channel (DTLS, direct P2P) ────► Browser B
       │                                                          │
       └──── wss://…/ws ───►  nginx (HTTPS)  ◄─── wss://…/ws ─────┘
                                  │
                           FastAPI signaling
                   (presence, pairing, SDP/ICE relay)
```

- **Direct only:** STUN for discovery, no TURN relay. If two networks cannot reach each other directly, the app says so instead of silently routing data through a server.
- **Consent at each step:** the other side must accept the pairing request and every file offer.
- **Verified delivery:** files are sent sequentially in chunks of up to 64 KiB, with send and receive backpressure. Each file is acknowledged only after every byte has arrived.
- **Storage:** on Chromium-based browsers the first file streams straight to disk through the File System Access API. Other browsers buffer the file in memory and download it when it completes.

Behavior is specified with [OpenSpec](openspec/specs/). See also [the architecture doc](docs/ARCHITECTURE.md) and [the WebSocket protocol](docs/WEBSOCKET_PROTOCOL.md).

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS v4, Zustand, Vitest |
| Backend | Python 3.12, FastAPI, Pydantic v2, uv, Ruff, pytest |
| Realtime | WebRTC data channels, WebSockets |
| Delivery | Docker multi-stage builds, nginx (reverse proxy, TLS), Let's Encrypt via certbot, GitHub Actions, AWS (EC2, ECR, SSM, IAM OIDC), Dependabot |

## Run locally

```bash
docker compose up -d --build
# open https://localhost in two browser windows (accept the local certificate once)
```

Checks without Docker:

```bash
cd backend && uv sync && uv run ruff check . && uv run pytest
cd frontend && npm ci && npx tsc -b && npm test
```

## Deployment

Every push to `master` runs the tests, publishes the images to Amazon ECR and deploys to EC2 through SSM (OIDC credentials, no stored keys, no SSH), followed by a health check. Setup steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project status

Known limits and planned work are in [docs/BACKLOG.md](docs/BACKLOG.md). The audit that brought the docs and code in line is in [docs/AUDIT.md](docs/AUDIT.md).
