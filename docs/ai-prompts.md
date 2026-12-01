# AI prompts

Prompts used during design and implementation, grouped by phase.

## 1. Product analysis & implementation plan review
### Prompt
Read `README.md`, infer the product idea, and review `implementation-plan.md` against real-world production edge cases.

### What you got
Identified the core volunteer scheduling workflow and flagged edge cases around soft-deleted shifts leaving overlap exclusion locks active, `signups.time_range` synchronization on shift time edits, `alert_dismissals` primary key for re-dismissing resurfaced alerts, and archived program exclusion from search/alerts.

### What you corrected
Updated `implementation-plan.md` with transactional signup cancellation on soft-delete, `time_range` sync on edit, `shift_id PK` upsert on `alert_dismissals`, and `409` guardrail on removing program members with upcoming signups.

## 2. Brand system & HTML screen prototypes (`design-ideas/`)
### Prompt
Inspect the Dribbble schedule reference image in `ui-ideas/`, establish a real-world brand template ("Harbor"), and design interactive HTML prototypes for all screens.

### What you got
Generated 7 linked HTML screens (`index.html`, `page-1` through `page-7`) using Deep Sea Teal (`#0E5B64`), Mist Canvas (`#F4F7F8`), and left-accented pastel shift status tiles.

### What you corrected
**Wrong output:** The initial `page-6-volunteers.html` sidebar omitted the SVG icons and `Settings`/`Design Index` links were inconsistent across the lower sidebar section, leaving dead/non-functional items. Corrected all 6 app sidebars to share the exact 4-item `Menu` (`Dashboard`, `Schedule`, `Programs`, `Alerts`) and 2-item `General` (`Volunteers`, `Log Out`) structure with matching icons and active rail styling, and wired every control in the React app to real backend endpoints with zero dead buttons.

## 3. Database schema, API, and React implementation
### Prompt
Build the Express + PostgreSQL backend, React + Vite + Tailwind frontend, and G1–G10 integration tests against real PostgreSQL.

### What you got
Full monorepo (`server/` + `client/`) with `001_init.sql`, transactional services, Recharts dashboard, and Vitest suite.

### What you corrected
**Wrong output:** Initial TypeScript build failed on Express 5 `@types/express` parameter typing (`string | string[]`) and optional route syntax (`/:volunteerId?`), and `@types/react-dom@^18.3.15` failed `npm install` (`ETARGET`). Fixed the Express route param handling (`String(req.params.*)` and explicit `/signups` + `/signups/:volunteerId` routes) and pinned `@types/react-dom@^18.3.5`.
