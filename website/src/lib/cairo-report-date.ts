const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function parseDatabaseDate(date: Date | string) {
  if (typeof date !== 'string') return date;
  // PostgREST sends timestamps without an offset for PostgreSQL timestamp columns.
  return new Date(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(date) ? date + 'Z' : date);
}

export function cairoReportDate(date: Date | string) {
  return dateFormatter.format(parseDatabaseDate(date));
}

// Find the first instant on the requested Cairo date, including DST changes at midnight.
export function startOfCairoDate(day: string) {
  const midnight = Date.parse(day + 'T00:00:00Z');
  const dayMs = 86_400_000;
  let before = midnight - dayMs;
  let after = midnight + dayMs;
  while (after - before > 1) {
    const midpoint = Math.floor((before + after) / 2);
    if (cairoReportDate(new Date(midpoint)) < day) before = midpoint;
    else after = midpoint;
  }
  return new Date(after);
}

export function addCairoCalendarDays(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function endOfCairoDate(day: string) {
  return startOfCairoDate(addCairoCalendarDays(day, 1));
}
