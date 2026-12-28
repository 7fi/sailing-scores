/**
 * Read a techscore "full scores" page (/{season}/{regatta}/full-scores/): the regatta's details
 * and every boat's score in every race, with codes and team penalties. parseDetails reads just the
 * details, which every page of a regatta has, including the main page of one not yet sailed.
 */
import { parse, type HTMLElement } from 'node-html-parser'
import { burgeeCode } from './burgees'
import { teamLinkFrom } from './names'
import { sailorCell, type PageSailor } from './sailorsPage'

export type Cell =
  | { kind: 'place'; place: number }
  /** `how`: "fleet" for fleet + 1, "average" for averaged redress, "assigned" for points set by hand. */
  | { kind: 'code'; code: string; points: number | null; how: 'fleet' | 'average' | 'assigned'; comment: string | null }

export interface TeamPenalty {
  division: string
  type: string
  comment: string | null
}

export interface PageEntry {
  place: number
  teamLink: string
  school: string
  /** techscore's school code, from the burgee image on the team's total row. */
  burgee: string | null
  /** "Terriers 2". Empty in singlehanded regattas, whose pages have the sailor instead (see nameSinglehanded). */
  boatName: string
  /** Whose boat it is, in a singlehanded regatta. Null if techscore doesn't say. */
  sailor: (PageSailor & { key: string }) | null
  /** division -> race number -> cell; a race the boat has no score in is absent. */
  races: Map<string, Map<number, Cell>>
  penalties: TeamPenalty[]
  /** All team penalty points together ("(20)" on the total row); 0 if none. */
  penaltyPoints: number
  total: number
}

export interface RegattaDetails {
  name: string
  /** Where it was sailed, as techscore names it (usually the host school). */
  location: string
  host: string
  dateText: string
  start: string | null
  end: string | null
  type: string
  boat: string
  scoring: string
}

