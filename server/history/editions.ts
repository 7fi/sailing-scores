/**
 * Which regattas are the same event in other years. Championships and the ACCs are told by what they are, since they go by
 * another trophy or sponsor each year. The rest go by name, which changes too ("Hoyt Trophy", "Sherman Hoyt Trophy"), and
 * names that are only alike need the same host as well. One from each season at most: joining two that aren't the same is
 * worse than missing a year.
 */
import { CONFERENCES } from '../../shared/championships/names'
import { partOf } from '../../shared/championships/part'
import type { RegattaSummary } from '../../shared/types/api'
import { plainName } from '../../shared/utils/regattaHistory'
import { alike, inWomensName, racingOfRegatta, read, type Name, type Subject } from '../db/schedule/match'

export type Edition = Pick<RegattaSummary, 'id' | 'season' | 'slug' | 'name' | 'type' | 'status' | 'scoring' | 'singlehanded' | 'participant' | 'startDate'> & {
  /** Boats with more than one crew, which are other regattas than a host's dinghy ones. Null when the boat isn't known. */
  keelboats: boolean | null
  /** Teams hosting, by slug, with every way each is written. */
  hosts: Subject['hosts']
  /** How many of its entries are from each conference. */
  conferences: Record<string, number>
}

/** Weeks an event moves by from year to year. */
const WEEKS_APART = 6

const isWomens = (r: Edition) => r.participant === 'women' || inWomensName(r.name) === true
/** Boats with more than one crew, by the boat or else the name. */
export const isKeelboats = (r: Pick<Edition, 'name' | 'keelboats'>) => r.keelboats === true || /\bior\b|offshore|\bj ?[-/]? ?(?:22|70|80|105)\b|keelboat|\bphrf\b|\bsloops?\b|sportboat|battle of lake erie/i.test(r.name) || (r.keelboats == null ? null : false)

/** "ACCs", "Atlantic Coast Dinghies", "Atlantic Coast Tournament", and the rounds they've had since 2021. */
function atlanticCoast(r: Edition): string | null {
  if (!/atlantic coast|\baccs?\b/i.test(r.name) || r.season[0] !== 'f' || /scrimmage/i.test(r.name)) return null
  const round = r.name.match(/round 1 ?([ab])\b/i)?.[1]?.toLowerCase()
  return round ? `round-1${round}` : /tournament/i.test(r.name) ? 'tournament' : 'championship'
}

/** What an event is, when that says which it is every year. */
function titleOf(r: Edition): string | null {
  const part = partOf(r)
  if (part) return [part.key, part.stage, part.conference].filter(Boolean).join(':')
  const acc = atlanticCoast(r)
  return acc && `acc:${isWomens(r) ? 'women' : 'open'}:${acc}`
}

/** All there is to go by, worked out once for each regatta. */
interface Known {
  edition: Edition
  title: string | null
  /** The kind of racing. Only the same kinds can be the same event. */
  kind: string
  women: boolean
  keelboats: boolean | null
  /** The name with nothing left out but the year. */
  plain: string
  /** Nothing in the name is this event's alone, so more has to be the same than that. */
  vague: boolean
  /** The words only this event has, those that say who hosts it, and those many events have. */
  own: string[]
  host: string[]
  common: string[]
  sides: Name['sides']
  /** Its name says it's in the fall ('f') or the spring ('s'). */
  term: string | null
  /** The day of the year. */
  day: number
}

const NUMBERS = ['one', 'two', 'three', 'four', 'five']
const CONFERENCE_WORDS = new Set(CONFERENCES.map((c) => c.toLowerCase()))
/** Words that aren't common in names, but that several events a year go by: "Central Series", "KP Dinghy Open", "J70 Invite". */
const SHARED = new Set(['central', 'dinghy', 'match', 'singlehanded', 'points', 'challenge', 'sprint', 'showcase', 'designate', 'sailing', 'co', 'ed', 'eastern', 'western', 'j22', 'j70', 'j80', 'j105'])
const SAYS_LITTLE = new Set(['spring', 'fall', 'open', 'fleet', 'first', 'round', 'day', 'series', 'interconference'])

function know(edition: Edition): Known {
  // "Central Series Two" is number 2.
  const { words, sides } = read(edition.name.replace(/\bj ?[-/] ?(?=\d)/gi, 'J').replace(/\b(?:one|two|three|four|five)\b/gi, (w) => String(NUMBERS.indexOf(w.toLowerCase()) + 1)), edition.hosts)
  const of = (test: (word: string, weight: number) => boolean) => [...words].filter(([w, n]) => test(w, n)).map(([w]) => w)
  const own = of((w, n) => n === 1)
  return {
    edition,
    title: titleOf(edition),
    kind: `${racingOfRegatta(edition.name, edition.scoring === 'team', edition.singlehanded)}${sides.has('jv') ? ' jv' : ''}`,
    women: isWomens(edition),
    keelboats: isKeelboats(edition),
    plain: plainName(edition.name),
    vague: own.every((w) => SHARED.has(w)),
    own,
    host: of((w) => w.startsWith('@')),
    common: of((w, n) => n < 1 && !w.startsWith('@') && !SAYS_LITTLE.has(w)),
    sides,
    term: /\bfall\b/i.test(edition.name) ? 'f' : /\bspring\b/i.test(edition.name) ? 's' : null,
    day: (Date.parse(`2001${edition.startDate.slice(4).replace('02-29', '02-28')}`) - Date.parse('2001-01-01')) / 86_400_000,
  }
}

