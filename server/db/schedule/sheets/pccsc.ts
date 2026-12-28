/** PCCSC's schedule, which lies on its side: a column for each event and a row for each school, with how many boats it has in. */
import type { ListedEvent, ListedTeam } from '../event'
import { toEvent } from '../interpret'
import { parseDates, squash, type TabYear } from '../text'

/** The schools' names in the first column, as codes. The rest say "Oregon State University" and match by their last words. */
const SCHOOLS: [RegExp, string][] = [
  [/^arizona state/i, 'ASU'], [/s\.?l\.?o/i, 'SLO'], [/maritime/i, 'CMA'], [/monterey/i, 'CSUMB'], [/channel islands/i, 'CSUCI'], [/long beach/i, 'CSULB'],
  [/gonzaga/i, 'GON'], [/lewis/i, 'LEW'], [/oregon state/i, 'ORST'], [/portland/i, 'PS'], [/san diego state/i, 'SDSU'], [/santa barbara city/i, 'SBCC'],
  [/santa clara/i, 'SCU'], [/stanford/i, 'STAN'], [/british columbia/i, 'UBC'], [/berkeley/i, 'CAL'], [/davis/i, 'UCD'], [/irvine/i, 'UCI'],
  [/los angeles/i, 'UCLA'], [/uc san diego/i, 'UCSD'], [/santa barbara/i, 'UCSB'], [/santa cruz/i, 'UCSC'], [/hawai/i, 'UH'], [/reno/i, 'UNR'],
  [/university of oregon/i, 'OR'], [/puget/i, 'UPS'], [/southern california/i, 'USC'], [/victoria/i, 'VIC'], [/university of washington/i, 'UW'],
  [/western washington/i, 'WWU'],
]

export function readPccsc(rows: string[][], tab: string, year: TabYear): ListedEvent[] {
  const row = (label: RegExp) => rows.find((r) => label.test(squash(r[0])))
  const names = row(/^event$/i)
  const dates = row(/^dates?$/i)
  if (!names || !dates) throw new Error('no rows of events and dates')
  const cell = (label: RegExp, i: number) => row(label)?.[i] ?? ''
  const schools = rows.flatMap((r) => {
    const code = /^PCCSC/i.test(squash(r[1])) && SCHOOLS.find(([name]) => name.test(squash(r[0])))?.[1]
    return code ? [{ code, cells: r }] : []
  })

  const events: ListedEvent[] = []
  let above = { dates: '', host: '' }
  for (let i = 2; i < names.length; i++) {
    const own = squash(dates[i])
    // A date, and a host under it, count for the events to its right that have none.
    if (own) above = { dates: own, host: '' }
    const host = squash(cell(/^(tentative )?host$/i, i))
    if (host) above.host = host
    const span = parseDates(above.dates, year)
    // ICSA's championships are on ICSA's sheet, under names that don't say whose they are here.
    if (!squash(names[i]) || !span || /\bnationals?\b|\bnational champ/i.test(names[i]!)) continue
    const notes = squash(cell(/^boats/i, i))
    const teams = schools.flatMap(({ code, cells }) => entries(code, squash(cells[i])))
    const event = toEvent({
      source: 'pccsc',
      tab,
      year,
      name: names[i]!,
      host: above.host.replace(/\s*[-–]\s*(?=[A-Z])/, ' @ '),
      dates: above.dates,
      type: '',
      format: formatIn(notes),
      grade: cell(/^grade$/i, i),
      deadline: cell(/^drop deadline/i, i),
      notes: [notes],
      teams,
    })
    if (event) events.push(event)
  }
  return events
}

/** "BYOB - FJ. Open FR. 2 Div." -> "Open Fleet Race" */
function formatIn(notes: string): string {
  const m = /\b(open|wom[ae]n'?s?)(?: only)? (fr|tr|fleet rac\w*|team rac\w*)\b/i.exec(notes)
  if (!m) return ''
  return `${/^open/i.test(m[1]!) ? 'Open' : "Women's"} ${/^t/i.test(m[2]!) ? 'Team' : 'Fleet'} Race`
}

/** A cell holds a number of boats, "2nd Alternate" or "0 - Dropped". Later ones list sail numbers, which say nothing about how many. */
function entries(code: string, cell: string): ListedTeam[] {
  if (!cell || /declined|pending/i.test(cell)) return []
  const team = (boat: number, status: ListedTeam['status']): ListedTeam => ({ code, conference: 'PCCSC', boat, status, droppedOn: null })
  if (/drop/i.test(cell)) return [team(1, 'dropped')]
  const boats = Number(/^(\d)(?!\d|\w)/.exec(cell)?.[1] ?? 0)
  const waiting = /\balternate/i.test(cell)
  return [...Array.from({ length: boats }, (_, n) => team(n + 1, 'scheduled')), ...(waiting ? [team(boats + 1, 'alternate')] : [])]
}
