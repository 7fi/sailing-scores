import type { RegattaSummary } from '../types/api'
import { CONFERENCES, type ChampionshipKey, type Conference } from './names'

/**
 * Which national championship a regatta belongs to, and as what. Worked out from the regatta itself: its type,
 * boats, scoring, season, who's entered and the words in its name.
 */
export interface Part {
  key: ChampionshipKey
  /** `cup` is a regatta for several conferences that also gives places (the McMillan Cup). */
  stage: 'final' | 'east' | 'west' | 'semifinal' | 'conference' | 'cup'
  conference?: Conference
}

export type PartRegatta = Pick<
  RegattaSummary,
  'season' | 'slug' | 'name' | 'type' | 'status' | 'scoring' | 'singlehanded' | 'participant'
> & {
  /** How many of its entries are from each conference. */
  conferences?: Record<string, number>
}

/** The regattas nothing about them tells apart. */
const EXCEPTIONS: Record<string, Part | null> = {
  // The first round for the "Women's FINALS" of the next days.
  's11/sperry-top-sider-icsa-women-nationals': { key: 'womens-fleet-race', stage: 'semifinal' },
  // One boat a school, and nobody went on from it.
  's18/priddy': null,
  // MAISA's championship, down as an ordinary conference regatta that year.
  's10/america': { key: 'open-fleet-race', stage: 'conference', conference: 'MAISA' },
}

/** Championships that go by their trophy alone. */
const TROPHIES: [RegExp, { conference?: Conference; women?: true; match?: true }][] = [
  [/janet lutz/i, { women: true }],
  [/faye ben/i, { conference: 'MAISA', women: true }],
  [/van duyne|america trophy|prosser/i, { conference: 'MAISA' }],
  [/intrepid/i, { conference: 'MAISA', match: true }],
  [/larry white/i, { conference: 'NEISA', match: true }],
  [/reed trophy|legler|dellenbaugh/i, { conference: 'NEISA', women: true }],
  [/fowle|alumni bowl|coast guard bowl|mon(o|to)type/i, { conference: 'NEISA' }],
  [/carter ford|mark healy|charley dole|richard sweet/i, { conference: 'PCCSC' }],
  [/tillman/i, { conference: 'SAISA' }],
  [/boyd/i, { conference: 'SAISA', women: true }],
]
const CONFERENCE_NAMES: [RegExp, Conference][] = [
  [/maisa/i, 'MAISA'],
  [/mcsa/i, 'MCSA'],
  [/neisa|new england|\bne\b/i, 'NEISA'],
  [/nwicsa|north ?west\b|\bnw\b/i, 'NWICSA'],
  [/pccsc|pacific coast|\bpcc/i, 'PCCSC'],
  [/saisa/i, 'SAISA'],
  [/seisa|sesia/i, 'SEISA'],
]

/** By its name first: NWICSA's schools can outnumber PCCSC's at PCCSC's own championship. */
function conferenceOf(r: PartRegatta): Conference | undefined {
  const named = CONFERENCE_NAMES.find(([words]) => words.test(r.name))?.[1] ?? TROPHIES.find(([words, t]) => t.conference && words.test(r.name))?.[1].conference
  if (named) return named
  const most = Object.entries(r.conferences ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0]
  return CONFERENCES.find((c) => c === most)
}

/** Some conference championships are down as national ones: they're named after a conference, or everyone entered is from one. */
const isConferences = (r: PartRegatta) => !/national|\bicsa\b/i.test(r.name) && Object.keys(r.conferences ?? {}).length < 2 && !!conferenceOf(r)

/**
 * Some are down as ordinary regattas: New England's in 2023, SAISA's in 2014 and 2027, a few single-handed ones. Their
 * names say what they are, once the conferences' lesser championships are left out.
 */
const calledOne = (r: PartRegatta) =>
  CONFERENCE_NAMES.some(([words]) => words.test(r.name)) &&
  /champ|single ?hand|(coed|women'?s?) qual/i.test(r.name) &&
  !/\bjv\b|silver|freshman|\bstate\b|\bclub\b|sloop/i.test(r.name)

/** The part a regatta plays, or null when it's not part of the championships. */
export function partOf(r: PartRegatta): Part | null {
  const known = EXCEPTIONS[`${r.season}/${r.slug}`]
  if (known !== undefined) return known

  const fall = r.season[0] === 'f'
  // These two are down as different types from year to year.
  if (fall && /kennedy cup/i.test(r.name)) return { key: 'sloop', stage: 'final' }
  if (fall && /mc ?millan/i.test(r.name)) return { key: 'sloop', stage: 'cup' }
  if (r.type !== 'championship' && r.type !== 'conference_championship' && !calledOne(r)) return null

  const trophies = TROPHIES.filter(([words]) => words.test(r.name)).map(([, t]) => t)
  const women = r.participant === 'women' || /wom[ae]n|wahine/i.test(r.name) || trophies.some((t) => t.women)
  const key = disciplineOf(r, fall, women, trophies.some((t) => t.match))
  if (!key) return null

  if (r.type !== 'championship' || isConferences(r)) return { key, stage: 'conference', conference: conferenceOf(r) }
  if (!/semi|1st round|first round/i.test(r.name)) return { key, stage: 'final' }
  return { key, stage: /east/i.test(r.name) ? 'east' : /west/i.test(r.name) ? 'west' : 'semifinal' }
}

function disciplineOf(r: PartRegatta, fall: boolean, women: boolean, match: boolean): ChampionshipKey | null {
  if (r.singlehanded || /single/i.test(r.name)) return women ? 'womens-singlehanded' : 'open-singlehanded'
  // Some match racing is scored as team racing here.
  if (match || /match rac/i.test(r.name)) return 'match-race'
  if (fall) return null
  if (r.scoring === 'team' || /team rac/i.test(r.name)) return women ? 'womens-team-race' : 'open-team-race'
  return women ? 'womens-fleet-race' : 'open-fleet-race'
}
