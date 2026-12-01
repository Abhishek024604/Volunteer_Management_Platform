export type UserRole = 'coordinator' | 'volunteer';
export type FillState = 'open' | 'partial' | 'filled' | 'closed';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface ProgramSummary {
  id: string;
  name: string;
  description: string;
  archived_at: string | null;
  created_at: string;
  shift_count: number;
  member_count: number;
}

export interface ProgramMemberRow {
  id: string;
  name: string;
  email: string;
  joined_at: string;
  upcoming_signups: number;
  total_minutes: number;
}

export interface ShiftItem {
  id: string;
  program_id: string;
  program_name: string;
  title: string;
  starts_at: string;
  duration_min: number;
  ends_at: string;
  location: string;
  required_headcount: number;
  closed_at: string | null;
  active_count: number;
  fill_state: FillState;
  is_signed_up: boolean;
}

export interface ShiftSignupRow {
  id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

export interface ShiftEventRow {
  id: string;
  type: 'created' | 'state_changed' | 'signup' | 'cancelled' | 'note' | 'closed' | 'edited' | 'deleted';
  actor_id: string;
  actor_name: string;
  old_state: FillState | null;
  new_state: FillState | null;
  subject_user_id: string | null;
  subject_user_name: string | null;
  note: string | null;
  created_at: string;
}

export interface ShiftDetail extends ShiftItem {
  program_archived_at: string | null;
  signups: ShiftSignupRow[];
  events: ShiftEventRow[];
}

export interface DashboardData {
  weekStart: string;
  weekEnd: string;
  orgTimezone: string;
  headline: {
    shiftsThisWeek: number;
    openShiftsThisWeek: number;
    signupsThisWeek: number;
    shiftsClosedThisWeek: number;
  };
  byFillState: {
    open: number;
    partial: number;
    filled: number;
    closed: number;
    filledSpots: number;
    requiredSpots: number;
  };
  byProgram: Array<{
    program_id: string;
    name: string;
    total_shifts: number;
    open_partial_count: number;
    filled_count: number;
    closed_count: number;
    filled_spots: number;
    required_spots: number;
  }>;
  signupsByWeek: Array<{
    weekStart: string;
    label: string;
    count: number;
  }>;
}

export interface AlertItem {
  id: string;
  program_id: string;
  program_name: string;
  title: string;
  starts_at: string;
  ends_at: string;
  duration_min: number;
  location: string;
  required_headcount: number;
  active_count: number;
  fill_state: FillState;
  dismissed_at: string | null;
  reappeared?: boolean;
  dismissed_by_name?: string;
}

export interface AlertsResponse {
  alerts: AlertItem[];
  dismissed: AlertItem[];
  count: number;
}

export interface VolunteerSummary {
  id: string;
  name: string;
  email: string;
  programs: Array<{ id: string; name: string }>;
  upcoming_shifts: number;
  total_minutes: number;
}

export interface CoordinatorSummary {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface RecurringResult {
  created: Array<{ id?: string; date: string; startsAt: string }>;
  skipped: Array<{ date: string; reason: 'holiday' | 'already_exists' }>;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  me: () => apiFetch<{ user: User }>('/api/auth/me'),
  register: (name: string, email: string, password: string) =>
    apiFetch<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  dashboard: () => apiFetch<DashboardData>('/api/dashboard'),

