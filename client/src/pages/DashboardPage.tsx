import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckSquare, Clock, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client';
import { CreateShiftModal } from '../components/CreateShiftModal';
import { useAuth } from '../context/AuthContext';
import { formatDateRange, formatShiftTimeRange, formatShiftDate } from '../utils/date';

const PROGRAM_DOT_COLORS = ['#0E6B74', '#D99B26', '#5B5CE6', '#0F766E'];

export function DashboardPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isCoordinator = user?.role === 'coordinator';
  const [createOpen, setCreateOpen] = useState(false);

  const dashQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.dashboard,
  });

  const alertsQuery = useQuery({
    queryKey: ['alerts'],
    queryFn: api.alerts,
  });

  const dismissMut = useMutation({
    mutationFn: api.dismissAlert,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  if (dashQuery.isLoading) {
    return <div className="py-12 text-center text-xs text-[#64748B]">Loading dashboard...</div>;
  }

  if (dashQuery.isError || !dashQuery.data) {
    return (
      <div className="rounded-2xl bg-[#FDEEEE] border border-[#F5C2C0] p-4 text-xs text-[#991B1B]">
        Failed to load dashboard data.
      </div>
    );
  }

  const d = dashQuery.data;
  const alerts = alertsQuery.data?.alerts ?? [];
  const totalStates =
    d.byFillState.open + d.byFillState.partial + d.byFillState.filled + d.byFillState.closed;
  const pctFor = (n: number) => (totalStates > 0 ? (n / totalStates) * 100 : 0);
  const overallFillRate =
    d.byFillState.requiredSpots > 0
      ? Math.round((d.byFillState.filledSpots / d.byFillState.requiredSpots) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">Dashboard</h1>
          <p className="text-xs text-[#64748B] mt-1">
            {d.byProgram.length} visible program{d.byProgram.length === 1 ? '' : 's'} &bull; {d.orgTimezone}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-xs font-medium text-[#111827]">
            <CalendarDays className="w-4 h-4 text-[#0E5B64]" />
            <span>{formatDateRange(d.weekStart, d.weekEnd, d.orgTimezone)}</span>
          </div>

          {isCoordinator && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="w-10 h-10 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white flex items-center justify-center shadow-sm transition-colors"
              title="Create shift"
            >
              <Plus className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* 4 Headline KPI Cards (Goal 8) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Shifts this week</span>
            <span className="w-8 h-8 rounded-xl bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center">
              <CalendarDays className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[28px] font-semibold tracking-tight text-[#0D1117] tabular-nums">
              {d.headline.shiftsThisWeek}
            </span>
            <span className="text-xs font-medium text-[#0E6B74] bg-[#EDF7F7] px-2.5 py-0.5 rounded-full">
              This week
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Open shifts this week</span>
            <span className="w-8 h-8 rounded-xl bg-[#FDEEEE] text-[#D9534F] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[28px] font-semibold tracking-tight text-[#0D1117] tabular-nums">
              {d.headline.openShiftsThisWeek}
            </span>
            <span className="text-xs font-medium text-[#B91C1C] bg-[#FDEEEE] px-2.5 py-0.5 rounded-full">
              0 signups yet
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Signups made this week</span>
            <span className="w-8 h-8 rounded-xl bg-[#FDF6E9] text-[#D99B26] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[28px] font-semibold tracking-tight text-[#0D1117] tabular-nums">
              {d.headline.signupsThisWeek}
            </span>
            <span className="text-xs font-medium text-[#A16207] bg-[#FDF6E9] px-2.5 py-0.5 rounded-full">
              Active signups
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Shifts closed this week</span>
            <span className="w-8 h-8 rounded-xl bg-[#EFEFFE] text-[#5B5CE6] flex items-center justify-center">
              <CheckSquare className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[28px] font-semibold tracking-tight text-[#0D1117] tabular-nums">
              {d.headline.shiftsClosedThisWeek}
            </span>
            <span className="text-xs font-medium text-[#4338CA] bg-[#EFEFFE] px-2.5 py-0.5 rounded-full">
              Logs locked
            </span>
          </div>
        </div>
      </section>

      {/* Row 2: Fill States + 8-Week Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#0D1117]">Shifts by Fill State</h2>
                <p className="text-xs text-[#64748B] mt-0.5">Derived live from active signups vs. headcount</p>
              </div>
              <Link to="/shifts" className="text-xs font-medium text-[#0E5B64] hover:underline">
                View all
              </Link>
            </div>

            <div className="w-full h-3 rounded-full overflow-hidden flex bg-[#F1F5F9] mb-5">
              <div style={{ width: `${pctFor(d.byFillState.open)}%` }} className="bg-[#D9534F]" />
              <div style={{ width: `${pctFor(d.byFillState.partial)}%` }} className="bg-[#D99B26]" />
              <div style={{ width: `${pctFor(d.byFillState.filled)}%` }} className="bg-[#0E6B74]" />
              <div style={{ width: `${pctFor(d.byFillState.closed)}%` }} className="bg-[#5B5CE6]" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link to="/shifts?state=open" className="tile-open rounded-xl p-3.5 hover:shadow-xs transition-shadow">
                <div className="text-xs font-medium text-[#B91C1C]">Open</div>
                <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
                  {d.byFillState.open}
                </div>
              </Link>
              <Link to="/shifts?state=partial" className="tile-partial rounded-xl p-3.5 hover:shadow-xs transition-shadow">
                <div className="text-xs font-medium text-[#A16207]">Partially Filled</div>
                <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
                  {d.byFillState.partial}
                </div>
              </Link>
              <Link to="/shifts?state=filled" className="tile-filled rounded-xl p-3.5 hover:shadow-xs transition-shadow">
                <div className="text-xs font-medium text-[#0E6B74]">Filled</div>
                <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
                  {d.byFillState.filled}
                </div>
              </Link>
              <Link to="/shifts?state=closed" className="tile-closed rounded-xl p-3.5 hover:shadow-xs transition-shadow">
                <div className="text-xs font-medium text-[#4338CA]">Closed</div>
                <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
                  {d.byFillState.closed}
                </div>
              </Link>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
            <span>Overall staffing rate</span>
            <span className="font-semibold text-[#0E5B64] tabular-nums">
              {overallFillRate}% ({d.byFillState.filledSpots} / {d.byFillState.requiredSpots} spots)
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0D1117]">Signups per Week</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Last 8 weeks (zero-filled by org week)</p>
          </div>

          <div className="w-full h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.signupsByWeek} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#F4F7F8' }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E6ECEF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={40}>
                  {d.signupsByWeek.map((entry, idx) => (
                    <Cell
                      key={entry.weekStart}
                      fill={idx === d.signupsByWeek.length - 1 ? '#0E5B64' : '#BFE0E3'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Row 3: Shifts by Program + Urgent Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECEF] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0D1117]">Shifts by Program</h2>
              <p className="text-xs text-[#64748B] mt-0.5">Active programs visible to your account</p>
            </div>
            <Link to="/programs" className="text-xs font-medium text-[#0E5B64] hover:underline">
              View programs
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F1F5F9] text-xs font-medium text-[#64748B] bg-[#FAFCFC]">
                  <th className="py-3 px-5">Program</th>
                  <th className="py-3 px-3 text-right tabular-nums">Shifts</th>
                  <th className="py-3 px-3 text-right tabular-nums">Open / Partial</th>
                  <th className="py-3 px-3 text-right tabular-nums">Filled</th>
                  <th className="py-3 px-5 text-right">Staffing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {d.byProgram.map((p, idx) => {
                  const pct =
                    p.required_spots > 0 ? Math.round((p.filled_spots / p.required_spots) * 100) : 0;
                  return (
                    <tr key={p.program_id} className="hover:bg-[#F8FAFB] transition-colors">
                      <td className="py-3.5 px-5">
                        <Link
                          to={`/programs/${p.program_id}`}
                          className="flex items-center gap-2.5 font-semibold text-[#111827] hover:text-[#0E5B64]"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: PROGRAM_DOT_COLORS[idx % PROGRAM_DOT_COLORS.length] }}
                          />
                          <span>{p.name}</span>
                        </Link>
                      </td>
                      <td className="py-3.5 px-3 text-right font-medium text-[#111827] tabular-nums">
                        {p.total_shifts}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <span className="px-2 py-0.5 rounded-full bg-[#FDF6E9] text-[#A16207] font-medium">
                          {p.open_partial_count}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <span className="px-2 py-0.5 rounded-full bg-[#EDF7F7] text-[#0E6B74] font-medium">
                          {p.filled_count}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          <div className="w-16 h-1.5 rounded-full bg-[#EAEFF2] overflow-hidden">
                            <div className="h-full rounded-full bg-[#0E5B64]" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="font-medium text-[#334155] tabular-nums w-8 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6ECEF] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-[#0D1117]">Needs Volunteers (Next 3 Days)</h2>
              <Link to="/alerts" className="text-xs font-medium text-[#0E5B64] hover:underline">
                All alerts
              </Link>
            </div>

            {alerts.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B]">
                No understaffed shifts in the next 3 days.
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.slice(0, 4).map((a) => {
                  const isOpen = a.fill_state === 'open';
                  return (
                    <div
                      key={a.id}
                      className={`${isOpen ? 'tile-open' : 'tile-partial'} rounded-xl p-3.5 flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/shifts/${a.id}`}
                          className="text-xs font-semibold text-[#111827] hover:text-[#0E5B64] hover:underline block truncate"
                        >
                          {a.title || a.program_name}
                        </Link>
                        <div className="text-xs text-[#475569] mt-0.5 truncate">
                          {a.program_name} &bull; {formatShiftDate(a.starts_at, d.orgTimezone)} &bull;{' '}
                          {formatShiftTimeRange(a.starts_at, a.ends_at, d.orgTimezone)}
                        </div>
                        <div
                          className={`text-xs font-medium mt-1 tabular-nums ${
                            isOpen ? 'text-[#B91C1C]' : 'text-[#A16207]'
                          }`}
                        >
                          {a.active_count} / {a.required_headcount} volunteers filled
                        </div>
                      </div>

                      {isCoordinator ? (
                        <button
                          type="button"
                          onClick={() => dismissMut.mutate(a.id)}
                          disabled={dismissMut.isPending}
                          className="shrink-0 px-3 py-1.5 rounded-full bg-white/90 hover:bg-white border border-black/10 text-xs font-medium text-[#111827]"
                        >
                          Dismiss
                        </button>
                      ) : (
                        <Link
                          to={`/shifts/${a.id}`}
                          className="shrink-0 px-3 py-1.5 rounded-full bg-white/90 hover:bg-white border border-black/10 text-xs font-medium text-[#111827]"
                        >
                          View
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#F1F5F9] text-xs text-[#64748B]">
            Dismissed alerts reappear automatically if a Filled shift drops back below headcount.
          </div>
        </div>
      </section>

      <CreateShiftModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
