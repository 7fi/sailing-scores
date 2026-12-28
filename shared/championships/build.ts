import type {
  Championship,
  ChampionshipCorrection,
  ChampionshipHow,
  ChampionshipPerson,
  ChampionshipRegatta,
  ChampionshipRow,
  EntrySailor,
  RegattaSummary,
  TeamRef,
} from '../types/api'
import { ordinal } from '../utils/format'
import { CHAMPIONSHIPS, CONFERENCES, type ChampionshipKey, type Conference } from './names'
import { partOf, type Part } from './part'
import { CANCELLED, RULES, type ChampionshipRule } from './rules'

/**
 * A school year's championships: who's in each, how they got in, and what's still to be decided. From the
 * results first: a championship's own entries say who was in it, its conference championships and that year's
 * rules say how. What those don't settle is left open.
 */
export type YearRegatta = Pick<
  RegattaSummary,
  'id' | 'season' | 'slug' | 'name' | 'type' | 'status' | 'scoring' | 'singlehanded' | 'participant' | 'startDate' | 'endDate' | 'venue' | 'hosts'
>

export interface YearEntry {
  regattaId: number
  team: TeamRef
  conference: string | null
  /** At a singlehanded regatta, whoever sailed it. */
  sailor: EntrySailor | null
  position: number | null
}

/** Someone in a regatta: a team, or a sailor on their own. */
interface Who extends ChampionshipPerson {
  id: string
  conference: string | null
  position: number | null
  /** The order of finish by school, as each has one place at most. */
  rank: number
}

interface Sailed extends YearRegatta {
  part: Part
  who: Who[]
}

interface Finish {
  regatta: Sailed
  who: Who
}

/** What someone's `how` rests on: a rule, a site admin, or only where they finished. */
type Way = ChampionshipRow['way']

export function buildYear(year: number, today: string, regattas: YearRegatta[], entries: YearEntry[], corrections: ChampionshipCorrection[] = []): Championship[] {
  const byRegatta = Map.groupBy(entries, (e) => e.regattaId)
  const sailed: Sailed[] = []
  for (const r of regattas) {
    const entered = byRegatta.get(r.id) ?? []
    const conferences: Record<string, number> = {}
    for (const e of entered) if (e.conference) conferences[e.conference] = (conferences[e.conference] ?? 0) + 1
    const part = partOf({ ...r, conferences })
    if (part) sailed.push({ ...r, part, who: inOrder(entered) })
  }
  return CHAMPIONSHIPS.flatMap(({ key, name, term }) => {
    const over = today > (term === 'f' ? `${year}-12-31` : `${year + 1}-07-31`)
    const built = build(
      { key, name, rule: RULES[year]?.[key], over },
      sailed.filter((r) => r.part.key === key),
      corrections.filter((c) => c.key === key),
      CANCELLED.find((c) => c.year === year && c.keys.includes(key)),
    )
    return built ? [built] : []
  })
}

const idOf = (e: Pick<YearEntry, 'team' | 'sailor'>) => (e.sailor ? `sailor ${e.sailor.slug}` : `team ${e.team.slug}`)

/** By finish, a school with several boats once, where its best came. */
function inOrder(entered: YearEntry[]): Who[] {
  const best = new Map<string, YearEntry>()
  for (const e of [...entered].sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.team.schoolName.localeCompare(b.team.schoolName))) {
    if (!best.has(idOf(e))) best.set(idOf(e), e)
  }
  return [...best].map(([id, e], i) => ({ id, team: e.team, sailor: e.sailor, conference: e.conference, position: e.position, rank: i + 1 }))
}

interface About {
  key: ChampionshipKey
  name: string
  rule: ChampionshipRule | undefined
  /** Whether its season is. */
  over: boolean
}

