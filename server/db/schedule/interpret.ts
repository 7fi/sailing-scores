/** From what a sheet's cells say to an event: the parts every layout has in common. */
import type { RegattaType } from '../../../shared/types/api'
import type { ScheduleSource } from '../../../shared/types/schedule'
import { slugify } from '../../../shared/utils/slug'
import { teamOf } from './codes'
import type { Conference, ListedEvent, ListedTeam, Racing, TeamStatus } from './event'
import { atWeekend, cleanNotes, dayBefore, parseDates, parseDeadline, parseReport, parseStartTime, seasonOf, squash, unshout, type TabYear } from './text'

export interface Cells {
  source: ScheduleSource
  tab: string
  /** For dates without a year. */
  year: TabYear
  name: string
  host?: string
  dates: string
  type?: string
  format?: string
  /** The regatta's level: 1–5 for fleet racing, A–D for team racing, WA or WB for women's. */
  grade?: string
  report?: string
  deadline?: string
  boats?: string
  notes?: (string | null | undefined)[]
  cancelled?: boolean
  teams?: ListedTeam[]
  berths?: ListedEvent['berths']
  open?: number | null
}

/** Things in the sheets that aren't regattas. */
const NOT_REGATTAS = /\bmeetings?\b|\bclini|no events|open weekend|thanksgiving|selections\b|sail numbers|invoice|\bbills?\b|^tb[ad]$|\bmock\b|\bschedule:?$/i

/** An event, or null if the row isn't one or has no dates yet. */
export function toEvent(cells: Cells): ListedEvent | null {
  const dates = parseDates(cells.dates, cells.year)
  const { name, host, place, cancelled } = splitName(cells.name)
  if (!dates || !name || NOT_REGATTAS.test(cells.name) || NOT_REGATTAS.test(cells.type ?? '')) return null
  const format = squash(cells.format)
  const said = [cells.name, format, ...(cells.notes ?? []), cells.boats].map((s) => squash(s)).join(' ; ')
  const racing = racingOf(squash(cells.name), format, said)
  const women = womenOf(squash(cells.name), format, cells.grade)
  const hosted = splitHost(squash(cells.host) || host)
  const season = seasonOf(dates.start)
  return {
    source: cells.source,
    tab: cells.tab,
    season,
    key: `${season}/${slugify([name, women && !/women/i.test(name) ? 'women' : '', racing].join(' '))}`.slice(0, 100),
    name,
    women,
    racing,
    combined: racing === 'fleet' && /\bcombined\b|\bCD\b/i.test(said),
    divisions: racing === 'team' ? 3 : racing === 'fleet' ? divisionsOf(said) : 1,
    type: typeOf(squash(cells.type), cells.name),
    host: hosted.host,
    place: hosted.place ?? place,
    ...dates,
    oddDates: !atWeekend(dates),
    cancelled: cancelled || !!cells.cancelled,
    ...parseReport(cells.report ?? '', dates),
    startTime: parseStartTime((cells.notes ?? []).join(' ')),
    deadline: parseDeadline(cells.deadline ?? '', dates.start),
    deadlineText: cleanNotes(squash(cells.deadline)),
    format: cleanNotes(format),
    boats: cleanNotes(squash(cells.boats)),
    notes: cleanNotes(...(cells.notes ?? [])),
    teams: cells.teams ?? [],
    berths: cells.berths ?? [],
    open: cells.open ?? null,
  }
}

/**
 * Gives every event a key of its own. One listed twice for the same days (ICSA's sheet had Lone Star so in 2026) is one
 * event; two with the same name on different days are told apart by the date.
 */
export function withKeys(events: ListedEvent[]): ListedEvent[] {
  const kept = new Map<string, ListedEvent>()
  for (const event of events) {
    const same = kept.get(event.key)
    if (!same) kept.set(event.key, event)
    else if (same.start === event.start) kept.set(event.key, same.teams.length >= event.teams.length ? same : { ...event })
    else kept.set(`${event.key}-${event.start}`, { ...event, key: `${event.key}-${event.start}` })
  }
  return [...kept.values()]
}

const CANCELLED = /[\s\-*(]*\b(?:has been |event )?cancell?ed\b[)*!\s]*/i

