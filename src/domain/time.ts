import { DAY_END } from './schedule.ts';

/**
 * Minutes since local midnight, read from the wall clock. Only an interval end can be 1440 (24:00).
 *
 * Clock changes are not modelled: every day has 1440 minutes. On a UK spring-forward day the clock skips
 * 01:00 to 02:00, so a block inside that hour never becomes current and one across it shows an hour more left than
 * remains until the jump. On a fall-back day 01:00 to 02:00 repeats, so `now` steps back an hour: an ended block in
 * that hour returns as current and progress runs backwards. Anything that needs a real instant, such as a reminder,
 * must convert date and minutes itself and decide what a skipped or repeated time means.
 */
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

/** "45 minutes", "1 hour", "4 hours 15 minutes": a duration as VoiceOver should say it. "45m" can be read as metres. */
export function spokenDuration(m: Minutes): string {
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h && r) return part(h, 'hour') + ' ' + part(r, 'minute');
  return h ? part(h, 'hour') : part(r, 'minute');
}

/** "12:30 to 13:15", an interval as VoiceOver should say it. */
export function spokenInterval(start: Minutes, end: Minutes): string {
  return formatClock(start) + ' to ' + formatClock(end);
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
