# P2P Transfer Frontend

React 19 + TypeScript client that sends files directly between two browsers over WebRTC data channels. The FastAPI backend handles presence, pairing and signaling only; file bytes never reach it.

## How it works
- **Pairing**: each browser gets an alias such as `Red Strawberry#2233`. Enter the other browser's alias (or session ID) to send a pairing request; the other side must accept.
- **Direct connection only**: STUN is used for discovery and no TURN relay is configured. If the two networks do not allow a direct route (for example some carrier-grade or symmetric NATs), the connection fails with an error.
- **Transfers**: the receiver approves each offer. Files are sent one at a time in chunks of up to 64 KiB, and each file is confirmed byte-for-byte before it is marked completed. Interrupted transfers are not resumed.
- **Storage**: in Chromium-based browsers over HTTPS, the first file of an offer streams to a location chosen with the save dialog. Other files, and every file in browsers without the File System Access API, are buffered in memory and downloaded on completion, so very large files in memory mode can exhaust the tab.

Behavior is specified in [`openspec/specs/`](../openspec/specs/).

## Tech stack
React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Lucide icons, Vitest.

## Development

Servers and builds run through Docker (see the root `docker-compose.yml`). On the host, only static checks and tests:

```bash
cd frontend
npm ci
npx tsc -b       # type check
npm test         # vitest
```

`npm run dev` starts Vite on port 5173 with a self-signed certificate and proxies `/ws` to the backend on port 8000. A secure context (HTTPS) is required: the client always connects to `wss://<host>/ws`.