function build(about: About, sailed: Sailed[], corrections: ChampionshipCorrection[], cancelled: (typeof CANCELLED)[number] | undefined): Championship | null {
  const { key, name, rule, over } = about
  const at = (...stages: Part['stage'][]) => sailed.filter((r) => stages.includes(r.part.stage))
  // Should there be two, the one people were entered in.
  const final = at('final').sort((a, b) => b.who.length - a.who.length || b.startDate.localeCompare(a.startDate))[0]
  const semifinals = at('east', 'west', 'semifinal')
  const national = [...semifinals, ...(final ? [final] : [])].sort((a, b) => a.startDate.localeCompare(b.startDate))
  const qualifiers = at('conference', 'cup')

  const field = new Map<string, Who>()
  for (const r of national) for (const w of r.who) if (!field.has(w.id)) field.set(w.id, w)
  const known = field.size > 0

  const noted = new Map(corrections.map((c) => [idOf(c), c]))
  const places = placesOf(rule, qualifiers)
  const rows: ChampionshipRow[] = known ? [...field.values()].map((w) => rowOf(w, howInField(w, field, places, noted.get(w.id)))) : earned(places, noted)

  if (!known) {
    for (const c of corrections) {
      if (!c.isIn || rows.some((r) => idOf(r) === idOf(c))) continue
      rows.push(rowOf(c, { way: 'noted', how: [{ text: c.note ?? (rule?.atLarge ? 'At-large' : 'In') }] }))
    }
  }

  const total = rule && !rule.openEntry && !rule.conferencesChoose ? placeCount(rule) : null
  const state = cancelled
    ? 'cancelled'
    : final?.status === 'final'
      ? 'final'
      : national.some((r) => r.status !== 'scheduled')
        ? 'racing'
        : known || (total != null && rows.length >= total)
          ? 'field'
          : over
            ? 'missing'
            : rows.length || qualifiers.some((r) => r.status !== 'scheduled')
              ? 'qualifying'
              : 'upcoming'
  // Nothing to say about a year that's over, with no results here, or one that's too far off for rules or dates.
  if (!rows.length && ((over && state === 'missing') || (!rule && !cancelled && !sailed.length))) return null

  for (const row of rows) {
    const id = idOf(row)
    const semifinal = semifinals.flatMap((r) => r.who.filter((w) => w.id === id && w.position != null).map((w) => ({ half: half(r.part), place: w.position!, regatta: refTo(r) })))[0]
    row.semifinal = semifinal ?? null
    row.final = final?.who.find((w) => w.id === id)?.position ?? null
    row.straight = semifinals.length > 0 && !semifinal && !!final?.who.some((w) => w.id === id)
  }
  rows.sort(byPlace)

  const decided = state !== 'upcoming' && state !== 'qualifying'
  const toCome = decided ? [] : stillToCome(rule, qualifiers)
  // An automatic place that's turned down is the committee's to give as well.
  const atLarge = decided || !rule?.atLarge ? 0 : total! - rows.length - toCome.reduce((n, t) => n + t.places, 0)
  return {
    key,
    name,
    state,
    regattas: national.map((r) => ({ ...refTo(r), stage: r.part.stage as ChampionshipRegatta['stage'] })),
    startDate: national[0]?.startDate ?? null,
    endDate: national.map((r) => r.endDate).sort().at(-1) ?? null,
    venue: (final ?? national[0])?.venue ?? null,
    hosts: (final ?? national[0])?.hosts ?? [],
    winner: state === 'final' ? (rows.find((r) => r.final === 1) ?? null) : null,
    total,
    hasRule: !!rule,
    openEntry: !!rule?.openEntry,
    rows,
    toCome,
    atLarge: atLarge > 0 ? { places: atLarge, announced: rule?.announced ?? null } : null,
    missed: known ? missed(rule, places, field, semifinals) : [],
    notGoing: known ? [] : corrections.filter((c) => !c.isIn).map((c) => ({ team: c.team, sailor: c.sailor, note: c.note })),
    noResults: key !== 'sloop' && (known || state === 'missing') ? conferencesWithout(rule, qualifiers, field) : [],
    why: cancelled?.why ?? null,
    sources: cancelled ? [cancelled.source] : (rule?.sources ?? []),
  }
}

const refTo = (r: YearRegatta) => ({ season: r.season, slug: r.slug, name: r.name, startDate: r.startDate, endDate: r.endDate, status: r.status })
const half = (p: Part): 'Eastern' | 'Western' | null => (p.stage === 'east' ? 'Eastern' : p.stage === 'west' ? 'Western' : null)
const rowOf = (w: ChampionshipPerson, how: { way: Way; how: ChampionshipHow[] }): ChampionshipRow => ({
  team: w.team,
  sailor: w.sailor,
  ...how,
  semifinal: null,
  final: null,
  straight: false,
})

const placeCount = (rule: ChampionshipRule) => Object.values(rule.places).reduce((n, p) => n + p, 0) + (rule.atLarge ?? 0) + (rule.cup?.places ?? 0)