const sameTime = (a: Known, b: Known) => a.edition.season[0] === b.edition.season[0] && Math.abs(a.day - b.day) <= WEEKS_APART * 7
/** Null when it isn't known who hosts one of them. */
const sameHost = (a: Known, b: Known) =>
  a.edition.hosts.length && b.edition.hosts.length ? a.edition.hosts.some((h) => b.edition.hosts.some((o) => o.slug === h.slug)) : null
/** Whether it's mostly teams from the same conference. True when there are none yet. */
const sameConference = (a: Known, b: Known) => {
  const [x, y] = [a, b].map((k) => Object.entries(k.edition.conferences).sort((c, d) => d[1] - c[1])[0]?.[0])
  return !x || !y || x === y
}
/** Which of several it is: #1 or #2, north or south. Not what kind of regatta, or whose, which one name says and another leaves out. */
const which = (k: Known) => [...k.sides].filter((s) => !/^(?:kind|whose):/.test(s))
const isWithin = (a: string[], b: string[]) => a.every((w) => b.includes(w))
const sameSet = (a: string[], b: string[]) => a.length === b.length && isWithin(a, b)

/** The names say different things about which it is: #1 and #2, north and south, Saturday and Sunday. */
function sidesApart(a: Known, b: Known): boolean {
  const kinds = new Set([...a.sides, ...b.sides].map((s) => s.split(':')[0]!))
  return [...kinds].some((kind) => {
    const [x, y] = [a, b].map((k) => [...k.sides].filter((s) => s.startsWith(`${kind}:`)))
    return x!.length > 0 && y!.length > 0 && !x!.some((s) => y!.includes(s))
  })
}

/** One is "Fall" or "Spring", and the other is in the other. */
const otherTerm = (a: Known, b: Known) => (a.term != null && a.term !== b.edition.season[0]) || (b.term != null && b.term !== a.edition.season[0])

/** How sure it is that two are the same event, from 0 (it isn't) to 1. */
function sameEvent(a: Known, b: Known): number {
  if (a.title || b.title) return Number(a.title === b.title)
  if (a.kind !== b.kind || (a.keelboats != null && b.keelboats != null && a.keelboats !== b.keelboats)) return 0
  const host = sameHost(a, b)
  // The same time of year, for the same teams: "Central Series 4" goes from one host to the next.
  const alikeEnough = () => sameTime(a, b) && (host || sameConference(a, b)) && sameSet(which(a), which(b))
  // Under one name it's one event, for women in some years and open in others.
  if (a.plain === b.plain && !(a.vague && !alikeEnough())) return a.women === b.women ? 1 : 0.95
  if (a.women !== b.women && (inWomensName(a.edition.name) != null || inWomensName(b.edition.name) != null)) return 0
  if (otherTerm(a, b) || sidesApart(a, b)) return 0

  if (a.own.length && b.own.length) {
    if (sameSet(a.own, b.own)) return a.vague && !(a.women === b.women && alikeEnough()) ? 0 : 0.9
    if (a.women !== b.women) return 0
    // Mrs. Hurst isn't Captain Hurst: only one of the names can have words of its own.
    const [fewer, more] = a.own.length <= b.own.length ? [a.own, b.own] : [b.own, a.own]
    if ((a.vague || b.vague) && !alikeEnough()) return 0
    // "Hoyt" and "Sherman Hoyt". One word of a longer name can be by chance, unless it's the same host's.
    if (isWithin(fewer, more)) return host || fewer.length > 1 || (host == null && sameTime(a, b)) ? 0.8 : 0
    // "Biagoni" and "Biagioni".
    return host && sameTime(a, b) && fewer.every((w) => more.some((m) => alike(w, m))) ? 0.7 : 0
  }
  if (a.women !== b.women || !sameTime(a, b)) return 0
  // Nothing but whose it is and words many events have: "Harvard Invite", "SAISA Fall Open Championship".
  const whose = host || a.host.length > 0 || a.common.length > 2 || a.common.some((w) => CONFERENCE_WORDS.has(w))
  if (!whose || !sameSet(a.host, b.host) || !sameSet([...a.sides], [...b.sides]) || !sameSet(a.common, b.common)) return 0
  // With a trophy in only one of them, it has to be a title there's one of.
  return a.own.length || b.own.length ? (a.common.some((w) => w === 'championship' || w === 'tournament') ? 0.5 : 0) : 0.55
}

export interface Events {
  /** The same event in other seasons, newest first. */
  others: (id: number) => Edition[]
  /** Whether it's a championship, a conference's or the ACCs, or leads to one. */
  isBig: (id: number) => boolean
}

export function eventsAmong(all: Edition[]): Events {
  const known = new Map(all.map((e) => [e.id, know(e)]))
  const others = (id: number) => {
    const of = known.get(id)
    if (!of) return []
    const best = new Map<string, { other: Known; score: number }>()
    for (const other of known.values()) {
      const { season } = other.edition
      if (season === of.edition.season) continue
      const score = sameEvent(of, other)
      const now = best.get(season)
      if (score && (!now || score > now.score || (score === now.score && Math.abs(of.day - other.day) < Math.abs(of.day - now.other.day)))) best.set(season, { other, score })
    }
    // "Hoyt" one year is "Sherman Hoyt" the next, and then so is every year of "Sherman Hoyt".
    for (const { other: found, score } of [...best.values()]) {
      if (score < 0.8) continue
      for (const other of known.values()) {
        const { season } = other.edition
        if (other.plain !== found.plain || season === of.edition.season || best.has(season) || otherTerm(of, other)) continue
        if (sameEvent(found, other) === 1) best.set(season, { other, score: 0.75 })
      }
    }
    return [...best.values()].map((b) => b.other.edition).sort((a, b) => b.startDate.localeCompare(a.startDate))
  }
  return { others, isBig: (id) => known.get(id)?.title != null }
}
