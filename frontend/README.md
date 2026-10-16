# P2P Transfer Frontend

A modern, fast, and resumable peer-to-peer file transfer web application powered by **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS**.

## Features & Goals
- **Easy Connection**: Instant room code pairing and WebRTC signaling with FastAPI backend.
- **Resumable Transfers**: Chunk-based file streaming via WebRTC `RTCDataChannel`, tracking received chunk offsets to prevent re-transferring already received data upon reconnection.
- **Direct & Secure**: Client-to-client transfer encrypted with WebSockets only used for signaling exchange (SDP/ICE).

## Tech Stack
- **Library**: React 19 + TypeScript
- **Bundler**: Vite
- **Styling**: Tailwind CSS v4
- **State Management**: Zustand
- **Icons**: Lucide React

## Getting Started

Make sure Node.js is active (managed by `fnm` in your shell):

```bash
cd frontend
npm install
npm run dev
```

The development server proxies `/api` and `/ws` to the FastAPI backend running on port `8000`.
