import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type UserRole } from '../api/client';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';

export function VolunteersPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'volunteers' | 'coordinators'>('volunteers');
  const [q, setQ] = useState('');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Create Coordinator Modal state
  const [coordModalOpen, setCoordModalOpen] = useState(false);
  const [coordName, setCoordName] = useState('');
  const [coordEmail, setCoordEmail] = useState('');
  const [coordPassword, setCoordPassword] = useState('');
  const [coordError, setCoordError] = useState('');

  const volQuery = useQuery({
    queryKey: ['volunteers'],
    queryFn: api.volunteers,
  });

  const roleMut = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      api.updateUserRole(userId, role),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['volunteers'] });
      setBanner({
        type: 'success',
        text:
          res.user.role === 'coordinator'
            ? `${res.user.name} promoted to Coordinator. Their coordinator tools activate on next page refresh or sign-in.`
            : `${res.user.name} changed to Volunteer.`,
      });
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const createCoordMut = useMutation({
    mutationFn: () => api.createCoordinator(coordName, coordEmail, coordPassword),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['volunteers'] });
      setCoordModalOpen(false);
      setCoordName('');
      setCoordEmail('');
      setCoordPassword('');
      setCoordError('');
      setTab('coordinators');
      setBanner({
        type: 'success',
        text: `Coordinator account created for ${res.coordinator.name} (${res.coordinator.email}).`,
      });
    },
    onError: (err: Error) => setCoordError(err.message),
  });

  const s = q.trim().toLowerCase();
  const volunteers = (volQuery.data?.volunteers ?? []).filter((v) => {
    if (!s) return true;
    return (
      v.name.toLowerCase().includes(s) ||
      v.email.toLowerCase().includes(s) ||
      v.programs.some((p) => p.name.toLowerCase().includes(s))
    );
  });

  const coordinators = (volQuery.data?.coordinators ?? []).filter((c) => {
    if (!s) return true;
    return c.name.toLowerCase().includes(s) || c.email.toLowerCase().includes(s);
  });

  const handleCreateCoord = (e: React.FormEvent) => {
    e.preventDefault();
    setCoordError('');
    createCoordMut.mutate();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">
            Volunteers &amp; Coordinators
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Manage M:N program memberships, promote volunteers to coordinators, or onboard new coordinators
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-white p-1 rounded-full border border-[#DCE4E8]">
            <button
              type="button"
              onClick={() => setTab('volunteers')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all tabular-nums ${
                tab === 'volunteers'
                  ? 'bg-[#0E5B64] text-white'
                  : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Volunteers ({volunteers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('coordinators')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all tabular-nums ${
                tab === 'coordinators'
                  ? 'bg-[#0E5B64] text-white'
                  : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Coordinators ({coordinators.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCoordError('');
              setCoordModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Coordinator
          </button>
        </div>
      </div>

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

      <div className="bg-white rounded-2xl border border-[#E6ECEF] p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="text"
            placeholder={
              tab === 'volunteers'
                ? 'Filter by volunteer name, email, or program...'
                : 'Filter coordinators by name or email...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4F7F8] border border-transparent focus:border-[#0E5B64]/30 focus:bg-white focus:outline-none text-xs"
          />
        </div>
      </div>

      <section className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
        {volQuery.isLoading ? (
          <div className="py-10 text-center text-xs text-[#64748B]">Loading directory...</div>
        ) : tab === 'volunteers' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3.5 px-5">Volunteer</th>
                  <th className="py-3.5 px-4">Program Memberships</th>
                  <th className="py-3.5 px-4 text-right tabular-nums">Upcoming Shifts</th>
                  <th className="py-3.5 px-4 text-right tabular-nums">Total Hours</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {volunteers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#64748B]">
                      No volunteers match your search.
                    </td>
                  </tr>
                ) : (
                  volunteers.map((v) => {
                    const initials = v.name
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <tr key={v.id} className="hover:bg-[#F8FAFB]">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[#EDF7F7] text-[#0E5B64] flex items-center justify-center font-semibold shrink-0">
                              {initials}
                            </div>
                            <div>
                              <div className="font-semibold text-[#111827]">{v.name}</div>
                              <div className="text-xs text-[#64748B]">{v.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {v.programs.length === 0 ? (
                              <span className="text-[#94A3B8]">No programs yet</span>
                            ) : (
                              v.programs.map((p) => (
                                <Link
                                  key={p.id}
                                  to={`/programs/${p.id}`}
                                  className="px-2.5 py-0.5 rounded-full bg-[#F4F7F8] border border-[#E6ECEF] text-[#334155] hover:border-[#0E5B64]/40"
                                >
                                  {p.name}
                                </Link>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-[#111827] tabular-nums">
                          {v.upcoming_shifts}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#0E5B64] tabular-nums">
                          {(v.total_minutes / 60).toFixed(2)} hrs
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => roleMut.mutate({ userId: v.id, role: 'coordinator' })}
                              disabled={roleMut.isPending}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0E5B64] hover:bg-[#0B4A52] text-white font-medium"
                              title="Promote to Coordinator"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Promote
                            </button>
                            <Link
                              to="/programs"
                              className="px-3 py-1.5 rounded-full border border-[#DCE4E8] hover:bg-[#F4F7F8] font-medium text-[#334155]"
                            >
                              Programs
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[620px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3.5 px-5">Coordinator</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-5 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {coordinators.map((c) => {
                  const initials = c.name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const isMe = c.id === user?.id;
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFB]">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#0E5B64] text-white flex items-center justify-center font-semibold shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-[#111827]">
                              {c.name}{' '}
                              {isMe && (
                                <span className="ml-1.5 px-2 py-0.5 rounded-full bg-[#EDF7F7] text-[#0E5B64] font-medium">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#64748B]">{c.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EDF7F7] text-[#0E6B74] font-medium">
                          Coordinator
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {isMe ? (
                          <span className="text-[#94A3B8]">Active admin</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => roleMut.mutate({ userId: c.id, role: 'volunteer' })}
                            disabled={roleMut.isPending}
                            className="px-3 py-1.5 rounded-full border border-[#DCE4E8] hover:bg-[#FDEEEE] hover:text-[#B91C1C] hover:border-[#F5C2C0] font-medium text-[#475569]"
                          >
                            Set as Volunteer
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={coordModalOpen}
        onClose={() => setCoordModalOpen(false)}
        title="Create Coordinator Account"
        subtitle="Add a new coordinator directly with full scheduling & program permissions"
      >
        <form onSubmit={handleCreateCoord} className="space-y-4 text-xs">
          {coordError && (
            <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] font-medium">
              {coordError}
            </div>
          )}
          <div>
            <label className="block font-medium text-[#475569] mb-1">Full name</label>
            <input
              type="text"
              required
              value={coordName}
              onChange={(e) => setCoordName(e.target.value)}
              placeholder="Samira Patel"
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Email address</label>
            <input
              type="email"
              required
              value={coordEmail}
              onChange={(e) => setCoordEmail(e.target.value)}
              placeholder="samira@harbor.org"
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Initial password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={coordPassword}
              onChange={(e) => setCoordPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCoordModalOpen(false)}
              className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#475569] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createCoordMut.isPending}
              className="px-5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white font-medium disabled:opacity-60"
            >
              {createCoordMut.isPending ? 'Creating...' : 'Create Coordinator'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
