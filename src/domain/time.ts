import { DAY_END } from './schedule.ts';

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

/** A block's start and end as the editor's wheels change them. The end may pass 24:00 while editing. */
export type Span = { start: Minutes; end: Minutes };
export type SpanField = 'start' | 'end' | 'duration';

/** The minutes a wheel for one field shows. */
export function spanValue({ start, end }: Span, field: SpanField): Minutes {
  return field === 'start' ? start : field === 'end' ? end : end - start;
}

/** Set one field. A new start keeps the duration. A new end or duration keeps the start, so each updates the other. */
export function setSpan(span: Span, field: SpanField, value: Minutes): Span {
  if (field === 'start') return { start: value, end: value + span.end - span.start };
  return { start: span.start, end: field === 'end' ? value : span.start + value };
}

/**
 * Bring one field into the range its wheel shows: an end from 00:00 to 24:00, a duration of zero or more. A start is
 * always in range. Use it when a field's wheel opens, so an end of 25:30 left by a later start becomes 24:00.
 */
export function fitSpan(span: Span, field: SpanField): Span {
  if (field === 'end') return setSpan(span, 'end', Math.min(DAY_END, Math.max(0, span.end)));
  if (field === 'duration') return setSpan(span, 'duration', Math.max(0, span.end - span.start));
  return span;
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
