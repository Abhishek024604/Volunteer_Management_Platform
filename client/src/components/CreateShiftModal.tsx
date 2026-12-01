import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { api } from '../api/client';
import { Modal } from './Modal';

interface CreateShiftModalProps {
  open: boolean;
  onClose: () => void;
  defaultProgramId?: string;
  onCreated?: (msg: string) => void;
}

export function CreateShiftModal({
  open,
  onClose,
  defaultProgramId,
  onCreated,
}: CreateShiftModalProps) {
  const qc = useQueryClient();
  const programsQuery = useQuery({
    queryKey: ['programs', false],
    queryFn: () => api.programs(false),
    enabled: open,
  });

  const programs = programsQuery.data?.programs ?? [];
  const [programId, setProgramId] = useState(defaultProgramId ?? '');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date(Date.now() + 86400_000).toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [durationMin, setDurationMin] = useState(180);
  const [location, setLocation] = useState('');
  const [requiredHeadcount, setRequiredHeadcount] = useState(3);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: api.createShift,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      qc.invalidateQueries({ queryKey: ['program'] });
      qc.invalidateQueries({ queryKey: ['programs'] });
      onCreated?.('Shift created successfully.');
      setTitle('');
      setLocation('');
      setError('');
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const effectiveProgramId = programId || defaultProgramId || programs[0]?.id || '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!effectiveProgramId) {
      setError('Select an active program first.');
      return;
    }
    mutation.mutate({
      programId: effectiveProgramId,
      title,
      date,
      startTime,
      durationMin,
      location,
      requiredHeadcount,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Shift"
      subtitle="Add a single volunteer shift to an active program"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] font-medium">
            {error}
          </div>
        )}

        {!defaultProgramId && (
          <div>
            <label className="block font-medium text-[#475569] mb-1">Program</label>
            <select
              value={effectiveProgramId}
              onChange={(e) => setProgramId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] font-medium"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block font-medium text-[#475569] mb-1">Shift label (optional)</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Morning Pantry Packing"
            className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-[#475569] mb-1">Date</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Start time</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Duration (minutes)</label>
            <input
              type="number"
              required
              min={15}
              step={15}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-[#475569] mb-1">Required headcount</label>
            <input
              type="number"
              required
              min={1}
              value={requiredHeadcount}
              onChange={(e) => setRequiredHeadcount(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827] tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium text-[#475569] mb-1">Location</label>
          <input
            type="text"
            required
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Oak St Warehouse"
            className="w-full px-3 py-2 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] text-[#111827]"
          />
        </div>

        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-white border border-[#DCE4E8] text-[#475569] font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="px-5 py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white font-medium disabled:opacity-60"
          >
            {mutation.isPending ? 'Creating...' : 'Create Shift'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
