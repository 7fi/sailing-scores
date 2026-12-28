/**
 * Turn one techscore regatta (its full-scores page and its record of participation) into this
 * site's rows: entries, races, finishes, team penalties and RP lines. Shared by the bulk import
 * (npm run db:import) and the incremental sync (npm run db:sync), so both store a regatta the same
 * way. Rows refer to each other by index into `entries` and `races`; the caller assigns ids.
 */
import {
  DIVISIONS,
  isPenaltyCode,
  isRedressCode,
  scoreRegatta,
  type Division,
  type FinishCode,
  type ScoringInput,
} from '../../../shared/scoring'
import { TEAM_PENALTY_TYPES } from '../../../shared/validation/constants'
import type { FullScores } from './fullScores'
import { cleanName } from './names'

/** Techscore's name for the scoring of a singlehanded regatta. */
export const SINGLEHANDED_SCORING = 'Singlehanded'
/** Techscore scorings that are fleet racing. */
export const FLEET_SCORINGS = new Set(['1 Division', '2 Divisions', '3 Divisions', '4 Divisions', 'Combined', SINGLEHANDED_SCORING])

export const CONFERENCES = [
  ['NEISA', 'New England Intercollegiate Sailing Association'],
  ['MAISA', 'Middle Atlantic Intercollegiate Sailing Association'],
  ['SAISA', 'South Atlantic Intercollegiate Sailing Association'],
  ['SEISA', 'Southeastern Intercollegiate Sailing Association'],
  ['MCSA', 'Midwest Collegiate Sailing Association'],
  ['PCCSC', 'Pacific Coast Collegiate Sailing Conference'],
  ['NWICSA', 'Northwest Intercollegiate Sailing Association'],
] as const
/** The rating data folds the Northwest into PCCSC; these teams sail in NWICSA. */
export const NWICSA = new Set([
  'washington-nwicsa', 'western-washington', 'puget-sound', 'gonzaga', 'oregon', 'oregon-state', 'portland-state', 'lewis-clark',
  'british-columbia', 'victoria',
])
/** Host names that don't match their team's school name. */
export const HOST_ALIASES: Record<string, string> = {
  'cal maritime': 'cal-maritime',
  'hobart & william sm': 'hobart-william-sm',
  washington: 'washington-nwicsa',
}

/** Techscore's regatta type ("NOT ALLOWED  In-Conference Regatta") -> regattas.type. */
export function regattaType(text: string): string {
  const t = text.replace(/^NOT ALLOWED\s*/i, '').replace(/\s*Regatta$/i, '').trim().toLowerCase()
  if (t.startsWith('national championship')) return 'championship'
  const types: Record<string, string> = {
    'conference championship': 'conference_championship',
    interconference: 'intersectional',
    'two-conference': 'two_conference',
    'in-conference': 'conference',
    promotional: 'promotional',
    personal: 'personal',
    fundamental: 'fundamental',
    regional: 'regional',
    'cross regional': 'cross_regional',
    showcase: 'showcase',
    scrimmage: 'scrimmage',
  }
  return types[t] ?? 'conference'
}

const SINGLEHANDED = /laser|radial|ilca|sunfish|\(single\)/i
const KEELBOATS: [RegExp, number][] = [
  [/j-?\s?(22|70|80)\b|sonar|colgate|gov cup|match race/i, 3],
  [/j-?\s?105|navy 44|catalina 37|tartan|phrf/i, 9],
  [/rhodes/i, 2],
]
/** The most crews a boat class takes, by its name ("FJ" 1, "Laser" 0, "Z420/Laser" 1, "J-70" 3). */
export const crewCount = (boat: string) =>
  boat.split('/').every((b) => SINGLEHANDED.test(b)) ? 0 : (KEELBOATS.find(([name]) => name.test(boat))?.[1] ?? 1)

/** Host text ("Brown/Salve Regina") -> team links, given a lookup of team links by lowercase school name. */
export function hostLinks(host: string, linkByName: (name: string) => string | undefined): string[] {
  const out: string[] = []
  for (const part of host.split('/').map((p) => p.trim().toLowerCase())) {
    const link = HOST_ALIASES[part] ?? linkByName(part)
    if (link && !out.includes(link)) out.push(link)
  }
  return out
}

/** One line of the record of participation: a sailor in one boat, in some races of one division. */
export interface RpLine {
  teamLink: string
  /** The entry's name ("Terriers 2"), to tell a team's boats apart. */
  teamName: string
  division: string
  /** Race numbers; null for every race the division sailed. */
  races: number[] | null
  role: 'skipper' | 'crew'
  sailorKey: string
}