/** "Azalea Bowl Regatta @ NC State (Wilmington, NC)" -> its name, host and place, with "TR" and the like spelled out. */
export function splitName(text: string): { name: string; host: string | null; place: string | null; cancelled: boolean } {
  const cancelled = CANCELLED.test(text)
  let t = squash(text.replace(CANCELLED, ' '))
    .replace(/\s*-\s*NEW DATE.*$/i, '')
    .replace(/\s*\((?:application|\*).*$/i, '')
    .replace(/[\s*]+$/, '')
  // The offshore sheet has "Finals @ Kennedy Cup", where the part after the @ is the regatta.
  t = t.replace(/^finals\s*@\s*(.+)$/i, '$1 Finals')
  const at = t.indexOf('@')
  const after = at < 0 ? '' : squash(t.slice(at + 1)).split(/,(?![^(]*\))/)[0]!
  if (at >= 0) t = t.slice(0, at)
  return { name: spellOut(t), host: after || null, place: null, cancelled }
}

function spellOut(name: string): string {
  return squash(
    unshout(name)
      // "KINGSMILL CUP at WM. Open Fleet Race" says how it's sailed after its name.
      .replace(/\.\s+(?:open|women'?s|open (?:&|and) women'?s)?\s*fleet race$/i, '')
      .replace(/[’`]/g, "'")
      .replace(/^20\d\d\s+/, '')
      .replace(/\s*\([^)]*\bonly\)/i, '')
      .replace(/^\(([^)]*)\)/, '$1')
      .replace(/^W (?=NE )/, "Women's ")
      .replace(/\bhosted by .*$/i, '')
      .replace(/\s+for 20\d\d$/i, '')
      .replace(/\s*-\s*league\s*$/i, '')
      .replace(/\bwomens\b/gi, "Women's")
      .replace(/\bW(?:omen's )?\s?TR\b/g, "Women's Team Race")
      .replace(/\bW SNETR\b/g, "Women's SNETR")
      .replace(/\bTR\b/g, 'Team Race')
      .replace(/\bWFR\b/g, "Women's Fleet Race")
      .replace(/\bFR\b/g, 'Fleet Race')
      .replace(/\bOPEN\b/g, 'Open')
      .replace(/\bOpenTeam\b/g, 'Open Team')
      .replace(/^adm\.?\s/i, 'Admiral '),
  ).replace(/[\s,.;:\-–]+$/, '')
}

/** "BU@H", "UCSD @ MBYC" and "SDSU (Mission Bay)" say who and where. */
function splitHost(text: string | null): { host: string | null; place: string | null } {
  const t = squash(text ?? '').replace(/^(?:tb[ad]|bids?|none|\?)(?![a-z]).*$/i, '')
  const m = /^([^@(]*?)\s*(?:@\s*(.+)|\((.+?)\)?)$/.exec(t)
  if (!m) return { host: t || null, place: null }
  return { host: m[1] || null, place: cleanNotes(m[2] ?? m[3]) }
}

/** By the name first: format cells get copied from the row above. */
function racingOf(name: string, format: string, said: string): Racing {
  const kind = (t: string): Racing | null =>
    /match rac/i.test(t)
      ? 'match'
      : /single[- ]?hand|\bilca\b|\blasers?\b|\bradials?\b|monotype/i.test(t)
        ? 'singlehanded'
        : /team[- ]?rac|\bw?tr\b|snetr|\btrl\b|open team\b|women'?s team\b/i.test(t)
          ? 'team'
          : /fleet|\bfr\b/i.test(t)
            ? 'fleet'
            : null
  return kind(name) ?? kind(format) ?? kind(said) ?? 'fleet'
}

function womenOf(name: string, format: string, grade?: string): boolean | null {
  if (/\bopen and women/i.test(name)) return null
  if (/wom[ae]n|\bwtr\b|\bw snetr\b|^w ne /i.test(name)) return true
  if (/wom[ae]n/i.test(format) && !/\bopen\b/i.test(format)) return true
  if (/^w[a-d]\b/i.test(squash(grade))) return true
  return /\bopen\b/i.test(`${name} ${format}`) ? false : null
}

function divisionsOf(said: string): number | null {
  const n = /\b(\d|one|single|two|three)[ -]?div/i.exec(said)?.[1]?.toLowerCase()
  if (!n) return /\b[abc] ?\/ ?b ?\/ ?c\b/i.test(said) ? 3 : null
  const count = { one: 1, single: 1, two: 2, three: 3 }[n] ?? Number(n)
  return count >= 1 && count <= 4 ? count : null
}

/** The types ICSA has, by the words and the letters the sheets use. */
function typeOf(type: string, name: string): RegattaType {
  const t = type.toLowerCase()
  const letters: Record<string, RegattaType> = { r: 'regional', cr: 'cross_regional', f: 'fundamental', p: 'promotional', '2c': 'two_conference', sc: 'showcase' }
  if (letters[t]) return letters[t]
  const championship = /champ|\bnationals\b/i.test(`${type} ${name}`) || t === 'ch'
  if (championship) return /\bicsa\b|national/i.test(name) && !/qualif|invitational/i.test(name) ? 'championship' : 'conference_championship'
  if (/cross/.test(t)) return 'cross_regional'
  if (/regional/.test(t)) return 'regional'
  if (/two|2/.test(t)) return 'two_conference'
  if (/promo/.test(t)) return 'promotional'
  if (/showcase/.test(t)) return 'showcase'
  return 'fundamental'
}

// ---------------------------------------------------------------- teams

const PLACEHOLDER =
  /^(?:MAISA|MCSA|NEISA|PCCSC|SAISA|SEISA|ICSA|MA|MC|NE|SA|SE|N\/A|TBD|TBA|OPEN|NORTH|SOUTH|WOMEN|MEN|WINNER|AT-?LARGE|ANY|ALL|HOST|INVITES?|SAIL ?IN|NE SAIL ?IN|BERTHS?|ALTERNATES?|DROPS?|Y\/N|SIGN-?UP|APPLICANT|CSR|MEND|BUD|I|X)(?:'?S)?[\s\d()/-]*$/i

/**
 * The teams in a list such as "UCSB2, KP, TUL 2", "GWU 01/16, NA (12/15)" or "ROL 9.3 MIA 9.21". A school listed twice
 * without numbers has two boats. Placeholders ("MAISA(4)", "At-Large", "TBD", "MEND" for a berth won at the Mendelblatt) are
 * left out.
 */
export function readTeams(text: string, status: TeamStatus, conference: Conference | null, end: string): ListedTeam[] {
  const teams: ListedTeam[] = []
  // A date closes a team, so "ROL 9.3 MIA 9.21" is two of them.
  for (const part of text.replace(/(\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\)?\*?)\s+(?=[A-Za-z])/g, '$1,').split(/[,;\n]+/)) {
    const item = squash(part).replace(/[*.]+$/, '')
    if (!item || PLACEHOLDER.test(item)) continue
    const m = /^([A-Za-z][A-Za-z&-]*)\.?\s*(\d)?(?!\d)\s*(?:[(\s]*(\d{1,2}[./]\d{1,2})(?:[./]\d{2,4})?[)*\s]*)?(?:\((?!\d+[./]).*)?$/.exec(item)
    if (!m) continue
    let code = m[1]!.toUpperCase()
    // "ROLW" is Rollins's women in an open event: another of its boats.
    if (!teamOf(code, conference) && teamOf(code.replace(/W$/, ''), conference)) code = code.slice(0, -1)
    // In "MIA 9.21" the 9 is a month.
    const number = m[2] && !/^[A-Za-z&-]+\.?\s*\d{1,2}[./]\d/.test(item) ? Number(m[2]) : null
    const date = /(\d{1,2}[./]\d{1,2})/.exec(item)?.[1]
    teams.push({ code, conference, boat: number || 0, status, droppedOn: status === 'dropped' && date ? dayBefore(date, end) : null })
  }
  return numberBoats(teams)
}

/** Gives boats without a number the lowest one their school doesn't use yet, in the same kind of list. */
export function numberBoats(teams: ListedTeam[]): ListedTeam[] {
  const used = new Set(teams.filter((t) => t.boat).map((t) => `${t.code} ${t.boat} ${t.status}`))
  return teams.map((t) => {
    if (t.boat) return t
    let boat = 1
    while (used.has(`${t.code} ${boat} ${t.status}`)) boat++
    used.add(`${t.code} ${boat} ${t.status}`)
    return { ...t, boat }
  })
}