export interface FullScores extends RegattaDetails {
  divisions: string[]
  raceNumbers: number[]
  entries: PageEntry[]
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** "October 23-24, 2010", "October 31-November 1, 2010", "September 9, 2023" -> first and last day. */
export function parseDates(text: string): { start: string; end: string } | null {
  const m = /^([A-Za-z]+) (\d{1,2})(?:, (\d{4}))?(?:\s*-\s*(?:([A-Za-z]+) )?(\d{1,2}))?, (\d{4})$/.exec(text.trim())
  if (!m) return null
  const startMonth = MONTHS.indexOf(m[1]!.toLowerCase()) + 1
  const endMonth = m[4] ? MONTHS.indexOf(m[4].toLowerCase()) + 1 : startMonth
  if (!startMonth || !endMonth) return null
  const endYear = Number(m[6])
  const startYear = m[3] ? Number(m[3]) : endMonth < startMonth ? endYear - 1 : endYear
  return { start: iso(startYear, startMonth, Number(m[2])), end: iso(endYear, endMonth, Number(m[5] ?? m[2])) }
}

const text = (el: HTMLElement | null | undefined) => (el?.text ?? '').replace(/\s+/g, ' ').trim()

function cell(td: HTMLElement): Cell | null {
  const value = text(td)
  if (!value) return null
  if (/^\d+$/.test(value)) return { kind: 'place', place: Number(value) }
  const title = (td.getAttribute('title') ?? '').trim()
  const points = /^\((\d+(?:\.\d+)?)/.exec(title)
  const how = /Fleet \+ 1/.test(title) ? 'fleet' : /average/.test(title) ? 'average' : 'assigned'
  // The title is "(points, how) comment"; keep the comment.
  const comment = title.replace(/^\([^)]*\)\s*/, '').trim() || null
  return { kind: 'code', code: value.toUpperCase(), points: points ? Number(points[1]) : null, how, comment }
}

function details(doc: HTMLElement): RegattaDetails {
  const info = new Map<string, string>()
  for (const key of doc.querySelectorAll('.page-info-key')) {
    const value = key.nextElementSibling
    if (value) info.set(text(key), text(value))
  }
  const itemprop = (name: string) => text(doc.querySelector(`[itemprop="${name}"]`))
  const dateText = itemprop('startDate') || info.get('Date') || ''
  const dates = parseDates(dateText)
  return {
    name: itemprop('name'),
    location: itemprop('location') || info.get('Host') || '',
    host: info.get('Host') || itemprop('location'),
    dateText,
    start: dates?.start ?? null,
    end: dates?.end ?? null,
    type: itemprop('description') || info.get('Type') || '',
    boat: info.get('Boat') ?? '',
    scoring: info.get('Scoring') ?? '',
  }
}

/** The details of any regatta page; null if it has no name or dates (not a regatta page). */
export function parseDetails(html: string): RegattaDetails | null {
  const d = details(parse(html))
  return d.name && d.start ? d : null
}

/** The boat's name from a cell that also has its school, and maybe its sailor: "Green Wave 7<br/><a>Tulane</a>". */
function oneRowName(td: HTMLElement): string {
  const others = td.querySelectorAll('a, .singlehanded-sailor-span').map((el) => text(el))
  return others.reduce((name, other) => name.replace(other, ' '), text(td)).replace(/\s+/g, ' ').trim()
}

export function parseFullScores(html: string): FullScores | null {
  const doc = parse(html)
  const table = doc.querySelector('table.results')
  if (!table) return null

  const headers = table.querySelectorAll('thead th')
  // Columns: tiebreak, place, team, division (if there's more than one), one per race, team penalty, total.
  const firstRace = text(headers[3]) === 'Div.' ? 4 : 3
  const raceNumbers = headers.slice(firstRace, -2).map((th) => Number(text(th)))
  const rows = table.querySelectorAll('tbody > tr')
  const perTeam = rows.findIndex((r) => r.classList.contains('totalrow')) + 1
  if (perTeam < 2) return null
  const divisionCount = perTeam - 1
  const entries: PageEntry[] = []
  const divisions = new Set<string>()
  for (let i = 0; i + perTeam <= rows.length; i += perTeam) {
    const group = rows.slice(i, i + perTeam)
    const first = group[0]!.querySelectorAll('td')
    const link = first[2]?.querySelectorAll('a').find((a) => a.getAttribute('href')?.includes('/schools/'))
    const teamLink = teamLinkFrom(link?.getAttribute('href')) ?? ''
    const school = text(link)
    // With several divisions the boat's name is on the second one's row. With one it's in the same cell as the school.
    const boatName = divisionCount > 1 ? text(group[1]!.querySelectorAll('td')[2]) : oneRowName(first[2]!)
    const sailorSpan = first[2]?.querySelector('.singlehanded-sailor-span')
    const races = new Map<string, Map<number, Cell>>()
    const penalties: TeamPenalty[] = []
    for (const row of group.slice(0, divisionCount)) {
      const tds = row.querySelectorAll('td')
      const division = firstRace === 4 ? text(tds[3]) : 'A'
      divisions.add(division)
      const scores = new Map<number, Cell>()
      raceNumbers.forEach((n, k) => {
        const c = cell(tds[firstRace + k]!)
        if (c) scores.set(n, c)
      })
      races.set(division, scores)
      const penalty = tds[firstRace + raceNumbers.length]
      const type = text(penalty)
      if (type) {
        const title = (penalty!.getAttribute('title') ?? '').trim()
        penalties.push({ division, type: type.toUpperCase(), comment: title && title !== 'NULL' ? title : null })
      }
    }
    const totalCells = group[divisionCount]!.querySelectorAll('td')
    const img = group.map((r) => r.querySelector('img')?.getAttribute('src')).find(Boolean)
    const penaltyTotal = totalCells.find((td) => td.getAttribute('title') === 'Penalty total')
    entries.push({
      place: Number(text(first[1])),
      teamLink,
      school,
      burgee: img ? burgeeCode(img) : null,
      boatName,
      sailor: sailorSpan ? sailorCell(sailorSpan, school) : null,
      races,
      penalties,
      penaltyPoints: penaltyTotal ? Number(/[\d.]+/.exec(text(penaltyTotal))?.[0] ?? 0) : 0,
      total: Number(text(totalCells.at(-1))),
    })
  }
  return {
    ...details(doc),
    divisions: [...divisions].sort(),
    raceNumbers,
    entries,
  }
}
