# Submission

## Links

- **GitHub repository:** https://github.com/Abhishek024604/Volunteer_Management_Platform
- **Live application:** https://volunteer-management-platform-six.vercel.app/

## Notes for the reviewer

- If hosted on free tiers (Render + Neon), the API and database sleep when idle; the first request after inactivity can take up to a minute to wake.
- All business rules (role enforcement, capacity locking, overlap exclusion, derived fill states, append-only shift history, and alert resurrection) are enforced server-side and in PostgreSQL, verified by `npm test`.
- `design-ideas/` contains the Harbor UI design system and linked HTML prototypes built from the Dribbble schedule reference before implementing the React application.
- Includes a startup `SplashScreen`, `/signup` volunteer self-registration, one-click demo credential login on `/login`, coordinator role management (`Promote to Coordinator` / `Set as Volunteer` / `+ Add Coordinator`), and an interactive in-app `/guide` walkthrough.

## Demo credentials

| Role | Name | Email | Password | Program Memberships |
|------|------|-------|----------|---------------------|
| Coordinator | Maya Lin | `maya@harbor.org` | `coordinator123` | All programs (admin) |
| Volunteer | Jordan Reed | `jordan@harbor.org` | `volunteer123` | Community Food Pantry, Weekend Trail Cleanup |
| Volunteer | Priya Nair | `priya@harbor.org` | `volunteer123` | Community Food Pantry, Youth Tutoring Drive |
| Volunteer | Marcus Vance | `marcus@harbor.org` | `volunteer123` | Community Food Pantry, Senior Meal Delivery |
| Volunteer | Hannah Kim | `hannah@harbor.org` | `volunteer123` | Youth Tutoring Drive |
| Volunteer | Liam Grant | `liam@harbor.org` | `volunteer123` | Weekend Trail Cleanup, Senior Meal Delivery |
| Volunteer | Devon Brooks | `devon@harbor.org` | `volunteer123` | Community Food Pantry (0 hours baseline) |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, Recharts | Fast SPA with clean query invalidation and responsive charts |
| Backend | Node.js, TypeScript, Express, Zod, Luxon, bcryptjs, jsonwebtoken | Explicit transactional service layer and strict input validation |
| Database | PostgreSQL (`pg`, `btree_gist`) | Supports half-open `TSTZRANGE` overlap exclusion constraints, `FOR UPDATE` row locks, and append-only triggers |
| Hosting | Vercel (SPA) + Render (API) + Neon (Postgres) | Free tiers; Vercel `/api/*` rewrite keeps the `httpOnly` auth cookie same-origin |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email/password login + `/signup`, `httpOnly` JWT cookie, server-enforced roles, live `/api/auth/me` role sync, coordinator promote/demote/create, 404 on non-member resources |
| 2 | Programs | Done | Create, edit, archive, and restore programs; archived programs hidden from default views while preserving shifts/history |
| 3 | Shifts inside programs | Done | Date, start time, duration, location, required headcount (`CHECK > 0`), coordinator edit & soft-delete |
| 4 | Shift lifecycle with rules | Done | Derived fill states (`Open -> Partially Filled -> Filled -> Closed`), `FOR UPDATE` capacity lock, `btree_gist` overlap exclusion, close-after-`ends_at` lock |
| 5 | Program membership | Done | M:N `program_members`, coordinator add/remove (with upcoming-signup guard), member-only visibility |
| 6 | Finding shifts | Done | 100% SQL search (`q`), program/state/date filters, sorting (`date`, `start_time`, `fill_state`), and pagination with total match count |
| 7 | Recurring schedule & CSV | Done | Weekly recurring shift generator with holiday exclusions, `ON CONFLICT DO NOTHING` deduplication, dry-run preview, and formula-escaped roster CSV |
| 8 | Dashboard | Done | Weekly headline KPIs, fill-state & program breakdowns, and zero-filled 8-week signup bar chart |
| 9 | History you cannot rewrite | Done | `shift_events` append-only table protected by a `BEFORE UPDATE OR DELETE` Postgres trigger, plus coordinator notes |
| 10 | Understaffed shift alerts | Done | Next-3-days Open/Partial alerts with nav badge, coordinator dismissal, and automatic reappearance if a `Filled` shift drops |

## How much time did you actually spend?

Built iteratively across design prototyping, backend/DB invariants, React UI, and automated integration tests against PostgreSQL 18.

## What would you do next, with another 12 hours?

- Add a materialized `active_count` column on `shifts` updated inside signup/cancel transactions and `pg_trgm` GIN indexes for 100x scale.
- Add end-to-end Playwright browser tests against the deployed Vercel + Render + Neon stack.
- Add automated pre-shift reminder emails (stretch idea #1).

## What are you least happy with in this codebase, and why?

- Hand-written SQL strings in `dashboard.ts` and `shifts.ts` are verbose compared to a query builder like Kysely, though keeping them as parameterized SQL CTEs makes the exact query plan transparent.
