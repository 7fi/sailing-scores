/**
 * Dates and times for the team hub's events. Dates are `yyyy-mm-dd` and times `hh:mm`, both as
 * people on the team would say them, so nothing here converts between time zones.
 */
import { dateRange, dayLabel } from './format'
import { addDays, weekOf } from './weekend'

/** Whether `s` is a date that exists: "2026-02-28" is, "2026-02-30" isn't. */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export const isMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

/** 0 = Sunday. */
export const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()

/** `start`, then every later day up to `until` that falls on one of `weekdays`. */
export function repeatDates(start: string, weekdays: number[], until: string): string[] {
  const days = [start]
  for (let d = addDays(start, 1); d <= until; d = addDays(d, 1)) if (weekdays.includes(weekday(d))) days.push(d)
  return days
}

/** The weeks (Monday to Sunday) that cover a month, as days. */
export function monthGrid(month: string): string[][] {
  const weeks: string[][] = []
  for (let day = weekOf(`${month}-01`).start; day.slice(0, 7) <= month; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)))
  }
  return weeks
}

/** The month `n` months after `month`. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7)
}

/** "2026-12" -> "December 2026" */
export const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "15:30" -> "3:30 pm", "09:00" -> "9 am" */
export function timeLabel(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${h! % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h! < 12 ? 'am' : 'pm'}`
}

/** "Mon Dec 28, 3:10 pm" */
export const momentLabel = (at: { date: string; time: string }) => `${dayLabel(at.date)}, ${timeLabel(at.time)}`

/** "3:30–6 pm", "11 am–1 pm", "3:30 pm", or null for all day. */
export function timeRange(start: string | null, end: string | null): string | null {
  if (!start) return null
  if (!end) return timeLabel(start)
  const [s, e] = [timeLabel(start), timeLabel(end)]
  return `${s.slice(-2) === e.slice(-2) ? s.slice(0, -3) : s}–${e}`
}

/** "Sat Dec 12" for one day, "Dec 12–13" for several. */
export const eventDates = (e: { startDate: string; endDate: string }) =>
  e.startDate === e.endDate ? dayLabel(e.startDate) : dateRange(e.startDate, e.endDate)
