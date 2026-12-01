import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatShiftDate, formatShiftTimeRange, formatTimestamp } from '../utils/date';

export function AlertsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isCoordinator = user?.role === 'coordinator';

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

  const data = alertsQuery.data;
  const active = data?.alerts ?? [];
  const dismissed = data?.dismissed ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">
          Understaffed Alerts
        </h1>
        <p className="text-xs text-[#64748B] mt-1">
          Shifts starting within the next 3 days that are still Open or Partially Filled
        </p>
      </div>

      {alertsQuery.isLoading ? (
        <div className="py-12 text-center text-xs text-[#64748B]">Loading alerts...</div>
      ) : (
        <>
          <section className="bg-white rounded-2xl border border-[#E6ECEF] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#0D1117]">Active Alerts</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FDEEEE] text-[#B91C1C] tabular-nums">
                  {active.length}
                </span>
              </div>
              <span className="text-xs text-[#64748B]">
                Sorted soonest-first &bull; Excludes archived &amp; deleted shifts
              </span>
            </div>

            {active.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B]">
                All upcoming shifts within the next 3 days are staffed or dismissed.
              </div>
            ) : (
              <div className="space-y-3">
                {active.map((a) => {
                  const isOpen = a.fill_state === 'open';
                  const spotsNeeded = a.required_headcount - a.active_count;
                  return (
                    <div
                      key={a.id}
                      className={`${isOpen ? 'tile-open' : 'tile-partial'} rounded-xl p-4 flex flex-wrap items-center justify-between gap-4`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/shifts/${a.id}`}
                            className="text-sm font-semibold text-[#111827] hover:text-[#0E5B64] hover:underline"
                          >
                            {a.title || a.program_name}
                          </Link>
                          <span
                            className={`px-2 py-0.5 rounded-full bg-white/80 text-xs font-semibold tabular-nums ${
                              isOpen ? 'text-[#B91C1C]' : 'text-[#A16207]'
                            }`}
                          >
                            Needs {spotsNeeded} more
                          </span>
                          {a.reappeared && (
                            <span className="px-2 py-0.5 rounded-full bg-[#0D1117] text-white text-xs font-medium">
                              Returned after Filled &rarr; lower drop
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#475569]">
                          {a.program_name} &bull; {a.location} &bull;{' '}
                          <span className="tabular-nums font-medium">
                            {formatShiftDate(a.starts_at)} ({formatShiftTimeRange(a.starts_at, a.ends_at)})
                          </span>
                        </div>
                        <div className="text-xs text-[#64748B] tabular-nums">
                          {a.active_count} / {a.required_headcount} volunteers filled
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          to={`/shifts/${a.id}`}
                          className="px-3.5 py-2 rounded-full bg-white border border-black/10 hover:bg-[#F8FAFB] text-xs font-medium text-[#111827]"
                        >
                          {isCoordinator ? 'View Shift' : 'Sign Up'}
                        </Link>
                        {isCoordinator && (
                          <button
                            type="button"
                            onClick={() => dismissMut.mutate(a.id)}
                            disabled={dismissMut.isPending}
                            className="px-3.5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {isCoordinator && (
            <section className="bg-white rounded-2xl border border-[#E6ECEF] p-5 space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9]">
                <div>
                  <h2 className="text-sm font-semibold text-[#0D1117]">Dismissed Alerts</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Reappears automatically if a cancellation drops a Filled shift back to Open or Partially Filled while still within 3 days
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F1F5F9] text-[#475569] tabular-nums">
                  {dismissed.length}
                </span>
              </div>

              {dismissed.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#94A3B8]">
                  No dismissed alerts inside the 3-day window.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dismissed.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-[#E6ECEF] bg-[#FAFCFC] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <Link
                          to={`/shifts/${a.id}`}
                          className="font-semibold text-[#334155] hover:text-[#0E5B64] hover:underline"
                        >
                          {a.title || a.program_name}
                        </Link>{' '}
                        <span className="text-[#64748B]">({a.program_name})</span>
                        <div className="text-[#64748B] mt-0.5 tabular-nums">
                          {formatShiftDate(a.starts_at)} &bull; Dismissed{' '}
                          {a.dismissed_at ? formatTimestamp(a.dismissed_at) : ''} by{' '}
                          {a.dismissed_by_name} &bull; {a.active_count}/{a.required_headcount} filled
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-white border border-[#E6ECEF] text-[#64748B]">
                        Dismissed
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
