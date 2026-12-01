import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RotateCcw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type ShiftItem } from '../api/client';
import { CreateShiftModal } from '../components/CreateShiftModal';
import { Modal } from '../components/Modal';
import { getStateMeta, StateBadge } from '../components/StateBadge';
import { useAuth } from '../context/AuthContext';
import { formatShiftDate, formatShiftTimeRange, formatShortTimeRange, toOrgIsoDate } from '../utils/date';

const PROGRAM_BADGE_STYLES = [
  { bg: '#EDF7F7', color: '#0E6B74' },
  { bg: '#FDF6E9', color: '#B45309' },
  { bg: '#EFEFFE', color: '#4338CA' },
  { bg: '#ECFDF5', color: '#0F766E' },
];

function getWeekDays(offsetWeeks: number) {
  const now = new Date();
  const day = now.getDay(); // 0=Sun .. 6=Sat
  const diffToMonday = (day === 0 ? -6 : 1 - day) + offsetWeeks * 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return {
      iso,
      dayName: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNum: dt.getDate(),
      isToday: iso === toOrgIsoDate(new Date().toISOString()),
    };
  });
}

export function SchedulePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const isCoordinator = user?.role === 'coordinator';

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [weekOffset, setWeekOffset] = useState(0);
  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [program, setProgram] = useState(() => searchParams.get('program') ?? 'all');
  const [state, setState] = useState(() => searchParams.get('state') ?? 'all');
  const [date, setDate] = useState(() => searchParams.get('date') ?? '');
  const [mine, setMine] = useState(false);
  const [sort, setSort] = useState('date');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(() => searchParams.get('create') === '1');
  const [assignShift, setAssignShift] = useState<ShiftItem | null>(null);
  const [assignVolId, setAssignVolId] = useState('');
  const [assignError, setAssignError] = useState('');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    const urlQ = searchParams.get('q');
    if (urlQ !== null) setQ(urlQ);
    const urlState = searchParams.get('state');
    if (urlState !== null) setState(urlState);
    if (searchParams.get('create') === '1' && isCoordinator) {
      setCreateOpen(true);
      searchParams.delete('create');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, isCoordinator, setSearchParams]);

  const weekDays = getWeekDays(weekOffset);
  const startDate = view === 'grid' && !date ? weekDays[0].iso : undefined;
  const endDate = view === 'grid' && !date ? weekDays[6].iso : undefined;

  const programsQuery = useQuery({
    queryKey: ['programs', false],
    queryFn: () => api.programs(false),
  });

  const volunteersQuery = useQuery({
    queryKey: ['volunteers'],
    queryFn: api.volunteers,
    enabled: isCoordinator,
  });

  const shiftsQuery = useQuery({
    queryKey: ['shifts', { view, q, program, state, date, startDate, endDate, mine, sort, page }],
    queryFn: () =>
      api.shifts({
        q,
        program,
        state,
        date,
        startDate,
        endDate,
        mine: mine ? 'true' : undefined,
        sort,
        page: view === 'grid' ? 1 : page,
        pageSize: view === 'grid' ? 100 : 12,
      }),
  });

  const signupMut = useMutation({
    mutationFn: (shiftId: string) => api.signupShift(shiftId),
    onSuccess: (res) => {
      setBanner({
        type: 'success',
        text: `Signed up! Shift fill state is now ${getStateMeta(res.fillState).label} (${res.activeSignups} active).`,
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const cancelMut = useMutation({
    mutationFn: (shiftId: string) => api.cancelSignup(shiftId),
    onSuccess: (res) => {
      setBanner({
        type: 'success',
        text: `Signup cancelled. Shift fill state re-derived to ${getStateMeta(res.fillState).label}.`,
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const assignMut = useMutation({
    mutationFn: ({ shiftId, volunteerId }: { shiftId: string; volunteerId: string }) =>
      api.signupShift(shiftId, volunteerId),
    onSuccess: (res) => {
      setBanner({
        type: 'success',
        text: `Assigned volunteer! Fill state is now ${getStateMeta(res.fillState).label} (${res.activeSignups} active).`,
      });
      setAssignShift(null);
      setAssignError('');
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      qc.invalidateQueries({ queryKey: ['shift'] });
      qc.invalidateQueries({ queryKey: ['volunteers'] });
    },
    onError: (err: Error) => setAssignError(err.message),
  });

  const visiblePrograms = programsQuery.data?.programs ?? [];
  const shifts = shiftsQuery.data?.items ?? [];
  const total = shiftsQuery.data?.total ?? 0;
  const totalPages = shiftsQuery.data?.totalPages ?? 1;

  const resetFilters = () => {
    setQ('');
    setProgram('all');
    setState('all');
    setDate('');
    setMine(false);
    setSort('date');
    setPage(1);
    setWeekOffset(0);
    setSearchParams({}, { replace: true });
  };

  const renderActionBtn = (s: ShiftItem) => {
    if (s.fill_state === 'closed') {
      return (
        <Link
          to={`/shifts/${s.id}`}
          className="px-3 py-1.5 rounded-full bg-[#EFEFFE] text-[#4338CA] text-xs font-medium"
        >
          Closed
        </Link>
      );
    }

    if (isCoordinator) {
      if (s.fill_state === 'filled') {
        return (
          <Link
            to={`/shifts/${s.id}`}
            className="px-3 py-1.5 rounded-full bg-[#EDF7F7] text-[#0E6B74] text-xs font-medium hover:bg-[#dff1f1]"
          >
            Manage
          </Link>
        );
      }
      return (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAssignShift(s);
              setAssignVolId('');
              setAssignError('');
            }}
            className="px-3 py-1.5 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
          >
            Assign
          </button>
          <Link
            to={`/shifts/${s.id}`}
            className="px-3 py-1.5 rounded-full border border-[#DCE4E8] hover:bg-[#F4F7F8] text-[#334155] text-xs font-medium"
          >
            Manage
          </Link>
        </div>
      );
    }

    if (s.is_signed_up) {
      return (
        <button
          type="button"
          onClick={() => cancelMut.mutate(s.id)}
          disabled={cancelMut.isPending}
          className="px-3 py-1.5 rounded-full border border-[#F5C2C0] bg-[#FDEEEE] text-[#B91C1C] text-xs font-medium hover:bg-[#fbdcdc]"
        >
          Cancel
        </button>
      );
    }
    if (s.fill_state === 'filled') {
      return (
        <Link
          to={`/shifts/${s.id}`}
          className="px-3 py-1.5 rounded-full bg-[#F1F5F9] text-[#64748B] text-xs font-medium"
        >
          Full
        </Link>
      );
    }
    return (
      <button
        type="button"
        onClick={() => signupMut.mutate(s.id)}
        disabled={signupMut.isPending}
        className="px-3 py-1.5 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
      >
        Sign Up
      </button>
    );
  };

  const rowsPrograms =
    program === 'all' ? visiblePrograms : visiblePrograms.filter((p) => p.id === program);

  return (
    <div className="space-y-5">
      {/* Page Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">Schedule</h1>
          <p className="text-xs text-[#64748B] mt-1 tabular-nums">
            {total} matching shift{total === 1 ? '' : 's'} &bull; Server-side search, filtering &amp; pagination
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-white p-1 rounded-full border border-[#DCE4E8]">
            <button
              type="button"
              onClick={() => setView('grid')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                view === 'grid' ? 'bg-[#0E5B64] text-white' : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Week Grid
            </button>
            <button
              type="button"
              onClick={() => {
                setView('list');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                view === 'list' ? 'bg-[#0E5B64] text-white' : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              List &amp; Paginate
            </button>
          </div>

          {view === 'grid' && (
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white border border-[#DCE4E8] text-xs font-medium text-[#111827]">
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="p-1 rounded-full hover:bg-[#F4F7F8]"
                title="Previous week"
              >
                <ChevronLeft className="w-4 h-4 text-[#475569]" />
              </button>
              <CalendarDays className="w-3.5 h-3.5 text-[#0E5B64]" />
              <span className="px-1 tabular-nums">
                {weekDays[0].dayName} {weekDays[0].dayNum} – {weekDays[6].dayName} {weekDays[6].dayNum}
              </span>
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="p-1 rounded-full hover:bg-[#F4F7F8]"
                title="Next week"
              >
                <ChevronRight className="w-4 h-4 text-[#475569]" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={resetFilters}
            className="w-10 h-10 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#F8FAFB] text-[#475569] flex items-center justify-center"
            title="Reset filters"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {isCoordinator && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="w-10 h-10 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white flex items-center justify-center shadow-sm"
              title="Create shift"
            >
              <Plus className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs flex items-center justify-between gap-3 border ${
            banner.type === 'error'
              ? 'bg-[#FDEEEE] border-[#F5C2C0] text-[#991B1B]'
              : 'bg-[#EDF7F7] border-[#BBE0E3] text-[#0E5B64]'
          }`}
        >
          <span className="font-medium">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Goal 6 Filter Bar */}
      <section className="bg-white rounded-2xl border border-[#E6ECEF] p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            type="text"
            placeholder="Search program name or location..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4F7F8] border border-transparent focus:border-[#0E5B64]/30 focus:bg-white focus:outline-none text-xs text-[#111827]"
          />
        </div>

        <select
          value={program}
          onChange={(e) => {
            setProgram(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-[#F4F7F8] text-xs text-[#111827] font-medium"
        >
          <option value="all">All Visible Programs ({visiblePrograms.length})</option>
          {visiblePrograms.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-[#F4F7F8] text-xs text-[#111827] font-medium"
        >
          <option value="all">All Fill States</option>
          <option value="open">Open</option>
          <option value="partial">Partially Filled</option>
          <option value="filled">Filled</option>
          <option value="closed">Closed</option>
        </select>

        <input
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setPage(1);
            if (e.target.value) setView('list');
          }}
          className="px-3 py-2 rounded-xl bg-[#F4F7F8] text-xs text-[#111827] font-medium tabular-nums"
          title="Filter by specific date"
        />

        {!isCoordinator && (
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F7F8] text-xs font-medium text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => {
                setMine(e.target.checked);
                setPage(1);
              }}
              className="accent-[#0E5B64]"
            />
            My signups
          </label>
        )}

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-[#F4F7F8] text-xs text-[#111827] font-medium"
        >
          <option value="date">Sort: Date</option>
          <option value="start_time">Sort: Start Time</option>
          <option value="fill_state">Sort: Fill State</option>
        </select>
      </section>

      {shiftsQuery.isLoading ? (
        <div className="py-12 text-center text-xs text-[#64748B]">Loading schedule...</div>
      ) : view === 'grid' ? (
        <section className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[980px]">
              <div className="grid grid-cols-[230px_repeat(7,minmax(0,1fr))] border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#334155]">
                <div className="px-5 py-3.5 border-r border-[#F1F5F9]">Program &amp; Weekly Need</div>
                {weekDays.map((wd) => (
                  <div
                    key={wd.iso}
                    className={`py-3.5 text-center border-r last:border-r-0 border-[#F1F5F9] ${
                      wd.isToday ? 'bg-[#EDF7F7]/60 text-[#0E5B64]' : ''
                    }`}
                  >
                    {wd.dayName}{' '}
                    <span className={wd.isToday ? 'font-semibold' : 'font-normal text-[#94A3B8]'}>
                      {wd.dayNum}
                    </span>
                  </div>
                ))}
              </div>

              <div className="divide-y divide-[#F1F5F9]">
                {rowsPrograms.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#64748B]">
                    No visible programs found.
                  </div>
                ) : (
                  rowsPrograms.map((prog, idx) => {
                    const progShifts = shifts.filter((s) => s.program_id === prog.id);
                    const openSpots = progShifts.reduce(
                      (acc, s) => acc + (s.fill_state === 'closed' ? 0 : Math.max(0, s.required_headcount - s.active_count)),
                      0
                    );
                    const style = PROGRAM_BADGE_STYLES[idx % PROGRAM_BADGE_STYLES.length];
                    const initials = prog.name
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <div key={prog.id} className="grid grid-cols-[230px_repeat(7,minmax(0,1fr))] items-stretch">
                        <div className="px-5 py-4 border-r border-[#F1F5F9] flex items-center gap-3 bg-white">
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                            style={{ backgroundColor: style.bg, color: style.color }}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <Link
                              to={`/programs/${prog.id}`}
                              className="text-xs font-semibold text-[#111827] hover:text-[#0E5B64] truncate block"
                            >
                              {prog.name}
                            </Link>
                            <div className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                              {progShifts.length} shifts &bull; {openSpots} spots open
                            </div>
                          </div>
                        </div>

                        {weekDays.map((wd) => {
                          const cellShifts = progShifts.filter(
                            (s) => toOrgIsoDate(s.starts_at) === wd.iso
                          );
                          return (
                            <div
                              key={wd.iso}
                              className="p-2 border-r last:border-r-0 border-[#F1F5F9] min-h-[104px] space-y-2 bg-white"
                            >
                              {cellShifts.map((s) => {
                                const meta = getStateMeta(s.fill_state);
                                return (
                                  <Link
                                    key={s.id}
                                    to={`/shifts/${s.id}`}
                                    className={`block w-full text-left ${meta.tile} rounded-lg p-2.5 hover:shadow-sm transition-all`}
                                  >
                                    <div className="text-xs font-semibold text-[#111827] tabular-nums">
                                      {formatShortTimeRange(s.starts_at, s.ends_at)}
                                    </div>
                                    <div className={`text-xs font-medium ${meta.text} truncate mt-0.5`}>
                                      {s.title || s.location}
                                    </div>
                                    <div className="flex items-center justify-between gap-1 mt-1.5 text-xs text-[#475569] tabular-nums">
                                      <span>
                                        II {s.active_count}/{s.required_headcount}
                                        {s.is_signed_up ? ' • You' : ''}
                                      </span>
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="px-5 py-3 bg-[#FAFCFC] border-t border-[#E6ECEF] flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D9534F]" /> Open
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D99B26]" /> Partially Filled
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0E6B74]" /> Filled
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#5B5CE6]" /> Closed
              </span>
            </div>
            <span>Click any shift tile to view roster, sign up, or inspect history</span>
          </div>
        </section>
      ) : (
        <section className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3.5 px-5">Shift &amp; Location</th>
                  <th className="py-3.5 px-4">Program</th>
                  <th className="py-3.5 px-4">Date &amp; Time</th>
                  <th className="py-3.5 px-4">Fill State</th>
                  <th className="py-3.5 px-4 text-right">Headcount</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {shifts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-[#64748B]">
                      No shifts match your current filters.
                    </td>
                  </tr>
                ) : (
                  shifts.map((s) => {
                    const pct = Math.min(100, Math.round((s.active_count / s.required_headcount) * 100));
                    return (
                      <tr key={s.id} className="hover:bg-[#F8FAFB] transition-colors">
                        <td className="py-3.5 px-5">
                          <Link
                            to={`/shifts/${s.id}`}
                            className="font-semibold text-[#111827] hover:text-[#0E5B64] hover:underline"
                          >
                            {s.title || s.location}
                          </Link>
                          <div className="text-xs text-[#64748B]">{s.location}</div>
                        </td>
                        <td className="py-3.5 px-4 text-[#334155]">
                          <Link to={`/programs/${s.program_id}`} className="hover:underline">
                            {s.program_name}
                          </Link>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <div className="font-medium text-[#111827]">{formatShiftDate(s.starts_at)}</div>
                          <div className="text-xs text-[#64748B]">
                            {formatShiftTimeRange(s.starts_at, s.ends_at)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <StateBadge state={s.fill_state} />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-1.5 rounded-full bg-[#EAEFF2] overflow-hidden">
                              <div className="h-full rounded-full bg-[#0E5B64]" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="font-semibold text-[#111827] tabular-nums">
                              {s.active_count} / {s.required_headcount}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right">{renderActionBtn(s)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 border-t border-[#E6ECEF] bg-[#FAFCFC] flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
            <span className="tabular-nums">
              Page {page} of {totalPages} ({total} total matches)
            </span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setPage(pNum)}
                  className={`w-8 h-8 rounded-full text-xs font-medium ${
                    pNum === page
                      ? 'bg-[#0E5B64] text-white'
                      : 'bg-white border border-[#DCE4E8] text-[#475569] hover:bg-[#F4F7F8]'
                  }`}
                >
                  {pNum}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <CreateShiftModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(msg) => setBanner({ type: 'success', text: msg })}
      />

      <Modal
        open={Boolean(assignShift)}
        onClose={() => setAssignShift(null)}
        title="Assign Volunteer to Shift"
        subtitle={
          assignShift
            ? `${assignShift.title || assignShift.location} • ${assignShift.program_name}`
            : undefined
        }
      >
        {assignShift && (() => {
          const eligibleMembers = (volunteersQuery.data?.volunteers ?? []).filter((v) =>
            v.programs.some((p) => p.id === assignShift.program_id)
          );
          const effectiveVolId =
            assignVolId && eligibleMembers.some((v) => v.id === assignVolId)
              ? assignVolId
              : eligibleMembers[0]?.id ?? '';

          return (
            <div className="space-y-4 text-xs">
              {assignError && (
                <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] font-medium">
                  {assignError}
                </div>
              )}

              <div className="rounded-xl bg-[#F4F7F8] p-3 text-[#475569] space-y-0.5 tabular-nums">
                <div className="font-semibold text-[#111827]">{formatShiftDate(assignShift.starts_at)}</div>
                <div>
                  {formatShiftTimeRange(assignShift.starts_at, assignShift.ends_at)} &bull;{' '}
                  {assignShift.active_count} / {assignShift.required_headcount} filled
                </div>
              </div>

              {eligibleMembers.length === 0 ? (
                <div className="rounded-xl border border-[#E6ECEF] p-4 text-center text-[#64748B] space-y-2">
                  <p>No volunteers belong to {assignShift.program_name} yet.</p>
                  <Link
                    to={`/programs/${assignShift.program_id}`}
                    className="inline-block font-semibold text-[#0E5B64] hover:underline"
                  >
                    Add members in Program Detail &rarr;
                  </Link>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block font-medium text-[#475569] mb-1">
                      Select program member
                    </label>
                    <select
                      value={effectiveVolId}
                      onChange={(e) => setAssignVolId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] font-medium"
                    >
                      {eligibleMembers.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAssignShift(null)}
                      className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#475569] font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={assignMut.isPending || !effectiveVolId}
                      onClick={() => {
                        setAssignError('');
                        assignMut.mutate({ shiftId: assignShift.id, volunteerId: effectiveVolId });
                      }}
                      className="px-5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white font-medium disabled:opacity-60"
                    >
                      {assignMut.isPending ? 'Assigning...' : 'Assign Volunteer'}
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
