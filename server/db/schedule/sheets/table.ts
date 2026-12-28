/**
 * The sheets with a row of column names and a row for each event: ICSA's offshore and sloop schedule, MAISA, NEISA, SAISA
 * and SEISA. They differ in what the columns are called and in which cells stand for the rows below them too.
 */
import type { ScheduleSource } from '../../../../shared/types/schedule'
import { teamOf } from '../codes'
import type { Conference, ListedEvent, TeamStatus } from '../event'
import { readTeams, toEvent } from '../interpret'
import { parseDates, squash, type TabYear } from '../text'

type Carried = 'dates' | 'host' | 'deadline'

interface Layout {
  source: ScheduleSource
  /** Whose berths the numbered columns are; null when they can be anyone's. */
  conference: Conference | null
  columns: {
    name: RegExp
    host: RegExp
    dates: RegExp
    deadline?: RegExp
    type?: RegExp
    format?: RegExp
    grade?: RegExp
    report?: RegExp
    boats?: RegExp
    notes?: RegExp
    berths?: RegExp
    alternates?: RegExp
    drops?: RegExp
    /** NEISA has a column for each day. */
    saturday?: RegExp
    sunday?: RegExp
  }
  /** For a sheet that leaves the dates' column nameless. */
  datesAt?: number
  /** What an empty cell takes from the row above, because the sheet merges them. */
  carried: Carried[]
  /** Teams after the last berth are waiting for one. */
  alternatesFollow: boolean
}

const LAYOUTS = {
  offshore: {
    source: 'offshore',
    conference: null,
    columns: { name: /^event$/i, host: /^host$/i, dates: /^date/i, format: /^type$/i, boats: /^boats$/i, notes: /^notes$/i, berths: /^teams$/i },
    carried: [],
    alternatesFollow: false,
  },
  maisa: {
    source: 'maisa',
    conference: 'MAISA',
    columns: {
      name: /^event$/i, host: /^host$/i, dates: /^date$/i, deadline: /^drop deadline/i, type: /^classification/i, grade: /^ranking$/i,
      report: /^report time/i, boats: /^boats$/i, notes: /^notes$/i, berths: /^berths$/i, alternates: /^alternates$/i, drops: /^(drops|late|no show)/i,
    },
    carried: ['dates', 'deadline'],
    alternatesFollow: false,
  },
  neisa: {
    source: 'neisa',
    conference: 'NEISA',
    columns: {
      name: /^regatta$/i, host: /^host$/i, dates: /^date$/i, type: /^classification$/i, grade: /^(csr|pr)$/i, saturday: /^sat$/i, sunday: /^sun$/i,
      boats: /^boats$/i, notes: /^notes$/i, berths: /^berths$/i, alternates: /^alternates$/i, drops: /^(drops|late drop|no show)/i,
    },
    carried: [],
    alternatesFollow: false,
  },
  saisa: {
    source: 'saisa',
    conference: 'SAISA',
    columns: {
      name: /^event:?$/i, host: /^host:?$/i, dates: /^date/i, deadline: /^drop deadline/i, type: /^cr\/r\/f/i, grade: /^grade/i,
      report: /^report time/i, boats: /^boats/i, notes: /^notes/i, berths: /^saisa berths/i, drops: /^(drops|late drops|no shows)/i,
    },
    carried: ['dates', 'host', 'deadline'],
    alternatesFollow: true,
  },
  seisa: {
    source: 'seisa',
    conference: 'SEISA',
    columns: {
      name: /^event:?$/i, host: /^host:?$/i, dates: /^date/i, deadline: /^drop deadline/i, type: /^cr\/r\/f/i, grade: /^grade/i,
      boats: /^boats/i, notes: /^notes/i, berths: /^berths/i, drops: /^(drops|late drops|no shows)/i,
    },
    datesAt: 0,
    carried: ['dates', 'deadline'],
    alternatesFollow: true,
  },
} satisfies Record<string, Layout>

export type TableSource = keyof typeof LAYOUTS

