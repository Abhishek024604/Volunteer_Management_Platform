import {
  AlertTriangle,
  CalendarDays,
  FolderKanban,
  LayoutGrid,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function GuidePage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="brand-gradient rounded-3xl p-6 sm:p-8 text-white shadow-sm flex flex-wrap items-center justify-between gap-6">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-medium">
            <span>Harbor User Guide</span>
            <span>&bull;</span>
            <span className="capitalize">Signed in as {user?.role}</span>
          </div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight">
            How Harbor Volunteer Scheduling Works
          </h1>
          <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
            Harbor replaces group chats and manual spreadsheets with live headcounts, server-enforced
            double-booking protection, and an immutable audit log for every shift.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/shifts"
            className="px-4 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium transition-colors"
          >
            Open Schedule
          </Link>
          <Link
            to="/"
            className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition-colors"
          >
            Go to Dashboard
          </Link>
        </div>
      </section>

      {/* Quick Section Jump Pills */}
      <nav className="flex flex-wrap items-center gap-2">
        {[
          { id: 'roles', label: 'Roles & Permissions' },
          { id: 'dashboard', label: 'Dashboard' },
          { id: 'schedule', label: 'Schedule & Search' },
          { id: 'lifecycle', label: 'Shift Lifecycle & History' },
          { id: 'programs', label: 'Programs & Recurring' },
          { id: 'alerts', label: 'Understaffed Alerts' },
          { id: 'volunteers', label: 'Volunteers & Auth' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => scrollTo(item.id)}
            className="px-3.5 py-1.5 rounded-full bg-white border border-[#DCE4E8] hover:border-[#0E5B64] hover:text-[#0E5B64] text-xs font-medium text-[#334155] transition-colors"
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Section 0: Roles */}
      <section id="roles" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#0D1117]">Roles &amp; Server-Enforced Permissions</h2>
            <p className="text-xs text-[#64748B]">
              Every API endpoint checks your role and program membership on the server
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-[#E6ECEF] bg-[#FAFCFC] p-4 space-y-2">
            <div className="font-semibold text-[#0E5B64] text-sm">Coordinator</div>
            <ul className="space-y-1.5 text-[#334155] leading-relaxed">
              <li>&bull; Create, edit, archive, and restore volunteer programs.</li>
              <li>&bull; Add or remove volunteers from programs and export roster CSVs.</li>
              <li>&bull; Create single shifts, generate weekly recurring schedules, edit, close, or delete shifts.</li>
              <li>&bull; Assign or cancel any member volunteer on any shift, post permanent timeline notes, and dismiss alerts.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#E6ECEF] bg-[#FAFCFC] p-4 space-y-2">
            <div className="font-semibold text-[#0D1117] text-sm">Volunteer</div>
            <ul className="space-y-1.5 text-[#334155] leading-relaxed">
              <li>&bull; Only sees active programs they belong to and shifts inside those programs (non-member IDs return 404).</li>
              <li>&bull; Sign themselves up for Open or Partially Filled shifts without overlapping time windows.</li>
              <li>&bull; Cancel their own signups anytime before the shift is closed.</li>
              <li>&bull; Cannot create programs/shifts, modify other volunteers&apos; signups, or dismiss coordinator alerts.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Grid of App Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Dashboard */}
        <section id="dashboard" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center">
                  <LayoutGrid className="w-4 h-4" />
                </span>
                <h2 className="text-base font-semibold text-[#0D1117]">1. Dashboard</h2>
              </div>
              <Link to="/" className="text-xs font-semibold text-[#0E5B64] hover:underline">
                Open Dashboard &rarr;
              </Link>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Your live weekly pulse in <strong>Asia/Kolkata</strong> time (Monday–Sunday weeks). It surfaces four headline metrics, a live fill-state breakdown, and an 8-week signup trend.
            </p>
            <ul className="text-xs text-[#334155] space-y-1.5 leading-relaxed">
              <li>&bull; <strong>Headline KPIs:</strong> Shifts this week, Open shifts this week, Signups made this week, and Shifts closed this week.</li>
              <li>&bull; <strong>Fill-State Tiles:</strong> Click any status tile (Open, Partially Filled, Filled, Closed) to jump straight to those shifts.</li>
              <li>&bull; <strong>8-Week Chart &amp; Program Breakdown:</strong> Zero-filled weekly signup counts alongside staffing rates per visible program.</li>
            </ul>
          </div>
        </section>

        {/* 2. Schedule */}
        <section id="schedule" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#FDF6E9] text-[#B45309] flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </span>
                <h2 className="text-base font-semibold text-[#0D1117]">2. Schedule &amp; Shift Discovery</h2>
              </div>
              <Link to="/shifts" className="text-xs font-semibold text-[#0E5B64] hover:underline">
                Open Schedule &rarr;
              </Link>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Unified directory of shifts across every program you can see. All text search, filters, sorting, and pagination run in PostgreSQL on the server.
            </p>
            <ul className="text-xs text-[#334155] space-y-1.5 leading-relaxed">
              <li>&bull; <strong>Week Grid &amp; List Views:</strong> Browse Monday–Sunday visually per program, or switch to <em>List &amp; Paginate</em> for cross-week searching.</li>
              <li>&bull; <strong>Filters &amp; Sort:</strong> Search by program or location (<code className="px-1 py-0.5 rounded bg-[#F4F7F8]">⌘F</code>), filter by Program, Fill State, or Date, and sort by Date, Start Time, or Fill State.</li>
              <li>&bull; <strong>Role Actions:</strong> Volunteers get <em>Sign Up</em> / <em>Cancel</em>; Coordinators get <em>Assign</em> (member picker modal) and <em>Manage</em>.</li>
            </ul>
          </div>
        </section>

        {/* 3. Shift Lifecycle & History */}
        <section id="lifecycle" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#EFEFFE] text-[#4338CA] flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-[#0D1117]">
                  3. Shift Lifecycle, Overlap Protection &amp; Immutable History
                </h2>
                <p className="text-xs text-[#64748B]">
                  Fill states are derived automatically from active signups vs. required headcount — never set manually
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="tile-open rounded-xl p-3.5">
              <div className="font-semibold text-[#B91C1C]">1. Open</div>
              <p className="text-[#475569] mt-1">0 active signups. Open for member volunteers to claim.</p>
            </div>
            <div className="tile-partial rounded-xl p-3.5">
              <div className="font-semibold text-[#A16207]">2. Partially Filled</div>
              <p className="text-[#475569] mt-1">At least 1 signup, fewer than required headcount.</p>
            </div>
            <div className="tile-filled rounded-xl p-3.5">
              <div className="font-semibold text-[#0E6B74]">3. Filled</div>
              <p className="text-[#475569] mt-1">Headcount reached. Further signups are blocked (409).</p>
            </div>
            <div className="tile-closed rounded-xl p-3.5">
              <div className="font-semibold text-[#4338CA]">4. Closed</div>
              <p className="text-[#475569] mt-1">Locked by a coordinator after end time. No signups, cancels, or edits.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#334155] pt-1">
            <div className="rounded-xl bg-[#F4F7F8] p-4 space-y-1.5 leading-relaxed">
              <div className="font-semibold text-[#0D1117]">Concurrency &amp; Overlap Rules</div>
              <p>&bull; Signups lock the shift row (<code className="px-1 bg-white rounded">FOR UPDATE</code>) so simultaneous signups never exceed headcount.</p>
              <p>&bull; Postgres <code className="px-1 bg-white rounded">btree_gist</code> exclusion rejects overlapping shift windows across all programs while allowing back-to-back shifts.</p>
            </div>
            <div className="rounded-xl bg-[#F4F7F8] p-4 space-y-1.5 leading-relaxed">
              <div className="font-semibold text-[#0D1117]">Append-Only Audit Timeline</div>
              <p>&bull; Every shift records creation, state transitions, signups (showing whether a volunteer signed up directly or was added by a coordinator), cancellations, edits, and coordinator notes.</p>
              <p>&bull; Protected by a database trigger blocking any <code className="px-1 bg-white rounded">UPDATE</code> or <code className="px-1 bg-white rounded">DELETE</code> — history cannot be rewritten.</p>
            </div>
          </div>
        </section>

        {/* 4. Programs & Recurring */}
        <section id="programs" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center">
                <FolderKanban className="w-4 h-4" />
              </span>
              <h2 className="text-base font-semibold text-[#0D1117]">4. Programs, Membership &amp; Recurring Shifts</h2>
            </div>
            <Link to="/programs" className="text-xs font-semibold text-[#0E5B64] hover:underline">
              Open Programs &rarr;
            </Link>
          </div>
          <ul className="text-xs text-[#334155] space-y-2 leading-relaxed">
            <li>&bull; <strong>Archive &amp; Restore:</strong> Archiving hides a program from default lists, search, and alerts without deleting its shifts or timeline history.</li>
            <li>&bull; <strong>Membership Guardrail:</strong> Volunteers belong to any number of programs (M:N) and must be a member before signing up. Removing a volunteer with upcoming active signups is blocked until those signups are cancelled.</li>
            <li>&bull; <strong>Recurring Schedule Builder:</strong> Bulk-create weekly shifts across a date range with holiday exclusions, dry-run preview, and a report listing every created shift and skipped date (<code className="px-1 py-0.5 rounded bg-[#F4F7F8]">holiday</code> or <code className="px-1 py-0.5 rounded bg-[#F4F7F8]">already_exists</code>).</li>
            <li>&bull; <strong>Roster CSV Export:</strong> Downloads every program member (including 0-hour members) with total hours from active signups.</li>
          </ul>
        </section>

        {/* 5. Understaffed Alerts */}
        <section id="alerts" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#FDEEEE] text-[#B91C1C] flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <h2 className="text-base font-semibold text-[#0D1117]">5. Understaffed Alerts (Next 72 Hours)</h2>
            </div>
            <Link to="/alerts" className="text-xs font-semibold text-[#0E5B64] hover:underline">
              Open Alerts &rarr;
            </Link>
          </div>
          <ul className="text-xs text-[#334155] space-y-2 leading-relaxed">
            <li>&bull; <strong>Live Trigger:</strong> Any non-deleted shift in an active program starting within the next 3 days whose fill state is still <em>Open</em> or <em>Partially Filled</em> appears here and increments the navigation badge.</li>
            <li>&bull; <strong>Dismissal:</strong> Coordinators can dismiss an alert to clear it from the active queue and badge.</li>
            <li>&bull; <strong>Automatic Reappearance:</strong> If a shift reaches <em>Filled</em> and a later cancellation drops it back to <em>Open</em> or <em>Partially Filled</em> while still within 3 days, the alert automatically returns.</li>
          </ul>
        </section>
      </div>

      {/* 6. Volunteers & Auth */}
      <section id="volunteers" className="bg-white rounded-2xl border border-[#E6ECEF] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
            <h2 className="text-base font-semibold text-[#0D1117]">6. Volunteers Directory &amp; Accounts</h2>
          </div>
          {isCoordinator && (
            <Link to="/volunteers" className="text-xs font-semibold text-[#0E5B64] hover:underline">
              Open Volunteers &rarr;
            </Link>
          )}
        </div>
        <p className="text-xs text-[#334155] leading-relaxed">
          New users can self-register at <code className="px-1.5 py-0.5 rounded bg-[#F4F7F8]">/signup</code> as Volunteers, or
          explore immediately using the one-click demo account buttons on <code className="px-1.5 py-0.5 rounded bg-[#F4F7F8]">/login</code>.
          Once registered, accounts appear immediately in the Coordinator&apos;s <strong>Volunteers &amp; Coordinators</strong> directory
          alongside their program memberships, upcoming active shift count, and cumulative active hours. Existing coordinators can
          promote any volunteer (<strong>Promote to Coordinator</strong>), demote another coordinator (<strong>Set as Volunteer</strong>;
          self-demotion is blocked), or create a coordinator account directly via <strong>+ Add Coordinator</strong>.
        </p>
      </section>
    </div>
  );
}
