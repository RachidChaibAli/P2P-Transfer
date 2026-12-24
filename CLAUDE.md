# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Browser-to-browser file transfer over WebRTC data channels. A FastAPI WebSocket server handles presence, pairing and signaling only.

## Non-negotiable invariants (from openspec/config.yaml)

- Direct P2P only: STUN for discovery, never TURN or a relay fallback. If no direct route exists, the session fails explicitly.
- File bytes never reach the backend.
- Docker-first: servers and builds run via `docker compose`. On the host, run only static checks and isolated tests.
- Quality floor: no new `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `noqa` or `type: ignore`. No new `any` in store state, service contracts or public interfaces. No swallowed errors: WebRTC and WebSocket failures are logged and reach UI state. Frontend bundle stays under 250 kB.
- All code, comments and log messages in English (user-facing strings live in `i18n/translations.ts`).

## Commands

```bash
# Backend (host, from the repo root)
backend/.venv/bin/pytest backend/tests
backend/.venv/bin/pytest backend/tests/test_state_machine.py::test_be_tr_01_idle_request_pair_success
backend/.venv/bin/ruff check backend

# No TURN URLs anywhere (must print nothing)
grep -rniE "turns?:[a-z0-9]" frontend/src backend/src

# Frontend static checks and tests (host is fine: they are isolated)
cd frontend && npm ci
npx tsc -b
npx vitest run
npx vitest run tests/connection.store.spec.ts -t "FE-CON-01"

# Full build and run (Docker)
docker compose build
docker compose up -d     # https://localhost (nginx with a self-signed certificate)
```

The backend venv is managed with `uv` (`cd backend && uv sync`). The frontend dev server (`npm run dev`, port 5173, basic SSL) proxies `/ws` and `/health` to `localhost:8000`. Deployment to a public host (AWS EC2, certificates, env vars): `docs/DEPLOYMENT.md`. Open issues: `docs/BACKLOG.md`; audit history: `docs/AUDIT.md`.

## Architecture

### Source of truth
- `openspec/specs/<capability>/spec.md`: the expected behavior for signaling-presence, peer-pairing, webrtc-channel, file-transfer, storage-writer and ui-shell. Read the relevant spec before you change behavior. Behavior changes go through an OpenSpec change (`openspec/changes/`).
- `docs/WEBSOCKET_PROTOCOL.md`: the JSON message catalog for `/ws`. `docs/ARCHITECTURE.md`: the server-side state machine and the pairing sequence.

### Backend (`backend/src/backend/`)
- `main.py` is a single `/ws` endpoint. It sends `welcome`, then validates each message: 64 KB limit, then JSON, then a Pydantic discriminated union in `schemas.py`. It dispatches with `match` to `handle_*` functions. Invalid input gets an `error` reply and the socket stays open.
- `manager.py` keeps everything in memory: a `ClientSession` per socket, with state `idle | outgoing_request | incoming_request | paired` plus `pending_peer_id` and `paired_peer_id`. `ConnectionManager.find_peer` resolves a session ID or a case-insensitive display name.
- Each pairing transition updates **both** sessions symmetrically. On `leave_pair` or disconnect, the other side gets `peer_disconnected` if the two were paired, or `pair_rejected` if the request was still pending.
- Tests use the in-process Starlette `TestClient` against the module-level `manager` and clear it in an autouse fixture.

### Frontend (`frontend/src/`)
There are three layers. Services are module singletons, Zustand stores orchestrate them, and components only read stores.
- `services/signaling.service.ts` handles the WebSocket. It always connects to `wss://<host>/ws` (a secure context is required) and reconnects with exponential backoff from 1 s to 30 s.
- `services/webrtc.service.ts` owns `RTCPeerConnection`. Unrecoverable setup/SDP failures go to `onError` listeners (the connection store leaves the pair). The initiator, set by `pair_accepted.initiator`, creates two ordered channels: `p2p-control` carries JSON `ControlMessage`s and `p2p-data` carries binary chunks. ICE candidates that arrive early are queued. Send backpressure pauses above 512 KB buffered and resumes below 64 KB. Chunks are at most `min(64 KiB, sctp.maxMessageSize)`.
- `services/storageWriter.ts` defines `IStorageWriter`. `DirectDiskWriter` uses the File System Access API with an 8 MB queue backpressure and handles only the first file of an offer. `MemoryWriter` builds a Blob and triggers a download, and is used for every later file and in browsers without that API.
- `stores/useConnectionStore.ts` maps signaling messages to pair state and starts WebRTC. It also handles WebRTC connection loss: a 6 s grace period on `disconnected`, and an immediate `leave_pair` plus transfer reset on `failed`. Errors are stored as keys of `translations.errors` (never as text) and translated at render time; `signalingService.send()` returns false when the socket is down and callers must surface that.
- `stores/useTransferStore.ts` runs the file-transfer protocol over the control channel: `file_offer`, then `file_accept` or `file_reject`, then sequential streaming with one chunk read ahead. After the data buffer drains, the sender sends `file_complete{totalBytes}`. The receiver finalizes only when all bytes have arrived (15 s trailing timeout) and replies `file_ack`. The sender marks a file completed only on `file_ack` with status `ok` (20 s timeout). `transfer_cancel` (per `offerId`) aborts either side. Any failure ends the whole batch on both sides. File IDs are `offerId:index`.
- Message types live in `types/signaling.types.ts` (must match `backend/src/backend/schemas.py`) and `types/transfer.types.ts`.
- i18n: `i18n/translations.ts` (es/en, `format()` for `{placeholders}`), with the choice persisted in `localStorage` under `p2p_app_language`.
- Logging: always use `utils/logger.ts`. Production logs only warn/error (debug output contains IP addresses); `localStorage.setItem('p2p_debug', '1')` enables full logs.
- UI: prompts use `components/ui/Modal.tsx` (native `<dialog>`); progress uses `<progress class="transfer-progress">`.

### Deployment
nginx in the frontend image (`frontend/nginx/default.conf`) serves `dist/`, terminates HTTPS, sets the CSP and security headers (`frontend/nginx/security-headers.conf`), and proxies `/ws` and `/health` to `backend:8000`. A CSP change is needed for any new external origin. TLS: `frontend/nginx/40-tls-certificate.sh` generates a self-signed certificate at startup and switches to the Let's Encrypt certificate (and reloads nginx) once the `certbot` service in `deploy/compose.prod.yml` obtains or renews it for `SITE_ADDRESS`. The backend port is only exposed inside the compose network; run one backend instance (state is in memory).

CI/CD: `.github/workflows/ci-cd.yml` runs backend and frontend checks plus the no-TURN grep on every PR. On push to `master` it assumes the IAM role `rialtosend-github-deploy` through GitHub OIDC (`production` environment variables, no secrets), pushes images to ECR `rialtosend/{backend,frontend}` (`sha-<commit>`, `latest`) and deploys `deploy/compose.prod.yml` to `/opt/rialtosend` on EC2 with an SSM `AWS-RunShellScript` command (no SSH), followed by a `/health` smoke test. IAM policies live in `deploy/iam/`.

## Frontend conventions (`.agents/rules/`)
- React 19: pass `ref` as a prop (no `forwardRef`), use explicit imports, write conditional JSX as `cond ? <X/> : null` instead of `&&`, use stable keys, and clean up effects.
- Tailwind v4: configured in CSS (no `tailwind.config`), use `cn()` from `utils/cn.ts` for conditional classes, no inline styles.
- TypeScript: strict typing.
