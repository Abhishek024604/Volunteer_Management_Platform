# Plan

## How the work was broken down
1. **Product analysis & plan verification**: Reviewed `README.md`, verified all 10 requirements, and refined edge cases in `implementation-plan.md` (soft-delete signup cleanup, `time_range` sync on shift edits, `alert_dismissals` PK for re-dismissal, and member removal guardrails).
2. **UI brand template & interactive prototypes (`design-ideas/`)**: Extracted the Harbor Deep Sea Teal (`#0E5B64`) / Alabaster (`#F4F7F8`) / left-accented shift tile design language from the Dribbble reference, designed all 7 screens (`index.html`, `page-1` through `page-7`), and aligned sidebar sections across every page.
3. **Database schema & auth layer (`server/src/db/`, `server/src/middleware/`)**: Built PostgreSQL migrations (`001_init.sql` with `btree_gist`, exclusion constraints, and append-only trigger), connection pooling, JWT `httpOnly` cookie auth, and role enforcement.
4. **Backend services & API (`server/src/services/`, `server/src/routes/`)**: Implemented shift lifecycle transactions (`FOR UPDATE`), recurring schedule generation (`ON CONFLICT DO NOTHING`), CSV export with formula escaping, SQL-backed search/pagination, dashboard aggregates, and understaffed alerts.
5. **Frontend application (`client/src/`)**: Built the full React + TypeScript + Vite + Tailwind + TanStack Query + Recharts app matching the Harbor design system with zero dead buttons, a full-screen startup `SplashScreen`, `/signup` volunteer self-registration, one-click demo credential login, an interactive in-app `/guide` page (`GuidePage`), and coordinator promotion/creation controls.
6. **Verification, deployment & documentation (`server/tests/`, `docs/`, `SUBMISSION.md`)**: Built the G1–G10 Vitest + Supertest integration suite against PostgreSQL 18, deployed to Neon + Render + Vercel, and updated architecture, schema, decision, prompt, and submission docs.

## Build order and why
I built the database constraints and transactional backend before the React UI so concurrency safety, derived fill states, and role visibility rules could be proven in automated integration tests first, rather than retrofitting UI assumptions onto fragile endpoints.

## Estimated vs. actual
- Planned 12 hours across 6 sessions. Having a clear upfront schema and approved HTML screen prototypes compressed the UI implementation phase significantly and eliminated rework between frontend and backend contracts.

## What was cut
- All 9 optional stretch features, `pg_trgm` search indexes, and the cached `active_count` optimization (deferred until scale demands them).