export interface BuiltRegatta {
  name: string
  combined: boolean
  singlehanded: boolean
  divisionCount: number
  /** Count every race, as some older techscore regattas did; set when that matches techscore's standings better. */
  countAllRaces: boolean
  participant: 'coed' | 'women'
  type: string
  /** `sailorKey`: whose boat it is, in a singlehanded regatta. */
  entries: { teamLink: string; name: string; sailorKey: string | null }[]
  races: { division: Division; number: number }[]
  finishes: { entry: number; race: number; place: number | null; code: FinishCode | null; assignedPoints: number | null }[]
  penalties: { entry: number; division: Division; type: string; points: number; comment: string | null }[]
  rp: { entry: number; race: number; sailorKey: string; role: 'skipper' | 'crew' }[]
  /** Techscore codes this site doesn't have; each was scored as DSQ. */
  unknownCodes: string[]
  /** RP lines with no matching entry or race. */
  rpUnmatched: number
  /** This site's scoring against techscore's standings, per entry. */
  comparison: { samePlace: boolean; sameTotal: boolean }[]
}

/**
 * Give each boat of a singlehanded regatta its name ("Bears 2"), which only the record of participation
 * has: the scores show the sailor instead. Without one, it's the sailor's name.
 */
export function nameSinglehanded(page: FullScores, rpLines: RpLine[]): FullScores {
  if (page.scoring !== SINGLEHANDED_SCORING) return page
  // Someone can be entered in two boats, which have their names in the same order in both places.
  const boats = new Map<string, Set<string>>()
  for (const l of rpLines) {
    const key = `${l.teamLink}|${l.sailorKey}`
    boats.set(key, (boats.get(key) ?? new Set()).add(l.teamName))
  }
  const nextBoat = (key: string) => {
    const [name] = boats.get(key) ?? []
    if (name) boats.get(key)!.delete(name)
    return name
  }
  return {
    ...page,
    entries: page.entries.map((e) => ({
      ...e,
      boatName: (e.sailor && nextBoat(`${e.teamLink}|${e.sailor.key}`)) || e.boatName || e.sailor?.name || e.school,
    })),
  }
}

