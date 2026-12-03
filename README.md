# StudyHub

A collaborative **Study Group and Resource Hub** built with the MERN stack (MongoDB, Express, React, Node.js) and Socket.io. Students can create or join subject rooms, share notes/links/files, upvote and bookmark resources, run full-text searches, chat in real time, and study together with a server-synchronized Pomodoro timer.

---

## Architecture

```text
+-------------------------------------------------------------------+
|                        React + Vite Client                        |
|  React Router | TanStack Query | AuthContext | SocketContext      |
|  Pages: Auth, Dashboard, Room (Resources, Chat, Pomodoro, Members)|
+---------------------------------+---------------------------------+
                                  |
          HTTPS REST (/api/*)     |     WebSocket (Socket.io + JWT)
                                  v
+-------------------------------------------------------------------+
|                     Express + Socket.io Server                    |
|  Helmet | CORS | Rate Limit | Zod Validation | Multer Uploads     |
|  Controllers: auth, rooms, resources, bookmarks, search, messages |
|  Sockets: presence (multi-tab), chat (persisted), timer (synced)  |
+---------------------------------+---------------------------------+
                                  |
                             Mongoose ODM
                                  v
+-------------------------------------------------------------------+
|                           MongoDB Atlas                           |
|  Collections: User, Room, Resource, Vote, Bookmark, Message,      |
|               TimerState                                          |
+-------------------------------------------------------------------+
```

### Pomodoro Sync Design
- The **server** is the single source of truth (`TimerState` collection + in-memory phase timeout).
- On `timer:start` / `timer:resume`, the server stores `startedAtServer` and `durationMs` and broadcasts `timer:state` with `serverNow`.
- Clients compute `offset = serverNow - Date.now()` and render remaining time as `durationMs - (Date.now() + offset - startedAtServer)`.
- `setInterval` on the client is used **only** to trigger UI re-renders, never to count down seconds.
- On server restart, `rebuildTimerTimeouts(io)` restores active phase timers from MongoDB.

---

## Local Setup

### Prerequisites
- Node.js LTS (v20+ / v24 tested)
- MongoDB Atlas URI or local MongoDB instance

### 1. Server Setup
```bash
cd studyhub/server
cp .env.example .env
# Edit .env with your MONGODB_URI and strong JWT secrets
npm install
npm run seed   # Optional: seeds demo users & rooms
npm run dev
```

### 2. Client Setup
```bash
cd studyhub/client
cp .env.example .env
npm install
npm run dev
```

---

## Environment Variables

### Server (`studyhub/server/.env`)
| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB connection string (required in prod) | `mongodb://127.0.0.1:27017/studyhub` |
| `CLIENT_ORIGIN` | Allowed CORS origin for client | `http://localhost:5173` |
| `JWT_ACCESS_SECRET` | Secret for short-lived access JWTs (required in prod) | dev fallback |
| `JWT_REFRESH_SECRET` | Secret for `httpOnly` refresh cookie JWTs (required in prod) | dev fallback |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL | `7d` |
| `BCRYPT_ROUNDS` | Bcrypt cost factor | `12` |

### Client (`studyhub/client/.env`)
| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | Backend REST API base URL | `http://localhost:5000/api` |
| `VITE_SOCKET_URL` | Backend Socket.io server URL | `http://localhost:5000` |

---

## API & Socket Summary

All REST endpoints are prefixed with `/api` and return errors as `{ error: { code, message, details? } }`.

- **Health**: `GET /api/health`
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Rooms**: `POST /api/rooms`, `GET /api/rooms`, `GET /api/rooms/:id`, `POST /api/rooms/:id/join`, `POST /api/rooms/:id/leave`, `PATCH /api/rooms/:id`, `DELETE /api/rooms/:id`
- **Resources**: `POST /api/rooms/:roomId/resources`, `GET /api/rooms/:roomId/resources`, `GET /api/resources/:id`, `PATCH /api/resources/:id`, `DELETE /api/resources/:id`
- **Votes & Bookmarks**: `PUT/DELETE /api/resources/:id/vote`, `PUT/DELETE /api/resources/:id/bookmark`, `GET /api/me/bookmarks`
- **Search**: `GET /api/rooms/:roomId/search?q=...&tags=...`
- **Messages**: `GET /api/rooms/:roomId/messages?before=<cursor>&limit=30`
- **Socket.io Events**:
  - Handshake JWT auth (`auth: { token }`)
  - `room:join`, `room:leave`, `presence:update`
  - `chat:send`, `chat:message`, `chat:typing`
  - `timer:start`, `timer:pause`, `timer:resume`, `timer:reset`, `timer:state`

---

## Testing & Quality Checks

```bash
# Server (Jest + Supertest + mongodb-memory-server)
cd studyhub/server
npm run lint
npm run format:check
npm test

# Client (Vitest + React Testing Library + Vite build)
cd studyhub/client
npm run lint
npm run format:check
npm test
npm run build
```

---

## Deployment Notes (MongoDB Atlas + Render + Vercel)

1. **MongoDB Atlas**:
   - Create a cluster, database user, and network access rule.
   - Copy the `mongodb+srv://...` connection string into `MONGODB_URI`.
2. **Backend on Render** (Web Service):
   - Root directory: `studyhub/server`
   - Build command: `npm install`
   - Start command: `npm start`
   - Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app`.
   - Note: `app.set('trust proxy', 1)` is already enabled for Render's reverse proxy, and refresh cookies use `secure: true` in production.
   - Note on file uploads: Render's ephemeral disk resets on redeploy; for persistent file storage in production, swap `multer.diskStorage` for an S3-compatible bucket or Render Persistent Disk.
3. **Frontend on Vercel**:
   - Root directory: `studyhub/client`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Set `VITE_API_URL=https://<your-render-service>.onrender.com/api` and `VITE_SOCKET_URL=https://<your-render-service>.onrender.com`.
