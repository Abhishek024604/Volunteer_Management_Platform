import { DateTime } from 'luxon';

export type FillState = 'open' | 'partial' | 'filled' | 'closed';

/**
 * Canonical SQL expression computing a shift's fill state from closed_at,
 * active signup count alias, and required_headcount.
 */
export function fillStateSql(
  closedAtCol = 's.closed_at',
  activeCountExpr = 'COALESCE(sc.active_count, 0)',
  requiredCol = 's.required_headcount'
): string {
  return `CASE
    WHEN ${closedAtCol} IS NOT NULL THEN 'closed'
    WHEN ${activeCountExpr} = 0 THEN 'open'
    WHEN ${activeCountExpr} < ${requiredCol} THEN 'partial'
    ELSE 'filled'
  END`;
}

export function deriveFillState(
  closedAt: Date | string | null,
  activeCount: number,
  requiredHeadcount: number
): FillState {
  if (closedAt !== null && closedAt !== undefined) return 'closed';
  if (activeCount <= 0) return 'open';
  if (activeCount < requiredHeadcount) return 'partial';
  return 'filled';
}

/**
 * Converts an org-local YYYY-MM-DD date and HH:mm start time into a UTC Date.
 */
export function parseOrgDateTime(dateStr: string, startTimeStr: string, orgTimezone: string): Date {
  const dt = DateTime.fromISO(`${dateStr}T${startTimeStr}`, { zone: orgTimezone });
  if (!dt.isValid) {
    throw new Error(`Invalid date/time "${dateStr} ${startTimeStr}" for timezone ${orgTimezone}`);
  }
  return dt.toUTC().toJSDate();
}

/**
 * Computes Monday 00:00:00 of the org-timezone week containing `now`.
 */
export function getOrgWeekBounds(now: Date, orgTimezone: string): { weekStart: Date; weekEnd: Date } {
  const local = DateTime.fromJSDate(now, { zone: orgTimezone });
  // Luxon weekday: 1 = Monday .. 7 = Sunday
  const weekStartLocal = local.startOf('day').minus({ days: local.weekday - 1 });
  const weekEndLocal = weekStartLocal.plus({ days: 7 });
  return {
    weekStart: weekStartLocal.toUTC().toJSDate(),
    weekEnd: weekEndLocal.toUTC().toJSDate(),
  };
}