/** The order of finish at a regatta, with how many of its first had a place. */
interface Places {
  rule: ChampionshipRule | undefined
  sailed: { regatta: Sailed; places: number }[]
}

function placesOf(rule: ChampionshipRule | undefined, qualifiers: Sailed[]): Places {
  return {
    rule,
    sailed: qualifiers
      .filter((r) => r.status === 'final')
      .map((regatta) => ({ regatta, places: (regatta.part.stage === 'cup' ? rule?.cup?.places : rule?.places[regatta.part.conference!]) ?? 0 }))
      // Who sailed two of them got in at the one with places.
      .sort((a, b) => b.places - a.places),
  }
}

/** "the NEISA championship", or its own name where there was more than one. */
function called(regatta: Sailed, all: Places['sailed']): string {
  const { stage, conference } = regatta.part
  if (stage === 'cup') return 'the McMillan Cup'
  const same = all.filter((q) => q.regatta.part.conference === conference)
  return conference && same.length < 2 ? `the ${conference} championship` : regatta.name
}
const finishedAt = ({ regatta, who }: Finish, all: Places['sailed']): ChampionshipHow => ({
  text: who.position === 1 ? `Won ${called(regatta, all)}` : `${ordinal(who.position!)} at ${called(regatta, all)}`,
  regatta: refTo(regatta),
})

function howInField(w: Who, field: Map<string, Who>, { rule, sailed }: Places, note: ChampionshipCorrection | undefined): { way: Way; how: ChampionshipHow[] } {
  const finishes = sailed.flatMap(({ regatta, places }) => regatta.who.filter((x) => x.id === w.id && x.position != null).map((who) => ({ regatta, places, who })))
  const with_ = finishes.find((f) => f.who.rank <= f.places && f.who.position! <= Math.max(f.places, f.who.rank)) ?? finishes[0]
  const finish = with_ && finishedAt(with_, sailed)
  if (note?.isIn && note.note) return { way: 'noted', how: [{ text: note.note }, ...(finish ? [finish] : [])] }
  if (rule?.openEntry) return { way: 'open', how: finish ? [finish] : [] }
  const unsettled = { way: 'finish' as const, how: finish ? [finish] : [] }
  if (!rule) return unsettled

  if (with_ && with_.who.rank <= with_.places) return with_.who.position! <= with_.places || !rule.cup ? { way: 'place', how: [finish!] } : unsettled
  const conference = homeOf(w, rule)
  if (rule.conferencesChoose) return conference ? { way: 'chosen', how: [{ text: `Chosen by ${conference}` }, ...(finish ? [finish] : [])] } : unsettled

  if (rule.atLarge) {
    const held = conference && sailed.some((q) => q.regatta.part.conference === conference)
    // Without that championship's results, it could be one of its places as well.
    return !finish && conference && rule.places[conference] && !held ? unsettled : { way: 'large', how: [{ text: 'At-large' }, ...(finish ? [finish] : [])] }
  }
  if (with_) {
    const above = with_.regatta.who.filter((x) => x.rank < with_.who.rank)
    const stayed = above.filter((x) => x.rank <= with_.places && !field.has(x.id))
    if (with_.places && above.filter((x) => field.has(x.id)).length < with_.places) {
      return { way: 'passed', how: [finish!, { text: `${stayed.map((x) => `${nameOf(x)} (${ordinal(x.position!)})`).join(' and ')} didn't go` }] }
    }
    return with_.places ? { way: 'finish', how: [finish!, { text: `outside its ${with_.places === 1 ? 'one place' : `${with_.places} places`}` }] } : unsettled
  }
  // The only way in was through its conference, though not by results that are here.
  const places = conference && rule.places[conference]
  if (!places || [...field.values()].filter((x) => x.conference === conference).length > places) return unsettled
  return { way: 'conference', how: [{ text: places === 1 ? `${conference}'s place` : `One of ${conference}'s ${places} places` }] }
}

const nameOf = (w: ChampionshipPerson) => w.sailor?.name ?? w.team.schoolName

/** The conference whose places someone's could be: NWICSA's schools have sailed in PCCSC's championships since 2021. */
function homeOf(w: Pick<Who, 'conference'>, rule: ChampionshipRule): Conference | undefined {
  const own = CONFERENCES.find((c) => c === w.conference)
  return own === 'NWICSA' && !rule.places.NWICSA && !rule.conferencesChoose ? 'PCCSC' : own
}

