# Architecture

## Moving pieces and how they talk to each other
- **Browser SPA (`client/`)**: Built with React, TypeScript, React Router, TanStack Query, Tailwind CSS, and Recharts. Talks exclusively to `/api/*` via `fetch(..., { credentials: 'include' })`.
- **REST API (`server/`)**: Built with Node.js, TypeScript, Express, Zod, and `pg`. Uses cookie-based JWT authentication (`harbor_token` `httpOnly` cookie), role middleware (`requireAuth`, `requireRole('coordinator')`), and transactional service modules (`shiftService.ts`, `programService.ts`).
- **Database (`PostgreSQL`)**: Stores users, programs, memberships, shifts, signups, append-only shift events, and alert dismissals. Enforces structural invariants via `CHECK` constraints, partial unique indexes, a `btree_gist` exclusion constraint (`excl_signups_volunteer_time_overlap`), and a `BEFORE UPDATE OR DELETE` trigger on `shift_events`.

## Where each piece runs
- **Development**: Vite dev server on `http://localhost:5173` proxies `/api/*` to Express on `http://localhost:3001`, connected to PostgreSQL via `DATABASE_URL`.
- **Production (Live Free-Tier Topology)**:
  - SPA deployed as static assets on **Vercel** (`https://volunteer-management-platform-six.vercel.app/`) with `client/vercel.json` rewriting `/api/*` to **Render** so the `httpOnly` auth cookie remains same-origin.
  - Express API deployed as a Web Service on **Render** (`https://volunteer-management-platform.onrender.com/`) with build dependencies (`typescript`, `@types/*`, `vite`) included in `dependencies` for `NODE_ENV=production` builds.
  - PostgreSQL hosted on **Neon** (`DATABASE_URL` pooled for API requests, `DIRECT_URL` for migrations), configured with `ORG_TIMEZONE=Asia/Kolkata`.

## Representative request path end to end: `POST /api/shifts/:id/signups`
1. The user clicks **Sign Up** on `SchedulePage` or `ShiftDetailPage`, triggering `api.signupShift(shiftId)` with the `harbor_token` `httpOnly` cookie.
2. Express runs `requireAuth` (verifies JWT and attaches `req.user`), validates the optional `volunteerId` body with Zod, and delegates to `createSignup` in `server/src/services/shiftService.ts`.
3. `createSignup` opens a PostgreSQL transaction and locks the target row with `SELECT ... FROM shifts JOIN programs ... FOR UPDATE OF s`.
4. The service verifies program membership in `program_members`, confirms the program is not archived and the shift is not closed, counts active signups, and rejects if `activeCount >= required_headcount`.
5. It inserts into `signups` with `time_range = tstzrange(starts_at, ends_at, '[)')`. If a concurrent transaction inserted an overlapping signup for the same volunteer in any program, Postgres raises `23P01` (`excl_signups_volunteer_time_overlap`), which rolls back the transaction and returns `409 Conflict`.
6. In the same transaction, `signup` and (when fill state changes) `state_changed` rows are appended to `shift_events`.
7. After `COMMIT`, the API returns `{ signupId, fillState, activeSignups }` (`201`), and TanStack Query invalidates `['shifts']`, `['shift', id]`, `['dashboard']`, and `['alerts']`.

## What I decided not to build (and why)
- **All 9 stretch ideas** (automated reminders, waitlists, availability suggestions, group signups, public signup page, hour milestones, mobile check-in, substitute requests, multi-language descriptions) were deliberately left out so the 10 core requirements and database/concurrency guarantees could be built and verified thoroughly.
- **Materialized `active_count` counter column on `shifts`**: Kept fill state dynamically computed from `signups` in SQL so there is zero risk of count drift at current scale; documented the cached-counter migration path in `docs/schema.md` for 100x scale.
- **Trigram (`pg_trgm`) GIN indexes on `programs.name` and `shifts.location`**: Deferred until search latency warrants the write overhead.
