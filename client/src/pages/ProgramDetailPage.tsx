import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type RecurringResult } from '../api/client';
import { CreateShiftModal } from '../components/CreateShiftModal';
import { Modal } from '../components/Modal';
import { StateBadge } from '../components/StateBadge';
import { useAuth } from '../context/AuthContext';
import { formatShiftDate, formatShiftTimeRange } from '../utils/date';

export function ProgramDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isCoordinator = user?.role === 'coordinator';

  const [tab, setTab] = useState<'shifts' | 'members'>('shifts');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [selectedVolId, setSelectedVolId] = useState('');
  const [addShiftOpen, setAddShiftOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // Recurring schedule modal state
  const [recOpen, setRecOpen] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recDay, setRecDay] = useState(3);
  const [recTime, setRecTime] = useState('09:00');
  const [recDur, setRecDur] = useState(180);
  const [recLoc, setRecLoc] = useState('');
  const [recReq, setRecReq] = useState(3);
  const [recStart, setRecStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [recEnd, setRecEnd] = useState(
    () => new Date(Date.now() + 28 * 86400_000).toISOString().slice(0, 10)
  );
  const [recHolidays, setRecHolidays] = useState('');
  const [recResult, setRecResult] = useState<RecurringResult | null>(null);
  const [recError, setRecError] = useState('');

  const detailQuery = useQuery({
    queryKey: ['program', id],
    queryFn: () => api.programDetail(id!),
    enabled: Boolean(id),
  });

  const volunteersQuery = useQuery({
    queryKey: ['volunteers'],
    queryFn: api.volunteers,
    enabled: isCoordinator,
  });

  const refreshProgram = () => {
    qc.invalidateQueries({ queryKey: ['program', id] });
    qc.invalidateQueries({ queryKey: ['programs'] });
    qc.invalidateQueries({ queryKey: ['shifts'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['alerts'] });
    qc.invalidateQueries({ queryKey: ['volunteers'] });
  };

  const archiveMut = useMutation({
    mutationFn: (archived: boolean) =>
      archived ? api.restoreProgram(id!) : api.archiveProgram(id!),
    onSuccess: (_res, wasArchived) => {
      refreshProgram();
      setBanner({
        type: 'success',
        text: wasArchived ? 'Program restored.' : 'Program archived.',
      });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const updateMut = useMutation({
    mutationFn: () => api.updateProgram(id!, { name: editName, description: editDesc }),
    onSuccess: () => {
      refreshProgram();
      setEditOpen(false);
      setBanner({ type: 'success', text: 'Program details updated.' });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const addMemberMut = useMutation({
    mutationFn: (userId: string) => api.addProgramMember(id!, userId),
    onSuccess: () => {
      refreshProgram();
      setBanner({ type: 'success', text: 'Volunteer added to program.' });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const removeMemberMut = useMutation({
    mutationFn: (userId: string) => api.removeProgramMember(id!, userId),
    onSuccess: () => {
      refreshProgram();
      setBanner({ type: 'success', text: 'Volunteer removed from program.' });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const runRecurring = async (dryRun: boolean) => {
    setRecError('');
    try {
      const holidays = recHolidays
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.generateRecurring(id!, {
        title: recTitle,
        dayOfWeek: recDay,
        startTime: recTime,
        durationMin: recDur,
        location: recLoc,
        requiredHeadcount: recReq,
        startDate: recStart,
        endDate: recEnd,
        holidays,
        dryRun,
      });
      setRecResult(res);
      if (!dryRun) {
        refreshProgram();
        setBanner({
          type: 'success',
          text: `Recurring schedule complete: ${res.created.length} created, ${res.skipped.length} skipped.`,
        });
      }
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Recurring generation failed');
    }
  };

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-xs text-[#64748B]">Loading program...</div>;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-2xl bg-[#FDEEEE] border border-[#F5C2C0] p-4 text-xs text-[#991B1B]">
        Program not found or inaccessible.
      </div>
    );
  }

  const { program, shifts, members } = detailQuery.data;
  const isArchived = program.archived_at !== null;
  const memberIds = new Set(members.map((m) => m.id));
  const addableVolunteers = (volunteersQuery.data?.volunteers ?? []).filter((v) => !memberIds.has(v.id));
  const effectiveAddId = selectedVolId && !memberIds.has(selectedVolId) ? selectedVolId : addableVolunteers[0]?.id ?? '';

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
      <div className="bg-white rounded-2xl border border-[#E6ECEF] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to="/programs" className="inline-flex items-center gap-1 text-xs font-medium text-[#0E5B64] hover:underline mb-2">
              &larr; Back to Programs
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-[#0D1117]">{program.name}</h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  isArchived ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#EDF7F7] text-[#0E6B74]'
                }`}
              >
                {isArchived ? 'Archived' : 'Active'}
              </span>
            </div>
            <p className="text-xs text-[#64748B] mt-1.5 max-w-2xl leading-relaxed">
              {program.description}
            </p>
          </div>

          {isCoordinator && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => api.downloadRosterCsv(program.id, program.name)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#F8FAFB] text-xs font-medium text-[#334155]"
              >
                <Download className="w-3.5 h-3.5 text-[#64748B]" />
                Export Roster CSV
              </button>

              {!isArchived && (
                <button
                  type="button"
                  onClick={() => {
                    setRecResult(null);
                    setRecError('');
                    setRecOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0E5B64] hover:bg-[#0B4A52] text-white text-xs font-medium"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  Recurring Schedule
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setEditName(program.name);
                  setEditDesc(program.description);
                  setEditOpen(true);
                }}
                className="px-3.5 py-2 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#F8FAFB] text-xs font-medium text-[#334155]"
              >
                Edit
              </button>

              <button
                type="button"
                onClick={() => archiveMut.mutate(isArchived)}
                disabled={archiveMut.isPending}
                className="px-3.5 py-2 rounded-full bg-white border border-[#DCE4E8] hover:bg-[#FDEEEE] hover:text-[#B91C1C] hover:border-[#F5C2C0] text-xs font-medium text-[#475569] transition-colors"
              >
                {isArchived ? 'Restore' : 'Archive'}
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 pt-1 border-t border-[#F1F5F9] flex items-center gap-6">
          <button
            type="button"
            onClick={() => setTab('shifts')}
            className={`py-2.5 text-xs border-b-2 transition-colors ${
              tab === 'shifts'
                ? 'font-semibold text-[#0E5B64] border-[#0E5B64]'
                : 'font-medium text-[#64748B] hover:text-[#111827] border-transparent'
            }`}
          >
            Shifts ({shifts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`py-2.5 text-xs border-b-2 transition-colors ${
              tab === 'members'
                ? 'font-semibold text-[#0E5B64] border-[#0E5B64]'
                : 'font-medium text-[#64748B] hover:text-[#111827] border-transparent'
            }`}
          >
            Members &amp; Hours ({members.length})
          </button>
        </div>
      </div>

      {tab === 'shifts' ? (
        <div className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECEF] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0D1117]">Program Shifts</h2>
              <p className="text-xs text-[#64748B] mt-0.5">All shifts belonging to this program</p>
            </div>
            {isCoordinator && !isArchived && (
              <button
                type="button"
                onClick={() => setAddShiftOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
              >
                + Add Shift
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3 px-5">Date &amp; Time</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Fill State</th>
                  <th className="py-3 px-4 text-right">Headcount</th>
                  <th className="py-3 px-5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {shifts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#64748B]">
                      No shifts scheduled in this program yet.
                    </td>
                  </tr>
                ) : (
                  shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F8FAFB]">
                      <td className="py-3.5 px-5 tabular-nums">
                        <div className="font-semibold text-[#111827]">{formatShiftDate(s.starts_at)}</div>
                        <div className="text-xs text-[#64748B]">
                          {formatShiftTimeRange(s.starts_at, s.ends_at)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#334155]">
                        <div className="font-medium text-[#111827]">{s.title || s.location}</div>
                        {s.title && <div className="text-xs text-[#64748B]">{s.location}</div>}
                      </td>
                      <td className="py-3.5 px-4 text-[#64748B] tabular-nums">{s.duration_min} min</td>
                      <td className="py-3.5 px-4">
                        <StateBadge state={s.fill_state} />
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[#111827] tabular-nums">
                        {s.active_count} / {s.required_headcount}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <Link
                          to={`/shifts/${s.id}`}
                          className="text-xs font-semibold text-[#0E5B64] hover:underline"
                        >
                          {isCoordinator ? 'Manage & Timeline' : 'View Shift'}
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECEF] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0D1117]">Program Roster</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Volunteers must belong to this program before signing up for its shifts
              </p>
            </div>
            {isCoordinator && addableVolunteers.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={effectiveAddId}
                  onChange={(e) => setSelectedVolId(e.target.value)}
                  className="px-3 py-2 rounded-full bg-[#F4F7F8] border border-[#E6ECEF] text-xs text-[#111827]"
                >
                  {addableVolunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.email})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => effectiveAddId && addMemberMut.mutate(effectiveAddId)}
                  disabled={addMemberMut.isPending}
                  className="px-3.5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium"
                >
                  Add Volunteer
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3 px-5">Volunteer</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4 text-right tabular-nums">Upcoming Active Signups</th>
                  <th className="py-3 px-4 text-right tabular-nums">Total Hours</th>
                  <th className="py-3 px-5 text-right">Membership</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAFB]">
                    <td className="py-3.5 px-5 font-semibold text-[#111827]">{m.name}</td>
                    <td className="py-3.5 px-4 text-[#64748B]">{m.email}</td>
                    <td className="py-3.5 px-4 text-right tabular-nums">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-medium ${
                          m.upcoming_signups > 0
                            ? 'bg-[#EDF7F7] text-[#0E6B74]'
                            : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {m.upcoming_signups}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-[#111827] tabular-nums">
                      {(m.total_minutes / 60).toFixed(2)} hrs
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {isCoordinator ? (
                        <button
                          type="button"
                          onClick={() => removeMemberMut.mutate(m.id)}
                          disabled={removeMemberMut.isPending}
                          className="px-3 py-1 rounded-full border border-[#DCE4E8] hover:bg-[#FDEEEE] hover:text-[#B91C1C] hover:border-[#F5C2C0] text-xs font-medium text-[#475569]"
                        >
                          Remove
                        </button>
                      ) : (
                        <span className="text-[#94A3B8]">Member</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CreateShiftModal
        open={addShiftOpen}
        onClose={() => setAddShiftOpen(false)}
        defaultProgramId={program.id}
        onCreated={(msg) => setBanner({ type: 'success', text: msg })}
      />

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Program">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMut.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-[#475569] mb-1">Program name</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Description</label>
            <textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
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
            <button type="submit" className="px-5 py-2 rounded-full bg-[#0D1117] text-white font-medium">
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="Generate Recurring Schedule"
        subtitle="Bulk-create weekly shifts with holiday exclusions & duplicate protection"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          {recError && (
            <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] font-medium">
              {recError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-[#475569] mb-1">Shift label (optional)</label>
              <input
                type="text"
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="e.g., Weekly Pantry Sort"
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Day of week</label>
              <select
                value={recDay}
                onChange={(e) => setRecDay(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] font-medium"
              >
                <option value={1}>Monday</option>
                <option value={2}>Tuesday</option>
                <option value={3}>Wednesday</option>
                <option value={4}>Thursday</option>
                <option value={5}>Friday</option>
                <option value={6}>Saturday</option>
                <option value={7}>Sunday</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Start time &amp; duration (min)</label>
              <div className="flex gap-2">
                <input
                  type="time"
                  value={recTime}
                  onChange={(e) => setRecTime(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
                />
                <input
                  type="number"
                  min={15}
                  step={15}
                  value={recDur}
                  onChange={(e) => setRecDur(Number(e.target.value))}
                  className="w-24 px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Required headcount</label>
              <input
                type="number"
                min={1}
                value={recReq}
                onChange={(e) => setRecReq(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Location</label>
              <input
                type="text"
                value={recLoc}
                onChange={(e) => setRecLoc(e.target.value)}
                placeholder="e.g., Oak St Warehouse"
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Holiday exclusions (comma-separated YYYY-MM-DD)</label>
              <input
                type="text"
                value={recHolidays}
                onChange={(e) => setRecHolidays(e.target.value)}
                placeholder="2026-12-25, 2027-01-01"
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">Start date</label>
              <input
                type="date"
                value={recStart}
                onChange={(e) => setRecStart(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-[#475569] mb-1">End date</label>
              <input
                type="date"
                value={recEnd}
                onChange={(e) => setRecEnd(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] tabular-nums"
              />
            </div>
          </div>

          {recResult && (
            <div className="rounded-2xl border border-[#E6ECEF] bg-[#FAFCFC] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0D1117]">Schedule Result</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EDF7F7] text-[#0E6B74] font-medium tabular-nums">
                  {recResult.created.length} created &bull; {recResult.skipped.length} skipped
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-[#E6ECEF] p-3 max-h-40 overflow-y-auto no-scrollbar">
                  <div className="font-semibold text-[#0E6B74] mb-1.5">
                    Created ({recResult.created.length})
                  </div>
                  <ul className="space-y-1 text-[#334155] tabular-nums">
                    {recResult.created.map((c) => (
                      <li key={c.date}>&bull; {c.date}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white rounded-xl border border-[#E6ECEF] p-3 max-h-40 overflow-y-auto no-scrollbar">
                  <div className="font-semibold text-[#B91C1C] mb-1.5">
                    Skipped ({recResult.skipped.length})
                  </div>
                  <ul className="space-y-1 text-[#334155] tabular-nums">
                    {recResult.skipped.map((sk) => (
                      <li key={sk.date} className="flex items-center justify-between">
                        <span>{sk.date}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#FDF6E9] text-[#A16207]">
                          {sk.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => runRecurring(true)}
              className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#334155] font-medium hover:bg-[#F8FAFB]"
            >
              Dry Run Preview
            </button>
            <button
              type="button"
              onClick={() => runRecurring(false)}
              className="px-5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white font-medium"
            >
              Generate Shifts
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