/** Who has a place from the championships that are over, before the field is known. */
function earned({ rule, sailed }: Places, noted: Map<string, ChampionshipCorrection>): ChampionshipRow[] {
  const rows: ChampionshipRow[] = []
  for (const { regatta, places } of sailed) {
    const turnedDown = (w: Who) => noted.get(w.id)?.isIn === false
    // A conference's place goes down its order of finish; one that a committee has a say in goes to the committee.
    const order = rule?.atLarge ? regatta.who.slice(0, places).filter((w) => !turnedDown(w)) : regatta.who.filter((w) => !turnedDown(w)).slice(0, places)
    for (const w of order) {
      if (w.position == null || rows.some((r) => idOf(r) === w.id)) continue
      const note = noted.get(w.id)?.note
      rows.push(rowOf(w, { way: w.rank > places ? 'passed' : 'place', how: [finishedAt({ regatta, who: w }, sailed), ...(note ? [{ text: note }] : [])] }))
    }
  }
  return rows
}

/** The championships that still have places to give. */
function stillToCome(rule: ChampionshipRule | undefined, qualifiers: Sailed[]): Championship['toCome'] {
  if (!rule) return []
  const left = (conference: Conference | null, places: number, named: string, regatta: Sailed | undefined) =>
    regatta?.status === 'final' ? [] : [{ conference, places, named, regatta: regatta ? { ...refTo(regatta), venue: regatta.venue, hosts: regatta.hosts } : null }]
  // One that's still to be sailed, should there be two.
  const of = (match: (p: Part) => boolean) => qualifiers.filter((r) => match(r.part)).sort((a, b) => Number(a.status === 'final') - Number(b.status === 'final'))[0]
  return [
    ...(rule.cup ? left(null, rule.cup.places, rule.cup.name, of((p) => p.stage === 'cup')) : []),
    ...CONFERENCES.flatMap((c) => (rule.places[c] ? left(c, rule.places[c], `${c} championship`, of((p) => p.conference === c)) : [])),
  ]
}

/** First outside the places, where the order of finish decided. */
function missed(rule: ChampionshipRule | undefined, places: Places, field: Map<string, Who>, semifinals: Sailed[]): Championship['missed'] {
  const out: Championship['missed'] = []
  const through = rule?.through
  if (through && semifinals.length && semifinals.every((r) => r.status === 'final')) {
    for (const r of semifinals) {
      const next = r.who[through]
      if (next?.position != null) out.push({ team: next.team, sailor: next.sailor, from: 'final', place: next.position, at: half(r.part) ?? 'semifinal', regatta: refTo(r) })
    }
  }
  if (!rule || rule.atLarge || rule.openEntry || rule.conferencesChoose) return out
  for (const { regatta, places: n } of places.sailed) {
    const inIt = regatta.who.filter((w) => field.has(w.id))
    const next = regatta.who[inIt.at(-1)?.rank ?? 0]
    if (n && inIt.length >= n && next?.position != null) {
      out.push({ team: next.team, sailor: next.sailor, from: 'field', place: next.position, at: regatta.part.conference ?? regatta.name, regatta: refTo(regatta) })
    }
  }
  return out
}

/** Conferences with someone in the field, or a place, whose championship isn't here to say how. */
function conferencesWithout(rule: ChampionshipRule | undefined, qualifiers: Sailed[], field: Map<string, Who>): string[] {
  if (rule?.openEntry) return []
  const here = new Set(qualifiers.filter((r) => r.status === 'final').map((r) => r.part.conference))
  return CONFERENCES.filter((c) => !here.has(c) && (rule ? rule.places[c] : [...field.values()].some((w) => w.conference === c)))
}

/** As they finished, and before that champions first. */
function byPlace(a: ChampionshipRow, b: ChampionshipRow): number {
  const order: Way[] = ['place', 'passed', 'conference', 'chosen', 'noted', 'large', 'finish', 'open']
  return (
    (a.final ?? 999) - (b.final ?? 999) ||
    (a.semifinal?.place ?? 999) - (b.semifinal?.place ?? 999) ||
    order.indexOf(a.way) - order.indexOf(b.way) ||
    nameOf(a).localeCompare(nameOf(b))
  )
}
