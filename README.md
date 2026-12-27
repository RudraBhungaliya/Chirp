# Chirp 🐥

A real-time messenger built with **React 19**, **Tailwind CSS v4**, **Node.js/Express**, **Socket.IO** and **MongoDB**, with Chirpy the helper bird on board.

## Features

- **Messaging**: replies, reactions, edits, forwarding, stars, delete for me or everyone, disappearing messages, formatting (`*bold*`, `_italic_`, `~strike~`, `` `code` ``), drafts and search.
- **Media**: photos, videos, audio and documents with captions, drag and drop, paste, camera capture, and voice messages with waveforms.
- **Receipts and presence**: sent, delivered and read ticks, per-person message info, typing and recording indicators, last seen.
- **Groups**: admins, member management, permissions, photo and description.
- **Status**: text, photo and video updates that vanish after 24 hours, with viewers and replies.
- **Calls**: one-to-one voice and video over WebRTC.
- **Your chats**: pin, archive, mute, mark unread, clear, block, privacy settings, light and dark themes, desktop notifications.
- **Chirpy**: a draggable bird that chirps and answers questions about using the app.

## How messages stay in sync

1. **Sending** goes through an outbox saved in IndexedDB. Each message has a client-generated ID, so a retry after a dropped connection can never create a duplicate, and each chat's queue is sent in order.
2. **The server** has one path for creating messages (`services/messages.js`). It stores the message, then pushes it to every device of every member.
3. **Receipts** are tracked per recipient. The ticks reflect the slowest one.
4. **After reconnecting**, the client asks `/api/message/sync` for everything that changed since it was last in sync.

```mermaid
graph TD
    UI[React UI] --> Store[Local store + IndexedDB outbox]
    Store -->|REST: send, history, sync, uploads| API[Express]
    API --> DB[(MongoDB + GridFS)]
    API -->|events| Socket[Socket.IO]
    Socket -->|messages, receipts, presence, call signalling| Store
    Store <-->|WebRTC audio and video| Peer[Other browser]
```

## Project layout

| Path | Contents |
| :--- | :--- |
| `server/services` | Messages, chats, media storage, expiry |
| `server/realtime` | Socket gateway, events between instances, call signalling |
| `api` | Entry point for Vercel |
| `server/controllers`, `server/routes` | REST API |
| `client/src/state` | Store, sync engine, calls, notifications |
| `client/src/components` | Screens, chat view, Chirpy |

## Good to know

- Traffic is protected by HTTPS when you deploy behind it. Messages are **not** end-to-end encrypted: the server can read them.
- Media links are signed, so a file can only be opened by someone who was given its link.
- Presence and calls live in MongoDB. To run several server processes, set `CLUSTER=true`; events then travel between them through a change stream, which needs a replica set (Atlas is one).
- Files over 4 MB are uploaded in parts, and an interrupted upload continues where it stopped.
- Calls and voice messages need HTTPS, except on `localhost`.
- Everyone who signs up appears in the New chat list.

## 🔑 Environment Variables Specification

### Server Environment Variables (`server/.env`)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `PORT` | No | `5001` | Port the Express/Socket.IO backend listens on. Defaults to `5001` to prevent macOS AirPlay conflicts. |
| `NODE_ENV` | No | `development` | Environment mode (`development` or `production`). |
| `MONGO_URI` | **Yes** | `mongodb://127.0.0.1:27017/chirp` | MongoDB connection URI (e.g. MongoDB Atlas cluster string or local Docker container). |
| `JWT_SECRET` | **Yes** (Prod) | dev-only fallback | High-entropy secret key for signing JSON Web Tokens. |
| `JWT_EXPIRES_IN` | No | `7d` | Token expiration period (`7d`, `24h`, `30d`). |
| `GOOGLE_CLIENT_ID` | No | `""` | Google OAuth 2.0 Web Client ID from Google Cloud Console. |
| `ALLOWED_ORIGINS` | No | `http://localhost:5173,...` | Comma-delimited list of trusted client origins for CORS and Socket.IO. |
| `MAX_FILE_SIZE_MB` | No | `2048` | Maximum attachment size in megabytes. Files live in MongoDB, so mind your storage plan. |
| `CLUSTER` | No | `false` | `true` when several server processes share the database. Always on at Vercel. |
| `ENABLE_DEV_LOGIN` | No | `false` | `true` adds password-less test accounts to the sign-in screen. Ignored in production. |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | No | `""` | TURN relay for calls between networks that block direct connections. |

### Client Environment Variables (`client/.env`)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `VITE_API_URL` | No | `http://localhost:5001` | Full backend REST API URL. Proxied by Vite in dev mode. |
| `VITE_SOCKET_URL` | No | `http://localhost:5001` | WebSocket gateway URL for Socket.IO real-time events. |
| `VITE_GOOGLE_CLIENT_ID` | No | `""` | Google OAuth Web Client ID (matches server). |

---

## ⚙️ Setup & Installation

### Quick Start (Single Command)
Install dependencies and run both frontend and backend concurrently from the root directory:
```bash
# 1. Install workspace dependencies
pnpm install

# 2. Run both server (port 5001) & client (port 5173) in dev mode
pnpm dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

> [!NOTE]
> The backend runs on port `5001` by default to prevent port conflicts with macOS ControlCenter / AirPlay on port `5000`.

### Database Configuration (MongoDB)
Set your `MONGO_URI` in `server/.env`:
```env
MONGO_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/Chirp
```
Or start a local MongoDB instance with Docker:
```bash
docker compose up -d
```

### 1. Server Configuration
Navigate to the server directory:
```bash
cd server
pnpm install
```
Create a `.env` file in the `server/` directory (or use default created from `.env.example`):
```env
PORT=5001
MONGO_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/Chirp
JWT_SECRET=your_jwt_secret_key
GOOGLE_CLIENT_ID=your_google_oauth_client_id
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000
```
Start the backend server:
```bash
pnpm dev
```

### 2. Client Configuration
Navigate to the client directory:
```bash
cd ../client
pnpm install
```
Create a `.env` file in the `client/` directory:
```env
VITE_API_URL=http://localhost:5001
VITE_SOCKET_URL=http://localhost:5001
VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id
```
Start the frontend application:
```bash
pnpm dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

## Deploying to Vercel

`vercel.json` deploys everything as one project: the client as static files, and the whole server (REST and Socket.IO) as the function in `api/index.js`.

1. **Root Directory**: leave it empty (Settings → Build and Deployment), so that both `client` and `server` are included.
2. **Environment variables**: `MONGO_URI`, `JWT_SECRET` (`openssl rand -base64 32`), `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` and `MAX_FILE_SIZE_MB`. `ALLOWED_ORIGINS` and the `VITE_*_URL` variables are not needed, because the client and API share a domain.
3. **MongoDB Atlas**: allow access from anywhere (`0.0.0.0/0`), as Vercel has no fixed addresses. Use a strong database password.
4. **Google Cloud Console**: add the site's address to the OAuth client's authorised JavaScript origins.

The function runs in Mumbai (`bom1`); change `regions` in `vercel.json` if your database is elsewhere. Vercel closes each socket after 5 minutes at most. The client reconnects and catches up by itself, and calls carry on.

`vercel dev` does not pass WebSockets on to the function, so use `pnpm dev` for local work.

## Tests

```bash
pnpm test
```
Runs the API and socket tests, including two servers sharing one database, against a temporary in-memory MongoDB. They never touch the database in `server/.env`.
