import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Modal } from '../components/Modal';
import { getStateMeta, StateBadge } from '../components/StateBadge';
import { useAuth } from '../context/AuthContext';
import { formatShiftDate, formatShiftTimeRange, formatTimestamp, toOrgIsoDate, toOrgTime24 } from '../utils/date';

export function ShiftDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isCoordinator = user?.role === 'coordinator';

  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [selectedVolId, setSelectedVolId] = useState('');
  const [note, setNote] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editDur, setEditDur] = useState(180);
  const [editLoc, setEditLoc] = useState('');
  const [editReq, setEditReq] = useState(1);

  const shiftQuery = useQuery({
    queryKey: ['shift', id],
    queryFn: () => api.shiftDetail(id!),
    enabled: Boolean(id),
  });

  const volunteersQuery = useQuery({
    queryKey: ['volunteers'],
    queryFn: api.volunteers,
    enabled: isCoordinator,
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['shift', id] });
    qc.invalidateQueries({ queryKey: ['shifts'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['alerts'] });
    qc.invalidateQueries({ queryKey: ['program'] });
  };

  const signupMut = useMutation({
    mutationFn: (volunteerId?: string) => api.signupShift(id!, volunteerId),
    onSuccess: (res) => {
      setBanner({
        type: 'success',
        text: `Signup recorded. Fill state is ${getStateMeta(res.fillState).label}.`,
      });
      refreshAll();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const cancelMut = useMutation({
    mutationFn: (volunteerId?: string) => api.cancelSignup(id!, volunteerId),
    onSuccess: (res) => {
      setBanner({
        type: 'success',
        text: `Signup cancelled. Fill state is ${getStateMeta(res.fillState).label}.`,
      });
      refreshAll();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const closeMut = useMutation({
    mutationFn: () => api.closeShift(id!),
    onSuccess: () => {
      setBanner({
        type: 'success',
        text: 'Shift closed and locked. Signups, cancellations, and edits are now disabled.',
      });
      refreshAll();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const deleteMut = useMutation({
    mutationFn: () => api.deleteShift(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      navigate('/shifts');
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const editMut = useMutation({
    mutationFn: () =>
      api.updateShift(id!, {
        title: editTitle,
        date: editDate,
        startTime: editTime,
        durationMin: editDur,
        location: editLoc,
        requiredHeadcount: editReq,
      }),
    onSuccess: () => {
      setEditOpen(false);
      setBanner({ type: 'success', text: 'Shift updated and logged to history.' });
      refreshAll();
    },
    onError: (err: Error) => {
      setEditOpen(false);
      setBanner({ type: 'error', text: err.message });
    },
  });

  const noteMut = useMutation({
    mutationFn: () => api.addShiftNote(id!, note),
    onSuccess: () => {
      setNote('');
      setBanner({ type: 'success', text: 'Coordinator note appended to immutable shift history.' });
      refreshAll();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  if (shiftQuery.isLoading) {
    return <div className="py-12 text-center text-xs text-[#64748B]">Loading shift...</div>;
  }

  if (shiftQuery.isError || !shiftQuery.data) {
    return (
      <div className="rounded-2xl bg-[#FDEEEE] border border-[#F5C2C0] p-4 text-xs text-[#991B1B]">
        Shift not found or you do not have access to this program.
      </div>
    );
  }

  const s = shiftQuery.data.shift;
  const isClosed = s.fill_state === 'closed';
  const meta = getStateMeta(s.fill_state);
  const pct = Math.min(100, Math.round((s.active_count / s.required_headcount) * 100));
  const volunteers = volunteersQuery.data?.volunteers ?? [];
  const effectiveVolId = selectedVolId || volunteers[0]?.id || '';

  const openEdit = () => {
    setEditTitle(s.title);
    setEditDate(toOrgIsoDate(s.starts_at));
    setEditTime(toOrgTime24(s.starts_at));
    setEditDur(s.duration_min);
    setEditLoc(s.location);
    setEditReq(s.required_headcount);
    setEditOpen(true);
  };

  return (
    <div className="space-y-5">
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

      {/* Header Card */}
      <section className="bg-white rounded-2xl border border-[#E6ECEF] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#64748B] mb-2">
              <Link to="/shifts" className="font-medium text-[#0E5B64] hover:underline">
                &larr; Schedule
              </Link>
              <span>/</span>
              <Link to={`/programs/${s.program_id}`} className="hover:underline">
                {s.program_name}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-[#0D1117]">
                {s.title || s.location}
              </h1>
              <StateBadge state={s.fill_state} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCoordinator ? (
              <>
                {!isClosed && (
                  <>
                    <button
                      type="button"
                      onClick={openEdit}
                      className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#F8FAFB] text-xs font-medium text-[#334155]"
                    >
                      Edit Shift
                    </button>
                    <button
                      type="button"
                      onClick={() => closeMut.mutate()}
                      disabled={closeMut.isPending}
                      className="px-4 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
                    >
                      Close Shift
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate()}
                      disabled={deleteMut.isPending}
                      className="px-3.5 py-2 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#FDEEEE] hover:text-[#B91C1C] hover:border-[#F5C2C0] text-xs font-medium text-[#64748B]"
                    >
                      Delete
                    </button>
                  </>
                )}
                {isClosed && (
                  <span className="px-4 py-2 rounded-full bg-[#EFEFFE] text-[#4338CA] text-xs font-semibold">
                    Closed &amp; Locked
                  </span>
                )}
              </>
            ) : isClosed ? (
              <span className="px-4 py-2 rounded-full bg-[#EFEFFE] text-[#4338CA] text-xs font-semibold">
                Closed &amp; Locked
              </span>
            ) : s.is_signed_up ? (
              <button
                type="button"
                onClick={() => cancelMut.mutate(undefined)}
                disabled={cancelMut.isPending}
                className="px-4 py-2 rounded-full bg-[#FDEEEE] border border-[#F5C2C0] text-[#B91C1C] text-xs font-medium hover:bg-[#fbdcdc]"
              >
                Cancel My Signup
              </button>
            ) : (
              <button
                type="button"
                onClick={() => signupMut.mutate(undefined)}
                disabled={signupMut.isPending}
                className="px-5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
              >
                Sign Up for Shift
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#F1F5F9] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <div className="text-[#64748B]">Date</div>
            <div className="font-semibold text-[#111827] mt-0.5 tabular-nums">
              {formatShiftDate(s.starts_at)}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Time Window</div>
            <div className="font-semibold text-[#111827] mt-0.5 tabular-nums">
              {formatShiftTimeRange(s.starts_at, s.ends_at)} ({s.duration_min} min)
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Location</div>
            <div className="font-semibold text-[#111827] mt-0.5">{s.location}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Required Headcount</div>
            <div className="font-semibold text-[#111827] mt-0.5 tabular-nums">
              {s.active_count} / {s.required_headcount} volunteers
            </div>
          </div>
          <div className="flex flex-col justify-center">
            <div className="flex items-center justify-between text-[#64748B] mb-1.5">
              <span>Fill Progress</span>
              <span className="font-semibold text-[#0E5B64] tabular-nums">{pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#EAEFF2] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: meta.bar }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Roster + Immutable Timeline */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECEF]">
            <h2 className="text-sm font-semibold text-[#0D1117]">Shift Roster</h2>
            <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
              {s.active_count} active signup{s.active_count === 1 ? '' : 's'} &bull;{' '}
              {Math.max(0, s.required_headcount - s.active_count)} spot
              {s.required_headcount - s.active_count === 1 ? '' : 's'} remaining
            </p>
          </div>

          {isCoordinator && !isClosed && volunteers.length > 0 && (
            <div className="px-5 py-3.5 bg-[#FAFCFC] border-b border-[#E6ECEF] space-y-2">
              <label className="block text-xs font-medium text-[#475569]">
                Sign up a volunteer on their behalf
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={effectiveVolId}
                  onChange={(e) => setSelectedVolId(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-[#DCE4E8] text-xs text-[#111827]"
                >
                  {volunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.programs.some((p) => p.id === s.program_id) ? 'Member' : 'Non-member'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => effectiveVolId && signupMut.mutate(effectiveVolId)}
                  disabled={signupMut.isPending}
                  className="px-4 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium shrink-0"
                >
                  Assign
                </button>
              </div>
            </div>
          )}

          {s.signups.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No active signups yet.</div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {s.signups.map((sg) => {
                const initials = sg.volunteer_name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                const canCancel = !isClosed && (isCoordinator || sg.volunteer_id === user?.id);
                return (
                  <div key={sg.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center text-xs font-semibold shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#111827] truncate">
                          {sg.volunteer_name}
                        </div>
                        <div className="text-xs text-[#64748B] truncate">
                          {sg.created_by === sg.volunteer_id
                            ? 'Self-signup'
                            : `Added by ${sg.created_by_name}`}{' '}
                          &bull; {formatTimestamp(sg.created_at)}
                        </div>
                      </div>
                    </div>
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => cancelMut.mutate(sg.volunteer_id)}
                        disabled={cancelMut.isPending}
                        className="px-3 py-1 rounded-full border border-[#DCE4E8] hover:bg-[#FDEEEE] hover:text-[#B91C1C] hover:border-[#F5C2C0] text-xs font-medium text-[#475569] shrink-0"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Immutable Audit Timeline (Goal 9) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECEF] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0D1117]">Shift History</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Every creation, fill-state transition, signup, cancellation, and note
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4F7F8] border border-[#DCE4E8] text-xs font-medium text-[#475569]">
              <Lock className="w-3.5 h-3.5 text-[#0E5B64]" />
              Append-only &bull; Immutable
            </span>
          </div>

          {isCoordinator && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) noteMut.mutate();
              }}
              className="px-5 py-4 bg-[#FAFCFC] border-b border-[#E6ECEF]"
            >
              <label className="block text-xs font-medium text-[#475569] mb-2">
                Add coordinator note (permanent once posted)
              </label>
              <div className="flex gap-2">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  type="text"
                  placeholder="e.g., Loading dock B opens at 8:45 AM; bring work gloves."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#DCE4E8] focus:border-[#0E5B64] focus:outline-none text-xs text-[#111827]"
                />
                <button
                  type="submit"
                  disabled={noteMut.isPending || !note.trim()}
                  className="px-4 py-2 rounded-full bg-[#0E5B64] hover:bg-[#0B4A52] text-white text-xs font-medium shrink-0 disabled:opacity-50"
                >
                  Post Note
                </button>
              </div>
            </form>
          )}

          <div className="p-5">
            <ol className="relative border-l-2 border-[#E6ECEF] ml-3 space-y-5">
              {s.events.map((ev) => {
                let dotColor = 'bg-[#0E5B64]';
                let content: React.ReactNode = null;
                if (ev.type === 'state_changed') {
                  dotColor = 'bg-[#D99B26]';
                  content = (
                    <div className="text-xs font-medium text-[#111827]">
                      Fill state changed:{' '}
                      <span className="px-2 py-0.5 rounded-full bg-[#F4F7F8] text-[#475569]">
                        {ev.old_state ? getStateMeta(ev.old_state).label : ''}
                      </span>{' '}
                      &rarr;{' '}
                      <span className="px-2 py-0.5 rounded-full bg-[#EDF7F7] text-[#0E5B64] font-semibold">
                        {ev.new_state ? getStateMeta(ev.new_state).label : ''}
                      </span>
                    </div>
                  );
                } else if (ev.type === 'signup') {
                  dotColor = 'bg-[#0E6B74]';
                  const isSelf = !ev.subject_user_id || ev.actor_id === ev.subject_user_id;
                  content = isSelf ? (
                    <div className="text-xs text-[#111827]">
                      <strong>{ev.actor_name}</strong> signed up
                    </div>
                  ) : (
                    <div className="text-xs text-[#111827]">
                      <strong>{ev.actor_name}</strong> added{' '}
                      <strong>{ev.subject_user_name}</strong>
                    </div>
                  );
                } else if (ev.type === 'cancelled') {
                  dotColor = 'bg-[#D9534F]';
                  const isSelf = !ev.subject_user_id || ev.actor_id === ev.subject_user_id;
                  content = isSelf ? (
                    <div className="text-xs text-[#111827]">
                      <strong>{ev.actor_name}</strong> cancelled their signup
                      {ev.note && <span className="text-[#64748B]"> ({ev.note})</span>}
                    </div>
                  ) : (
                    <div className="text-xs text-[#111827]">
                      <strong>{ev.actor_name}</strong> cancelled signup for{' '}
                      <strong>{ev.subject_user_name}</strong>
                      {ev.note && <span className="text-[#64748B]"> ({ev.note})</span>}
                    </div>
                  );
                } else if (ev.type === 'note') {
                  dotColor = 'bg-[#5B5CE6]';
                  content = (
                    <div>
                      <div className="text-xs font-medium text-[#111827] mb-1">
                        Coordinator note by {ev.actor_name}
                      </div>
                      <div className="p-3 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-xs text-[#334155] leading-relaxed">
                        {ev.note}
                      </div>
                    </div>
                  );
                } else {
                  content = (
                    <div className="text-xs text-[#111827]">
                      <strong>{ev.actor_name}</strong> &bull; {ev.note || ev.type}
                    </div>
                  );
                }

                return (
                  <li key={ev.id} className="pl-5 relative">
                    <span className={`w-2.5 h-2.5 rounded-full ${dotColor} ring-4 ring-white absolute -left-[6px] top-1`} />
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-xs text-[#94A3B8] uppercase tracking-wider font-semibold">
                        {ev.type.replace('_', ' ')}
                      </span>
                      <span className="text-xs text-[#94A3B8] tabular-nums">
                        {formatTimestamp(ev.created_at)}
                      </span>
                    </div>
                    {content}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Shift">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editMut.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-[#475569] mb-1">Shift label</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#475569] mb-1">Date</label>
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Start time</label>
              <input
                type="time"
                required
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Duration (min)</label>
              <input
                type="number"
                required
                min={15}
                value={editDur}
                onChange={(e) => setEditDur(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Required headcount</label>
              <input
                type="number"
                required
                min={1}
                value={editReq}
                onChange={(e) => setEditReq(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Location</label>
            <input
              type="text"
              required
              value={editLoc}
              onChange={(e) => setEditLoc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#475569] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editMut.isPending}
              className="px-5 py-2 rounded-full bg-[#0D1117] text-white font-medium"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
