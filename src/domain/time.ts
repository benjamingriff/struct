// Minutes since local midnight. Only an interval end can be 1440 (24:00).
export type Minutes = number;

/** "7:05", "18:30". 24-hour, no leading zero on the hour. */
export function formatClock(m: Minutes): string {
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** "06:30", the zero-padded form settings show for wake and bed. */
export function formatPaddedClock(m: Minutes): string {
  return formatClock(m).padStart(5, '0');
}

/** Minutes from a typed 24-hour time: "630", "0630", "6:30" or "06:30". NaN when it isn't a valid time of day. */
export function parseClock(text: string): Minutes {
  const match = /^(\d{1,2}):?([0-5]\d)$/.exec(text.trim());
  return match && Number(match[1]) < 24 ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

/** "45m", "2h", "4h 15m". */
export function formatDuration(m: Minutes): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h && r) return `${h}h ${r}m`;
  return h ? `${h}h` : `${r}m`;
}

/** Minutes since midnight for a Date, in local time. */
export function minutesOf(date: Date): Minutes {
  return date.getHours() * 60 + date.getMinutes();
}

/** "Tuesday 1 December". */
export function formatDayTitle(date: Date): string {
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
  const month = date.toLocaleDateString('en-GB', { month: 'long' });
  return `${weekday} ${date.getDate()} ${month}`;
}
