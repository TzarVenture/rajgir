# Rajgir Marathon Digital Platform

Unified enterprise repository for the Rajgir Marathon platform, featuring a decoupled **Next.js 16 (Frontend)** and **NestJS (Backend REST API)** architecture.

---

## Architecture Overview

```text
rajgir/
├── frontend/               # Next.js 16 (App Router, Tailwind, SSR, Coming Soon)
│   ├── app/                # Public pages, runner registration wizard, admin UI
│   ├── components/         # Shared UI components
│   ├── lib/api.ts          # Type-safe API client targeting the NestJS backend
│   ├── middleware.ts       # Coming Soon stealth mode & domain canonicalization
│   └── Dockerfile          # Production multi-stage Docker build
│
├── backend/                # NestJS 10 (Core REST API & Microservice Transport)
│   ├── src/                # Modules: runners, volunteers, influencers, admin, health
│   ├── prisma/             # PostgreSQL Schema & Migrations (Supabase Cloud)
│   └── Dockerfile          # Production multi-stage Docker build
│
└── docker-compose.yml      # Orchestration for local development & VPS Dokploy
```

---

## Getting Started Locally

### 1. Backend Service (NestJS API)
```bash
cd backend
npm install          # also generates the Prisma client
npm run start:dev    # applies pending database migrations, then starts the API
```

**Changing the database schema** (never run `prisma db push`):
1. Edit `backend/prisma/schema.prisma`.
2. `npm run db:migration -- short_name` writes the SQL to `backend/prisma/migrations/`. Review it and commit it with the code.
3. Nothing else: `npm run start:dev` and every deploy apply it automatically. `npm run db:check` reports any drift between the database and the schema.

- **API Base:** `http://localhost:4000/api/v1`
- **Swagger Documentation:** `http://localhost:4000/api/docs`
- **Health Check:** `http://localhost:4000/api/v1/health`

### 2. Frontend Application (Next.js)
```bash
cd frontend
npm install
npm run dev
```
- **Web App:** `http://localhost:3000`

### 3. Tests
```bash
cd backend  && npm test                       # auth API over HTTP (fake Supabase/Prisma), route exposure
cd frontend && npm test                       # auth library unit tests
cd frontend && npm run build && npm run test:e2e   # full login/refresh/logout journeys vs. a mock API
```
None of the tests touch Supabase or the database. Backend tests that need real PostgreSQL behaviour
(row locks, unique races, cascades) run only when `TEST_DATABASE_URL` points at a **throwaway**
database with the migrations applied; they are skipped otherwise. Never point it at a shared database.

---

## Race Categories and "Choose My Race Later"

- **Race categories** are managed by staff in the admin console (Events) and stored in `race_categories`.
  Each one can have a **registration window** (`registration_opens_at` / `registration_closes_at`,
  entered in IST, either side optional). Outside the window, when paused, or when full, a race stays
  visible but cannot be booked. The API enforces this under the category row lock; the website shows
  "Opens 1 Jan 2027", "Registration closed" or "Sold out".
- **Choose later:** a runner can register without a race (always possible, and the only option when no
  race is open). Their details are saved in `runner_drafts`; they have no registration number, bib or
  payment yet. In the runner portal they pick a race at `/dashboard/runner/race`
  (`POST /runners/me/race`) and pay for it.
- A runner is registered only once payment succeeds. Choosing a race saves a `runner_checkouts` row, which
  holds no place; `PaymentsService.markOrderPaid` (browser verify or webhook) creates the
  `runner_registrations` entry. Someone who pays is registered even if the race filled meanwhile.
  `RAZORPAY_WEBHOOK_SECRET` must be set, or a browser closed after paying leaves no registration.
- Staff see how many runners have not chosen a race on the admin dashboard, and can send them a
  campaign (audience "Runners who have not chosen a race yet").

---

## Authentication Architecture

One system, one source of truth:

- **Identity & credentials:** Supabase Auth, used only by the NestJS API (`backend/src/modules/auth`).
  Accounts are created in exactly one place, `POST /auth/signup` (Supabase identity + `users` row),
  then email verification, then registrations through authenticated endpoints.
- **Authorization:** the API authenticates *every* route by default (global `SupabaseAuthGuard`);
  only routes marked `@Public()` skip it (the list is pinned by `backend/test/routes.spec.ts`).
  `@Roles(...)` adds role checks (global `RolesGuard`). Guard order: rate limit, authenticate, roles.
- **Session:** a single httpOnly cookie (`rajgir_session`) on the frontend holding the API's tokens
  (`frontend/src/lib/auth/cookie.ts`). The browser never sees tokens and never calls the API directly.
- **Frontend auth module:** `frontend/src/lib/auth/session.ts`. Pages use `getCurrentUser()` (display)
  or `requireUser()` (protected); server actions use `authContext()`. The middleware is the only
  place tokens are refreshed.
- **Failure rules:** only an API `401` ends a session (cookie cleared via `/auth/signout`). Outages,
  timeouts and rate limits show a retryable error and keep the user signed in.

---

## Dokploy Deployment Configuration (Hostinger VPS)

In your Dokploy Dashboard on the VPS, set up two independent applications from the `main` branch of this repository:

1. **Frontend Service (`rajgir-frontend`):**
   - **Base Directory:** `frontend`
   - **Port:** `3000`
   - **Domain:** `rajgirmarathon.com`, `www.rajgirmarathon.com`, `rajgir.org`
   - **Environment:** `COMING_SOON=true`, `NEXT_PUBLIC_API_URL=https://api.rajgirmarathon.com`,
     `API_URL` (internal address of the backend, e.g. `http://rajgir-backend:4000/api/v1`),
     `INTERNAL_API_SECRET` (same value as the backend)

2. **Backend Service (`rajgir-backend`):**
   - **Base Directory:** `backend`
   - **Port:** `4000`
   - **Domain:** `api.rajgirmarathon.com`
   - **Environment:** `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` (required: every
     sign-in and session check uses it), `SUPABASE_SERVICE_ROLE_KEY`, `FRONTEND_URL`, `CORS_ORIGIN`,
     `INTERNAL_API_SECRET` (same value as the frontend), optional `TRUST_PROXY` (see `backend/.env.example`)
