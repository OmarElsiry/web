const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function cairoReportDate(date: Date | string) {
  return dateFormatter.format(new Date(date));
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

export function endOfCairoDate(day: string) {
  const next = new Date(day + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  return startOfCairoDate(next.toISOString().slice(0, 10));
}
