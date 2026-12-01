export function formatDateRange(weekStartIso: string, weekEndIso: string, tz = 'Asia/Kolkata'): string {
  const start = new Date(weekStartIso);
  const end = new Date(new Date(weekEndIso).getTime() - 1);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
  });
  const yr = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric' }).format(end);
  return `${fmt.format(start)} – ${fmt.format(end)}, ${yr}`;
}

export function formatShiftDate(iso: string, tz = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatShiftTimeRange(startsAt: string, endsAt: string, tz = 'Asia/Kolkata'): string {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${fmt.format(new Date(startsAt))} – ${fmt.format(new Date(endsAt))}`;
}

export function formatShortTimeRange(startsAt: string, endsAt: string, tz = 'Asia/Kolkata'): string {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
  });
  const compact = (d: string) =>
    fmt
      .format(new Date(d))
      .replace(':00 ', '')
      .replace(' AM', 'a')
      .replace(' PM', 'p');
  return `${compact(startsAt)} – ${compact(endsAt)}`;
}

export function toOrgIsoDate(iso: string, tz = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function toOrgTime24(iso: string, tz = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function formatTimestamp(iso: string, tz = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}
