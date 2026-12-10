/**
 * Calendar windows for the home page. Dates are ISO `yyyy-mm-dd` strings, already in
 * the app's timezone, and are compared as strings.
 */

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Today's date in `timeZone`, e.g. "2026-12-02". */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export interface Week {
  label: string
  /** Monday–Sunday: every regatta overlapping this range belongs to the week. */
  start: string
  end: string
  /** Saturday–Sunday, for the heading. */
  saturday: string
  sunday: string
}

/**
 * The two weeks the home page shows. From Wednesday on, that is this week (ending with the
 * coming weekend) and the next. On Monday and Tuesday the weekend just sailed stays up as
 * "Last weekend", followed by the coming one.
 */
export function homeWeeks(today: string): [Week, Week] {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay() // 0 = Sunday
  const afterWeekend = dow === 1 || dow === 2
  const saturday = addDays(today, dow === 0 ? -1 : afterWeekend ? -dow - 1 : 6 - dow)
  const week = (sat: string, label: string): Week => ({
    label,
    start: addDays(sat, -5),
    end: addDays(sat, 1),
    saturday: sat,
    sunday: addDays(sat, 1),
  })
  return afterWeekend
    ? [week(saturday, 'Last weekend'), week(addDays(saturday, 7), 'This weekend')]
    : [week(saturday, 'This weekend'), week(addDays(saturday, 7), 'Next weekend')]
}

/** The Monday–Sunday week containing `iso`. Regattas are grouped by the week they start in. */
export function weekOf(iso: string): { start: string; end: string } {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay()
  const start = addDays(iso, -((dow + 6) % 7))
  return { start, end: addDays(start, 6) }
}

/** The Monday–Sunday week containing `iso`, as a home-page week. */
export function weekContaining(iso: string, label: string): Week {
  const { start, end } = weekOf(iso)
  return { label, start, end, saturday: addDays(start, 5), sunday: end }
}
