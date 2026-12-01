import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';

export function VolunteersPage() {
  const [q, setQ] = useState('');
  const volQuery = useQuery({
    queryKey: ['volunteers'],
    queryFn: api.volunteers,
  });

  const volunteers = (volQuery.data?.volunteers ?? []).filter((v) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      v.name.toLowerCase().includes(s) ||
      v.email.toLowerCase().includes(s) ||
      v.programs.some((p) => p.name.toLowerCase().includes(s))
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0E5B64]">
            Volunteers
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Coordinator roster across all active programs &bull; Many-to-many program membership
          </p>
        </div>
        <span className="px-3.5 py-2 rounded-full bg-white border border-[#DCE4E8] text-xs font-medium text-[#334155] tabular-nums">
          {volunteers.length} volunteer{volunteers.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-[#E6ECEF] p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="text"
            placeholder="Filter by volunteer name, email, or program..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4F7F8] border border-transparent focus:border-[#0E5B64]/30 focus:bg-white focus:outline-none text-xs"
          />
        </div>
      </div>

      <section className="bg-white rounded-2xl border border-[#E6ECEF] overflow-hidden">
        {volQuery.isLoading ? (
          <div className="py-10 text-center text-xs text-[#64748B]">Loading volunteers...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#E6ECEF] bg-[#FAFCFC] text-xs font-semibold text-[#475569]">
                  <th className="py-3.5 px-5">Volunteer</th>
                  <th className="py-3.5 px-4">Program Memberships</th>
                  <th className="py-3.5 px-4 text-right tabular-nums">Upcoming Shifts</th>
                  <th className="py-3.5 px-4 text-right tabular-nums">Total Hours</th>
                  <th className="py-3.5 px-5 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {volunteers.map((v) => {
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
                        <Link
                          to="/programs"
                          className="px-3 py-1.5 rounded-full border border-[#DCE4E8] hover:bg-[#F4F7F8] font-medium text-[#334155]"
                        >
                          Programs
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
