/** ICSA's own schedule, "2027 Schedule": a block of rows for each event, one row for each conference. */
import { CONFERENCES, type Conference, type ListedEvent } from '../event'
import { numberBoats, readTeams, toEvent } from '../interpret'
import { parseDates, squash, type TabYear } from '../text'

const COLUMNS = ['DATE', 'DROP DEADLINE', 'EVENT', 'TYPE', 'FORMAT', 'REPORT TIME', 'NOTES', 'BERTHS', 'Scheduled', 'Alternates', 'Drops', 'Late', 'No Show'] as const
type Column = (typeof COLUMNS)[number]

/** "MA" -> MAISA */
const conferenceOf = (cell: string): Conference | null => CONFERENCES.find((c) => /^[A-Z]{2}$/.test(cell) && c.startsWith(cell)) ?? null

export function readIcsa(rows: string[][], tab: string, year: TabYear): ListedEvent[] {
  const top = rows.findIndex((r) => r.some((c) => squash(c) === 'Scheduled'))
  if (top < 0) throw new Error('no row of column names')
  const at = new Map(rows[top]!.map((c, i) => [squash(c), i] as const))
  const missing = COLUMNS.filter((c) => !at.has(c))
  if (missing.length) throw new Error(`no column called ${missing.join(', ')}`)
  const cell = (row: string[], name: Column) => row[at.get(name)!] ?? ''
  // BERTHS is over the conferences, with their numbers in a nameless column after it. In the one before are "Open Berths: 10" and "CANCELED".
  const conferenceAt = at.get('BERTHS')!

  const events: ListedEvent[] = []
  for (let i = top + 1; i < rows.length; i++) {
    const first = rows[i]!
    if (!squash(cell(first, 'EVENT')) || !parseDates(cell(first, 'DATE'), year)) continue
    let end = i + 1
    // Only an event's first row has a date. One without a real date yet ("TBD") isn't more of the one above.
    while (end < rows.length && rows[end]!.some((c) => c.trim()) && !squash(cell(rows[end]!, 'DATE'))) end++
    const block = rows.slice(i, end)
    const under = block.slice(1).map((r) => squash(cell(r, 'EVENT'))).filter(Boolean)
    const grade = under.find((t, n) => /^(?:w?[a-d]|\d|\?)\W?$/i.test(t) && /^ranking$/i.test(under[n - 1] ?? 'ranking'))
    // The host is sometimes on a row of its own under the name.
    const host = under.find((t) => t !== grade && !/^ranking$/i.test(t))
    const side = block.map((r) => squash(r[conferenceAt - 1]))
    const last = parseDates(cell(first, 'DATE'), year)!.end
    const berths: ListedEvent['berths'] = []
    const teams = block.flatMap((r) => {
      const conference = conferenceOf(squash(r[conferenceAt]))
      if (!conference) return []
      const count = /^\d+$/.exec(squash(r[conferenceAt + 1]))
      if (count && Number(count[0])) berths.push({ conference, berths: Number(count[0]) })
      return numberBoats([
        ...readTeams(cell(r, 'Scheduled'), 'scheduled', conference, last),
        ...readTeams(cell(r, 'Alternates'), 'alternate', conference, last),
        ...(['Drops', 'Late', 'No Show'] as const).flatMap((c) => readTeams(cell(r, c), 'dropped', conference, last)),
      ])
    })
    const open = /open berths:\s*(\d+)/i.exec(side.join(' '))
    const event = toEvent({
      source: 'icsa',
      tab,
      year,
      name: cell(first, 'EVENT'),
      host: cell(first, 'EVENT').includes('@') ? undefined : host?.split('@')[0],
      dates: cell(first, 'DATE'),
      type: cell(first, 'TYPE'),
      format: cell(first, 'FORMAT'),
      grade,
      report: cell(first, 'REPORT TIME'),
      deadline: cell(first, 'DROP DEADLINE'),
      notes: [cell(first, 'NOTES'), ...side.filter((t) => /filled|sail in|resched/i.test(t))],
      cancelled: side.some((t) => /cancell?ed/i.test(t)),
      teams,
      berths,
      open: open ? Number(open[1]) : null,
    })
    if (event) events.push(event)
    i = end - 1
  }
  return events
}