export function readTable(source: TableSource, rows: string[][], tab: string, year: TabYear): ListedEvent[] {
  const layout: Layout = LAYOUTS[source]
  const top = rows.findIndex((r) => r.some((c) => layout.columns.name.test(squash(c))) && r.some((c) => layout.columns.host.test(squash(c))))
  if (top < 0) throw new Error('no row of column names')
  const head = rows[top]!.map(squash)
  const find = (pattern?: RegExp) => (pattern ? head.flatMap((c, i) => (pattern.test(c) ? [i] : [])) : [])
  const cols = Object.fromEntries(Object.entries(layout.columns).map(([k, p]) => [k, find(p)])) as Record<keyof Layout['columns'], number[]>
  if (!cols.dates.length && layout.datesAt != null) cols.dates = [layout.datesAt]
  if (!cols.dates.length) throw new Error('no column of dates')
  const berths = head.flatMap((c, i) => (/^\d{1,2}$/.test(c) ? [i] : []))
  // Rows of names past the last numbered column, up to the drops, are more of the same list.
  const dropsAt = cols.drops?.[0] ?? cols.alternates?.[0] ?? head.length
  const listAt = berths.length ? Array.from({ length: Math.max(berths.at(-1)! + 1, Math.min(dropsAt, cols.alternates?.[0] ?? dropsAt)) - berths[0]! }, (_, i) => berths[0]! + i) : []
  // When every event is at a place of its own, the sheet says so once above the names: "Report Times are 10:30am Sat; 9:30am Sunday".
  const usual = /report times are\s*([^\n]*?)\s*(?:unless|$)/i.exec(rows.slice(0, top).flat().map(squash).join(' \n '))?.[1] ?? ''

  const events: ListedEvent[] = []
  const above: Partial<Record<Carried, string>> = {}
  rows.slice(top + 1).forEach((row, n) => {
    const cell = (name: keyof Layout['columns']) => (cols[name] ?? []).map((i) => row[i] ?? '').find((c) => c.trim()) ?? ''
    const name = squash(cell('name'))
    // A line across the sheet ("WEEKEND 5", "SPRING 2027") ends what the rows above it said.
    if (!name || (!squash(cell('host')) && !squash(cell('type')) && !squash(cell('boats')))) {
      if (name || row.some((c) => c.trim())) for (const k of layout.carried) delete above[k]
      return
    }
    const value = (key: Carried) => {
      const own = squash(cell(key))
      if (!layout.carried.includes(key)) return own
      if (own) above[key] = own
      return own || above[key] || ''
    }
    let dates = value('dates')
    // SEISA merges a weekend's cells, and the date can come out on the second of its rows.
    if (!dates && layout.carried.includes('dates')) dates = squash(rows.slice(top + 1)[n + 1]?.[cols.dates[0]!])
    const span = parseDates(dates, year)
    if (!span) return
    const count = Number(/\d+/.exec(cell('berths'))?.[0] ?? NaN)
    const listed = listAt.map((i) => row[i] ?? '')
    const read = (cells: string[], status: TeamStatus) => readTeams(cells.join(','), status, layout.conference, span.end)
    const teams = [
      ...read(listed, 'scheduled'),
      ...read([cell('alternates')], 'alternate'),
      ...read((cols.drops ?? []).map((i) => row[i] ?? ''), 'dropped'),
    ]
    if (layout.alternatesFollow && Number.isFinite(count)) {
      // Teams past the conference's last berth are waiting for one. Another conference's are listed after them, and are in.
      const inside = read(listed.slice(0, count), 'scheduled')
      for (const t of teams) {
        if (t.status !== 'scheduled' || inside.some((i) => i.code === t.code && i.boat === t.boat)) continue
        if (teamOf(t.code, layout.conference)?.conference === layout.conference) t.status = 'alternate'
      }
    }
    const event = toEvent({
      source: layout.source,
      tab,
      year,
      name: cell('name'),
      host: value('host'),
      dates,
      type: cell('type'),
      format: formatOf(source, cell),
      grade: (cols.grade ?? []).map((i) => squash(row[i])).filter(Boolean).join(' ').replace(/^.*\b(w[a-d])\b.*$/i, '$1'),
      report: source === 'neisa' ? neisaReport(cell('saturday'), cell('sunday'), usual, squash(row[head.indexOf('Sat')])) : cell('report'),
      deadline: value('deadline'),
      boats: cell('boats'),
      notes: [cell('notes')],
      teams,
      berths: layout.conference && Number.isFinite(count) ? [{ conference: layout.conference, berths: count }] : [],
    })
    if (event) events.push(event)
  })
  return events
}

/** SAISA and SEISA say what kind of racing it is in the notes: "Regional InterConference Open Team Race". */
function formatOf(source: TableSource, cell: (name: 'format' | 'notes') => string): string {
  const said = cell('format')
  if (source !== 'saisa' && source !== 'seisa') return said
  return /\b(?:open|women'?s)\b[^/]*?\b(?:fleet|team|match) rac(?:e|ing)\b/i.exec(squash(cell('notes')))?.[0] ?? ''
}

function neisaReport(saturday: string, sunday: string, usual: string, first: string): string {
  if (/\?/.test(saturday + sunday)) return ''
  if (/^fri/i.test(first)) return first
  const [sat, sun] = [/([\d:]+\s*(?:am|pm)?)\s*sat/i.exec(usual)?.[1] ?? '', /([\d:]+\s*(?:am|pm)?)\s*sun/i.exec(usual)?.[1] ?? '']
  return `${saturday || sat} Sat ${sunday || sun} Sun`
}