  programs: (archived = false) =>
    apiFetch<{ programs: ProgramSummary[] }>(`/api/programs?archived=${archived}`),
  createProgram: (name: string, description: string) =>
    apiFetch<{ program: ProgramSummary }>('/api/programs', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),
  programDetail: (id: string) =>
    apiFetch<{
      program: ProgramSummary;
      shifts: ShiftItem[];
      members: ProgramMemberRow[];
    }>(`/api/programs/${id}`),
  updateProgram: (id: string, body: { name?: string; description?: string }) =>
    apiFetch<{ program: ProgramSummary }>(`/api/programs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  archiveProgram: (id: string) =>
    apiFetch<{ program: ProgramSummary }>(`/api/programs/${id}/archive`, { method: 'POST' }),
  restoreProgram: (id: string) =>
    apiFetch<{ program: ProgramSummary }>(`/api/programs/${id}/restore`, { method: 'POST' }),
  addProgramMember: (programId: string, userId: string) =>
    apiFetch<{ added: boolean }>(`/api/programs/${programId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  removeProgramMember: (programId: string, userId: string) =>
    apiFetch<{ removed: boolean }>(`/api/programs/${programId}/members/${userId}`, {
      method: 'DELETE',
    }),
  generateRecurring: (
    programId: string,
    body: {
      title?: string;
      dayOfWeek: number;
      startTime: string;
      durationMin: number;
      location: string;
      requiredHeadcount: number;
      startDate: string;
      endDate: string;
      holidays?: string[];
      dryRun?: boolean;
    }
  ) =>
    apiFetch<RecurringResult>(`/api/programs/${programId}/recurring-shifts`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  downloadRosterCsv: async (programId: string, programName: string) => {
    const res = await fetch(`/api/programs/${programId}/roster.csv`, { credentials: 'include' });
    if (!res.ok) {
      throw new Error('Failed to export roster CSV');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${programName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-roster.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  shifts: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== 'all') {
        sp.set(k, String(v));
      }
    }
    return apiFetch<{
      items: ShiftItem[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>(`/api/shifts?${sp.toString()}`);
  },
  shiftDetail: (id: string) => apiFetch<{ shift: ShiftDetail }>(`/api/shifts/${id}`),
  createShift: (body: {
    programId: string;
    title?: string;
    date: string;
    startTime: string;
    durationMin: number;
    location: string;
    requiredHeadcount: number;
  }) =>
    apiFetch<{ shift: ShiftDetail }>('/api/shifts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateShift: (
    id: string,
    body: {
      title?: string;
      date?: string;
      startTime?: string;
      durationMin?: number;
      location?: string;
      requiredHeadcount?: number;
    }
  ) =>
    apiFetch<{ shift: ShiftDetail }>(`/api/shifts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteShift: (id: string) => apiFetch<{ deleted: boolean }>(`/api/shifts/${id}`, { method: 'DELETE' }),
  signupShift: (shiftId: string, volunteerId?: string) =>
    apiFetch<{ signupId: string; fillState: FillState; activeSignups: number }>(
      `/api/shifts/${shiftId}/signups`,
      {
        method: 'POST',
        body: JSON.stringify(volunteerId ? { volunteerId } : {}),
      }
    ),
  cancelSignup: (shiftId: string, volunteerId?: string) =>
    apiFetch<{ cancelled: boolean; fillState: FillState; activeSignups: number }>(
      volunteerId ? `/api/shifts/${shiftId}/signups/${volunteerId}` : `/api/shifts/${shiftId}/signups`,
      { method: 'DELETE' }
    ),
  closeShift: (shiftId: string) =>
    apiFetch<{ closed: boolean; fillState: FillState }>(`/api/shifts/${shiftId}/close`, {
      method: 'POST',
    }),
  addShiftNote: (shiftId: string, note: string) =>
    apiFetch<{ added: boolean }>(`/api/shifts/${shiftId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  alerts: () => apiFetch<AlertsResponse>('/api/alerts'),
  dismissAlert: (shiftId: string) =>
    apiFetch<{ dismissed: boolean }>(`/api/alerts/${shiftId}/dismiss`, { method: 'POST' }),

  volunteers: () =>
    apiFetch<{ volunteers: VolunteerSummary[]; coordinators: CoordinatorSummary[] }>(
      '/api/volunteers'
    ),
  updateUserRole: (userId: string, role: UserRole) =>
    apiFetch<{ user: User }>(`/api/volunteers/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  createCoordinator: (name: string, email: string, password: string) =>
    apiFetch<{ coordinator: CoordinatorSummary }>('/api/volunteers/coordinators', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
};