/** `page` as nameSinglehanded gives it. */
export function buildRegatta(page: FullScores, slug: string, rpLines: RpLine[]): BuiltRegatta {
  const combined = page.scoring === 'Combined'
  const singlehanded = page.scoring === SINGLEHANDED_SCORING
  const divisionCount = Math.min(4, Math.max(1, ...page.divisions.map((d) => DIVISIONS.indexOf(d as Division) + 1)))
  const divisions = DIVISIONS.slice(0, divisionCount)

  // Entry names are unique per team in a regatta; techscore occasionally repeats one.
  const usedNames = new Set<string>()
  const entries = page.entries.map((e) => {
    let name = e.boatName.slice(0, 90)
    for (let n = 2; usedNames.has(`${e.teamLink}|${name.toLowerCase()}`); n++) name = `${e.boatName.slice(0, 90)} ${n}`
    usedNames.add(`${e.teamLink}|${name.toLowerCase()}`)
    return { teamLink: e.teamLink, name, sailorKey: (singlehanded && e.sailor?.key) || null }
  })

  // A division race exists once any boat has a score in it; in combined scoring divisions start together.
  const races: BuiltRegatta['races'] = []
  const raceIndex = new Map<string, number>()
  for (const d of divisions) {
    const sailed = page.raceNumbers.filter((n) =>
      page.entries.some((e) => (combined ? [...e.races.values()].some((r) => r.has(n)) : e.races.get(d)?.has(n))),
    )
    for (const n of sailed) raceIndex.set(`${d}${n}`, races.push({ division: d, number: n }) - 1)
  }

  const finishes: BuiltRegatta['finishes'] = []
  const penalties: BuiltRegatta['penalties'] = []
  const unknownCodes: string[] = []
  page.entries.forEach((e, entry) => {
    for (const [d, scores] of e.races) {
      for (const [n, c] of scores) {
        const race = raceIndex.get(`${d}${n}`)
        if (race == null) continue
        let place: number | null = null
        let code: FinishCode | null = null
        let assignedPoints: number | null = null
        if (c.kind === 'place') place = c.place
        else {
          if (isPenaltyCode(c.code) || isRedressCode(c.code)) code = c.code
          else {
            unknownCodes.push(c.code)
            code = 'DSQ'
          }
          // Averages and hand-set points are taken as techscore scored them.
          if (c.how !== 'fleet' && c.points != null) assignedPoints = c.points
        }
        finishes.push({ entry, race, place, code, assignedPoints })
      }
    }
    // PR 33(a) team penalties: 20 points each, per division.
    const each = e.penalties.length ? e.penaltyPoints / e.penalties.length || 20 : 0
    for (const p of e.penalties) {
      const type = (TEAM_PENALTY_TYPES as readonly string[]).includes(p.type) ? p.type : 'OTHER'
      const comment = type === 'OTHER' && p.type !== 'OTHER' ? [p.type, p.comment].filter(Boolean).join(': ') : p.comment
      penalties.push({ entry, division: p.division as Division, type, points: each, comment: comment?.slice(0, 255) ?? null })
    }
  })

  // Record of participation, matched to entries by team and boat name (or by team, if it sailed one boat).
  // A sailor sails one boat per race: techscore sometimes has someone entered twice (in two boats, or
  // as skipper and crew), and only the first is kept, as the rating project does.
  const byName = new Map(page.entries.map((e, i) => [`${e.teamLink}|${e.boatName}`, i]))
  const byTeam = new Map<string, number | null>()
  page.entries.forEach((e, i) => byTeam.set(e.teamLink, byTeam.has(e.teamLink) ? null : i))
  // Someone whose boat it is sailed it, even if the record of participation doesn't have them.
  const recorded = new Set(rpLines.map((l) => `${l.teamLink}|${cleanName(l.teamName)}`))
  const missing: RpLine[] = singlehanded
    ? page.entries.flatMap((e) =>
        e.sailor && !recorded.has(`${e.teamLink}|${cleanName(e.boatName)}`)
          ? [{ teamLink: e.teamLink, teamName: e.boatName, division: 'A', races: null, role: 'skipper', sailorKey: e.sailor.key }]
          : [],
      )
    : []
  const rp: BuiltRegatta['rp'] = []
  const seen = new Set<string>()
  let rpUnmatched = 0
  for (const line of [...rpLines, ...missing]) {
    const entry = byName.get(`${line.teamLink}|${cleanName(line.teamName)}`) ?? byTeam.get(line.teamLink)
    const numbers = line.races ?? races.filter((r) => r.division === line.division).map((r) => r.number)
    for (const n of numbers) {
      const race = raceIndex.get(`${line.division}${n}`)
      if (entry == null || race == null) {
        rpUnmatched++
        continue
      }
      const k = `${race}:${line.sailorKey}`
      if (seen.has(k)) continue
      seen.add(k)
      rp.push({ entry, race, sailorKey: line.sailorKey, role: line.role })
    }
  }

  // Score here (ids are positions + 1) and compare with techscore's own standings.
  const input: ScoringInput = {
    format: combined ? 'combined' : 'standard',
    divisions: [...divisions],
    entryIds: entries.map((_, i) => i + 1),
    races: races.map((r, i) => ({ id: i + 1, division: r.division, number: r.number, status: 'sailed' as const })),
    finishes: finishes.map((f) => ({ raceId: f.race + 1, entryId: f.entry + 1, place: f.place, code: f.code, assignedPoints: f.assignedPoints })),
    penalties: penalties.map((p) => ({ entryId: p.entry + 1, division: p.division, points: p.points })),
  }
  const compare = (out: ReturnType<typeof scoreRegatta>) =>
    out.entryResults.map((r) => {
      const e = page.entries[r.entryId - 1]!
      return { samePlace: r.rank === e.place, sameTotal: Math.abs(r.points - e.total) < 0.01 }
    })
  const matches = (c: ReturnType<typeof compare>) => c.filter((x) => x.samePlace && x.sameTotal).length
  let comparison = compare(scoreRegatta(input))
  let countAllRaces = false
  // Older regattas counted every race even when divisions sailed different numbers (now PR 22(c)).
  const perDivision = new Set(divisions.map((d) => races.filter((r) => r.division === d).length))
  if (perDivision.size > 1 && matches(comparison) < comparison.length) {
    const all = compare(scoreRegatta({ ...input, countAllRaces: true }))
    if (matches(all) > matches(comparison)) {
      comparison = all
      countAllRaces = true
    }
  }

  return {
    name: (cleanName(page.name) || slug).slice(0, 160),
    combined,
    singlehanded,
    divisionCount,
    countAllRaces,
    participant: /\bwomen/i.test(page.name) ? 'women' : 'coed',
    type: regattaType(page.type),
    entries,
    races,
    finishes,
    penalties,
    rp,
    unknownCodes,
    rpUnmatched,
    comparison,
  }
}
