import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';

const BADGE_COLORS = [
  { bg: '#EDF7F7', color: '#0E6B74' },
  { bg: '#FDF6E9', color: '#B45309' },
  { bg: '#EFEFFE', color: '#4338CA' },
  { bg: '#ECFDF5', color: '#0F766E' },
];

export function ProgramsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isCoordinator = user?.role === 'coordinator';

  const [showArchived, setShowArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  const programsQuery = useQuery({
    queryKey: ['programs', showArchived],
    queryFn: () => api.programs(showArchived),
  });

  const createMut = useMutation({
    mutationFn: () => api.createProgram(name, description),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['programs'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setName('');
      setDescription('');
      setFormError('');
      setCreateOpen(false);
      setBanner('Program created.');
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const toggleArchiveMut = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      archived ? api.restoreProgram(id) : api.archiveProgram(id),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['programs'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      setBanner(vars.archived ? 'Program restored.' : 'Program archived (all shifts and history preserved).');
    },
  });

  const programs = programsQuery.data?.programs ?? [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    createMut.mutate();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">Programs</h1>
          <p className="text-xs text-[#64748B] mt-1">
            Ongoing volunteer initiatives, membership rosters, and recurring shift templates
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isCoordinator && (
            <div className="flex items-center bg-white p-1 rounded-full border border-[#DCE4E8]">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                  !showArchived ? 'bg-[#0E5B64] text-white' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                  showArchived ? 'bg-[#0E5B64] text-white' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Archived
              </button>
            </div>
          )}

          {isCoordinator && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Program
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="rounded-2xl px-4 py-3 text-xs flex items-center justify-between bg-[#EDF7F7] border border-[#BBE0E3] text-[#0E5B64]">
          <span className="font-medium">{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {programsQuery.isLoading ? (
        <div className="py-12 text-center text-xs text-[#64748B]">Loading programs...</div>
      ) : programs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E6ECEF] p-10 text-center text-xs text-[#64748B]">
          {showArchived
            ? 'No archived programs.'
            : isCoordinator
            ? 'No active programs created yet.'
            : 'You have not been added to any programs yet. Ask a coordinator to add you to a program so you can view and sign up for shifts.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {programs.map((p, idx) => {
            const style = BADGE_COLORS[idx % BADGE_COLORS.length];
            const initials = p.name
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            const isArchived = p.archived_at !== null;

            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-[#E6ECEF] p-5 hover:border-[#0E5B64]/40 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <Link to={`/programs/${p.id}`} className="flex items-center gap-3 group">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-sm font-semibold shrink-0"
                        style={{ backgroundColor: style.bg, color: style.color }}
                      >
                        {initials}
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-[#0D1117] group-hover:text-[#0E5B64]">
                          {p.name}
                        </h2>
                        <span
                          className={`text-xs font-medium ${
                            isArchived ? 'text-[#64748B]' : 'text-[#0E6B74]'
                          }`}
                        >
                          {isArchived ? 'Archived' : 'Active Program'}
                        </span>
                      </div>
                    </Link>

                    {isCoordinator && (
                      <button
                        type="button"
                        onClick={() => toggleArchiveMut.mutate({ id: p.id, archived: isArchived })}
                        disabled={toggleArchiveMut.isPending}
                        className="px-3 py-1 rounded-full border border-[#DCE4E8] hover:bg-[#F4F7F8] text-xs font-medium text-[#475569]"
                      >
                        {isArchived ? 'Restore' : 'Archive'}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#64748B] mt-3 leading-relaxed">
                    {p.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-[#F1F5F9] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-4 text-[#475569] tabular-nums">
                    <span>
                      <strong className="text-[#111827]">{p.shift_count}</strong> shifts
                    </span>
                    <span>
                      <strong className="text-[#111827]">{p.member_count}</strong> members
                    </span>
                  </div>
                  <Link to={`/programs/${p.id}`} className="font-semibold text-[#0E5B64] hover:underline">
                    Open &rarr;
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Program">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          {formError && (
            <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] font-medium">
              {formError}
            </div>
          )}
          <div>
            <label className="block font-medium text-[#475569] mb-1">Program name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Community Food Pantry"
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this program does and where shifts take place..."
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#475569] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMut.isPending}
              className="px-5 py-2 rounded-full bg-[#0D1117] text-white font-medium"
            >
              {createMut.isPending ? 'Creating...' : 'Create Program'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
