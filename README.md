# CakePing — Discord Birthday Bot & Admin Console

CakePing is a full-stack Discord birthday bot and admin management dashboard built with **React**, **Express**, **PostgreSQL (Drizzle ORM)**, **Redis**, **Discord.js**, and **Firebase Auth + JWT Session Management**.

---

## Key Capabilities

- **Birthday Schedule & Global Time Zones**: Tracks every server member’s birth date with individual UTC timezone offsets (`UTC-12:00` through `UTC+13:00`, including half-hour offsets like `UTC+05:30` and leap-year Feb 29 handling).
- **Bulk Collation & Deduplication**: Imports and normalizes existing member lists from CSV, TSV, JSON arrays, or mixed Discord text formats (`@user - Nov 28 (EST)`, `alice, 1998-04-15, UTC-05:00`) with preview diagnostics and `overwrite` / `skip` conflict policies.
- **Upcoming & Day-Of Notifications**: Evaluates every member’s local calendar day and configured delivery hour, dispatching upcoming reminders and day-of celebrations to customizable Discord channels without sending duplicate yearly alerts.
- **Discord Slash Commands (`/birthday`)**: Supports `/birthday set`, `/birthday panel`, `/birthday upcoming`, `/birthday list`, `/birthday remove`, `/birthday channel`, `/birthday import`, and `/birthday check` both live in Discord and via the dashboard’s interactive Slash Command Console.
- **Member Self-Service Interfaces (No Slash Commands Required)**:
  - **In-Discord Button & Native Popup Form**: Post a pinned-ready Discord card via `/birthday panel` or the **Member Forms** tab. Members click **Add / Update My Birthday** to open Discord’s native popup modal (`ModalBuilder`) or **Remove My Birthday** directly in chat.
  - **Shareable Member Web Form (`/submit/:slug`)**: Each server receives a unique, rotatable public submission link with browser time zone auto-detection, per-IP rate limiting, and an optional **Require Admin Approval** queue.
- **PostgreSQL + Redis Caching**: Persists users, guild configurations, birthdays, member submissions, notification deliveries, and structured service logs in PostgreSQL while caching frequent reads in Redis (with automatic in-memory TTL fallback when `REDIS_URL` is unset).
- **Authentication & JWT Sessions**: Verifies Google Sign-In via Firebase Authentication, issues signed 8-hour HS256 JWT sessions stored strictly in client memory, and supports session rotation and Redis-backed token revocation on sign-out.
- **Structured Error & Service Logging**: Logs API, database, scheduler, import, auth, and Discord bot events with automatic redaction of sensitive keys and persists entries to `service_logs`.

---

## Architecture Overview

```
├── server.ts                      # Express + Vite dev/prod server, Discord bot & hourly sweep bootstrap
├── src/
│   ├── app.ts                     # Express REST API routes & Zod validation
│   ├── db/
│   │   ├── schema.ts              # Drizzle PostgreSQL schema (5 relational tables)
│   │   ├── drizzle.config.ts      # Drizzle Kit migration config (SQL_ADMIN_USER)
│   │   ├── index.ts               # pg.Pool Object Method connection pool
│   │   ├── users.ts               # User profile upsert helpers
│   │   └── repository.ts          # Cache-aside PostgreSQL data access layer
│   ├── middleware/
│   │   └── auth.ts                # Bearer JWT & Firebase ID token verification
│   ├── services/
│   │   ├── birthdayEngine.ts      # Date/timezone parser, bulk collation, countdown & templates
│   │   ├── cache.ts               # ioredis client with graceful in-memory TTL fallback
│   │   ├── discordBot.ts          # discord.js client, slash command registration & execution
│   │   ├── jwtSession.ts          # HS256 JWT signing, verification & revocation blocklist
│   │   ├── logger.ts              # Structured JSON logger with secret redaction & DB persistence
│   │   └── scheduler.ts           # Timezone-aware upcoming & day-of notification sweep
│   ├── context/AuthContext.tsx    # Firebase Google Sign-In & in-memory JWT session state
│   └── components/                # Admin dashboard views (Schedule, Collate, Channels, Commands, Logs, Auth)
├── tests/                         # Vitest unit & Supertest API integration test suite
├── Dockerfile                     # Multi-stage Node 22 Alpine container image
└── docker-compose.yml             # App + PostgreSQL 16 + Redis 7 orchestration
```

---

## Environment Variables

Configure these in Secrets (for cloud deployment) or `.env` (for local Docker development):

| Variable | Required | Description |
| --- | --- | --- |
| `SQL_HOST` | Yes | PostgreSQL host or Cloud SQL Unix socket path |
| `SQL_DB_NAME` | Yes | PostgreSQL database name |
| `SQL_USER` | Yes | Application DB user (read/write) |
| `SQL_PASSWORD` | Yes | Application DB password |
| `SQL_ADMIN_USER` | Migrations | Admin DB user for `drizzle-kit` |
| `SQL_ADMIN_PASSWORD` | Migrations | Admin DB password for `drizzle-kit` |
| `REDIS_URL` | Optional | Redis connection URI (e.g. `redis://redis:6379`). Falls back to in-memory TTL cache if omitted. |
| `JWT_SECRET` | Recommended | Secret (16+ chars) used to sign JWT session tokens. Defaults to an ephemeral per-process key if unset. |
| `DISCORD_BOT_TOKEN` | Optional | Discord Bot Token from Discord Developer Portal. Enables live Gateway & channel delivery. |
| `DISCORD_CLIENT_ID` | Optional | Discord Application Client ID for registering `/birthday` slash commands. |

---

## Discord Bot Setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and create an application.
2. Under **Bot**, create a bot token and copy it into `DISCORD_BOT_TOKEN`.
3. Under **OAuth2 → URL Generator**, select scopes `bot` and `applications.commands` and permissions `Send Messages`, `Embed Links`, and `View Channel`.
4. Invite the bot to your Discord server, copy your Server ID and Target Channel ID (Developer Mode enabled in Discord), and enter them in **Channels & Alerts**.
5. Copy the Application ID into `DISCORD_CLIENT_ID`. On server startup, CakePing automatically registers `/birthday` slash commands.

---

## Containerized Deployment (Docker)

```bash
# Start CakePing + PostgreSQL 16 + Redis 7
docker compose up --build -d

# Push Drizzle PostgreSQL schema
docker compose exec app npx drizzle-kit push --config=src/db/drizzle.config.ts

# Check service health
curl http://localhost:3000/api/health
```

---

## Development & Testing

```bash
# Install dependencies
npm install

# Run full-stack development server (port 3000)
npm run dev

# Run TypeScript type check
npm run lint

# Run unit and integration test suite
npm test

# Production build
npm run build
```
