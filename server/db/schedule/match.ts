/**
 * Whether an event on a schedule and a regatta are the same one. Names differ ("Owen, Mos. Knapp" is "Owen, Mosbacher &
 * Knapp Trophies"), hosts change and dates slip by a day, so each pair gets a score, and only a clear winner counts: joining
 * two regattas that aren't the same is worse than showing one twice, which /admin/schedule lists and can repair.
 */
import { normalizeForMatch } from '../../../shared/utils/match'
import type { Racing } from './event'

export interface Subject {
  name: string
  start: string
  end: string
  /** The dates are doubtful: not at a weekend, which on a schedule is usually last year's dates left standing. */
  unsure?: boolean
  racing: Racing
  /** Null when it isn't said: techscore has women's regattas down as open ones now and then. */
  women: boolean | null
  /** Teams hosting, by slug, with every way each is written. */
  hosts: { slug: string; names: string[] }[]
}

export interface Match {
  /** 0–1. */
  score: number
  /** Good enough to act on, if nothing else comes close. */
  sure: boolean
  /** The dates agree. */
  near: boolean
}

/** At least this much alike to be the same regatta. */
export const SURE = 0.62
/** Alike enough to ask someone. */
export const POSSIBLE = 0.45
/** How far ahead of the next best a match has to be. */
export const CLEAR = 0.12

/** The kind of racing, from how this site has a regatta. Match racing is only told by its name. */
export const racingOfRegatta = (name: string, team: boolean, singlehanded: boolean): Racing =>
  team ? 'team' : /\bmatch rac/i.test(name) ? 'match' : singlehanded ? 'singlehanded' : 'fleet'

/** Whether a regatta's name says it's for women, or that it isn't; null when it says neither. */
export const inWomensName = (name: string): boolean | null =>
  /wom[ae]n|wahine|janet lutz/i.test(name) ? true : /\b(?:open|co-?ed)\b|glen s\.? foster/i.test(name) ? false : null

// ---------------------------------------------------------------- names

/** Say nothing about which regatta it is. */
const NOISE = new Set(
  'the of at and for a in to regatta regattas trophy trophies cup race races racing memorial invite invitational inv annual event presented by hosted sponsored interconference intercollegiate inter conference college university club no'.split(' '),
)
/** Said of many regattas, so they count for little. */
const COMMON = new Set(
  'open team fleet women championship tournament spring fall top qualifier qualifying round series atlantic coast weekend championships league saturday sunday first second one two maisa mcsa neisa pccsc saisa seisa icsa national regional intersectional divisional final north south northern southern east west day fr tr coed'.split(' '),
)
const SAME: Record<string, string> = {
  champs: 'championship', champ: 'championship', championships: 'championship', nationals: 'national', womens: 'women', woman: 'women', ladies: 'women',
  finals: 'final', acc: 'atlantic coast championship', accs: 'atlantic coast championship', wacc: 'women atlantic coast championship',
  waccs: 'women atlantic coast championship', act: 'atlantic coast tournament', pcc: 'pacific coast championship', pccs: 'pacific coast championship', becky: 'rebecca', adm: 'admiral', capt: 'captain',
  mt: 'mount', st: 'saint', singles: 'singlehanded', singlehandeds: 'singlehanded', singlehand: 'singlehanded', jv: 'jv', frosh: 'freshman', soph: 'sophomore', tr: 'team', wtr: 'women team',
  fr: 'fleet', wfr: 'women fleet', opener: 'open', interconf: 'interconference', bdc: 'boston dinghy', leior: 'lake erie offshore', glior: 'great lakes offshore', ior: 'offshore',
  ne: 'new england', mem: 'memorial', quals: 'qualifier', qualifiers: 'qualifier', tourney: 'tournament', regionals: 'regional', des: 'designate', snetr: 'southern new england team', sne: 'southern new england', championhips: 'championship', sun: 'sunday', sat: 'saturday',
}
/** Two regattas that differ in one of these are different: Round 1A and 1B, the open and the JV, north and south. */
const SIDES: Record<string, string> = {
  north: 'side:n', northern: 'side:n', south: 'side:s', southern: 'side:s', east: 'side:e', west: 'side:w', saturday: 'day:sat', sunday: 'day:sun', jv: 'jv', varsity: 'varsity',
  '1a': 'part:1a', '1b': 'part:1b', a: 'part:a', b: 'part:b', semifinal: 'stage:semi', semifinals: 'stage:semi', semi: 'stage:semi', semis: 'stage:semi',
  championship: 'kind:c', tournament: 'kind:t', maisa: 'whose:maisa', mcsa: 'whose:mcsa', neisa: 'whose:neisa', pccsc: 'whose:pccsc', saisa: 'whose:saisa', seisa: 'whose:seisa',
}

export interface Name {
  words: Map<string, number>
  sides: Set<string>
  /** How much of the name tells it from others. */
  weight: number
}

export function read(name: string, hosts: Subject['hosts']): Name {
  const sides = new Set<string>()
  let text = ` ${normalizeForMatch(name.replace(/'\d\d\s*$/, ' ').replace(/\b([a-z])\.(?=[a-z]\b)/gi, '$1')).replace(/\bmen ?s?\b/g, ' open ')} `
    .replace(/\b(?:19|20)\d\d\b/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/g, ' ')
    .replace(/\bround (\d) ?([ab])\b/g, ' $1$2 ')
    .replace(/\bsingle hand(?:ed)?\b/g, ' singlehanded ')
    .replace(/\bsemi finals?\b/g, ' semifinals ')
    // The two national titles techscore calls only by their trophies.
    .replace(/\bglen s foster\b/g, ' open singlehanded national championship ')
    .replace(/\bjanet lutz\b/g, ' women singlehanded national championship ')
  // However a host is written, it's one word, and says less than a name of its own would.
  for (const host of hosts) for (const written of host.names) text = text.replace(` ${written} `, ` @${host.slug} `)
  const words = new Map<string, number>()
  const all = text.trim().split(/\s+/).flatMap((w) => (SAME[w] ?? w).split(' '))
  for (const w of all) {
    if (SIDES[w]) sides.add(SIDES[w])
    else if (/^\d+$/.test(w)) sides.add(`number:${w}`)
    if (w.length < 2 || NOISE.has(w) || (w in SIDES && !COMMON.has(w)) || /^\d+$/.test(w)) continue
    words.set(w, w.startsWith('@') ? 0.7 : COMMON.has(w) ? 0.3 : 1)
  }
  return { words, sides, weight: [...words.values()].reduce((a, b) => a + b, 0) }
}

/** The same word, give or take a typo or an ending: "Truxtun" and "Truxton", "Mos" and "Mosbacher". */
export function alike(a: string, b: string): boolean {
  if (a === b) return true
  // SAISA isn't a typo for SEISA, and a host is a host.
  if (a.startsWith('@') || b.startsWith('@') || COMMON.has(a) || COMMON.has(b)) return false
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  if (short.length >= 3 && long.startsWith(short) && long.length - short.length <= (short.length < 4 ? 8 : 6)) return true
  if (short.length < 5) return false
  return distance(short, long) <= (short.length >= 7 ? 2 : 1)
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}

/** 0–1: how much of the two names is shared, counting words that say which regatta it is for more. */
export function nameScore(a: string, b: string, hosts: Subject['hosts'] = []): number {
  const [x, y] = [read(a, hosts), read(b, hosts)]
  const left = new Map(y.words)
  let shared = 0
  for (const [word, weight] of x.words) {
    const other = left.has(word) ? word : [...left.keys()].find((w) => alike(word, w))
    if (!other) continue
    shared += Math.min(weight, left.get(other)!)
    left.delete(other)
  }
  // The same number or side in both ("Top 9") is as good as a word.
  const same = [...x.sides].filter((s) => y.sides.has(s) && !s.startsWith('kind') && !s.startsWith('whose')).length * 0.4
  shared += same
  // One name inside the other is nearly as good as the same name, if what they share means something.
  const smaller = Math.min(x.weight, y.weight) + same
  const total = x.weight + y.weight + 2 * same
  const both = total ? (2 * shared) / total : 0
  const inside = smaller ? shared / smaller : 0
  let score = shared >= 1 ? 0.35 * both + 0.65 * inside : 0.8 * both
  score -= 0.5 * sidesApart(x.sides, y.sides)
  return Math.max(0, Math.min(1, score))
}

/** 1 for each thing the names say differently, and a little for each only one says. */
function sidesApart(a: Set<string>, b: Set<string>): number {
  let apart = 0
  const kinds = new Set([...a, ...b].map((s) => s.split(':')[0]!))
  for (const kind of kinds) {
    const [x, y] = [[...a].filter((s) => s.startsWith(kind)), [...b].filter((s) => s.startsWith(kind))]
    if (x.some((s) => y.includes(s))) continue
    apart += x.length && y.length ? 1 : kind === 'jv' ? 0.6 : kind === 'whose' ? 0.1 : 0.2
  }
  return apart
}

// ---------------------------------------------------------------- pairs

/** The most days there can be between two for someone to be asked about them, and when they have the same name. */
const NEAR = 8
const NEAR_BY_NAME = 21
/** As good as the same name. */
const SAME_NAME = 0.85

/** Days from the end of the one to the start of the other; 0 when they overlap. */
function daysBetween(a: Subject, b: Subject): number {
  const [first, second] = a.start <= b.start ? [a, b] : [b, a]
  return Math.max(0, Math.round((Date.parse(second.start) - Date.parse(first.end)) / 86_400_000))
}

const sharedHost = (a: Subject, b: Subject): boolean | null =>
  a.hosts.length && b.hosts.length ? a.hosts.some((h) => b.hosts.some((o) => o.slug === h.slug)) : null

/** One is for women and the other isn't. When neither name says so, a cell for the format or level does, which can be a slip. */
const womenDiffer = (a: Subject, b: Subject) => a.women != null && b.women != null && a.women !== b.women
const couldBe = (a: Subject, b: Subject) => a.racing === b.racing && (!womenDiffer(a, b) || (inWomensName(a.name) == null && inWomensName(b.name) == null))

/**
 * How alike two are, or null when they can't be the same. More than a day apart, they're never sure to be; if a
 * schedule's dates are doubtful, a few days can be between them, or weeks if they have the same name and host.
 */
export function compare(a: Subject, b: Subject): Match | null {
  const unsure = !!(a.unsure || b.unsure)
  const gap = daysBetween(a, b)
  if (gap > (unsure ? NEAR_BY_NAME : NEAR) || !couldBe(a, b)) return null
  const name = nameScore(a.name, b.name, [...a.hosts, ...b.hosts])
  const hosted = sharedHost(a, b)
  const near = gap <= (unsure ? 3 : 1) || (unsure && !!hosted && name >= SAME_NAME)
  // A week apart and somewhere else, a name that's a bit alike means nothing.
  if (!near && (gap > NEAR || hosted === false)) return null
  const days = !near ? 0 : a.start === b.start ? 1 : gap === 0 ? 0.8 : 0.5
  // An unknown host says nothing, so the name has to carry it.
  const against = womenDiffer(a, b) ? 0.15 : a.women === b.women ? 0 : 0.05
  const score = (hosted == null ? 0.88 * name + 0.12 * days : 0.68 * name + 0.22 * Number(hosted) + 0.1 * days) - against
  return { score, sure: near && score >= SURE && name >= 0.45, near }
}

/** The same regatta by its name, on dates too far apart for `compare`: two sheets that don't agree when it is. */
export const sameNameApart = (a: Subject, b: Subject): boolean =>
  daysBetween(a, b) > 1 && daysBetween(a, b) <= NEAR_BY_NAME && couldBe(a, b) && sharedHost(a, b) !== false && nameScore(a.name, b.name, [...a.hosts, ...b.hosts]) >= SAME_NAME

export interface Pairing<A, B> {
  a: A
  b: B
  score: number
}

/**
 * Pairs the two lists one to one. A pair counts when it's sure and clearly better than any other either of them could be in;
 * the rest that are alike come back as `possible`.
 */
export function pairUp<A, B>(as: A[], bs: B[], score: (a: A, b: B) => Match | null): { sure: Pairing<A, B>[]; possible: Pairing<A, B>[] } {
  const all = as.flatMap((a) =>
    bs.flatMap((b) => {
      const m = score(a, b)
      return m && m.score >= POSSIBLE ? [{ a, b, ...m }] : []
    }),
  )
  all.sort((x, y) => y.score - x.score)
  const usedA = new Set<A>()
  const usedB = new Set<B>()
  const sure: Pairing<A, B>[] = []
  // A rival with somewhere else to go, where this pair can't, isn't one: "SAISA Top 9" is like both the open and the women's,
  // but "SAISA Women's Top 9" can only be the women's, which leaves it the open.
  const settled = (rival: (typeof all)[number], pair: (typeof all)[number]) =>
    rival.a === pair.a
      ? all.some((o) => o.b === rival.b && o.near && !usedA.has(o.a) && o.score >= rival.score - 0.02 && o.a !== pair.a && !all.some((x) => x.a === o.a && x.b === pair.b))
      : all.some((o) => o.a === rival.a && o.near && !usedB.has(o.b) && o.score >= rival.score - 0.02 && o.b !== pair.b && !all.some((x) => x.b === o.b && x.a === pair.a))
  for (const pair of all) {
    if (!pair.sure || usedA.has(pair.a) || usedB.has(pair.b)) continue
    const rival = all.find(
      (o) => o !== pair && o.near && (o.a === pair.a ? !usedB.has(o.b) && !settled(o, pair) : o.b === pair.b && !usedA.has(o.a) && !settled(o, pair)),
    )
    if (rival && pair.score - rival.score < CLEAR) continue
    usedA.add(pair.a)
    usedB.add(pair.b)
    sure.push({ a: pair.a, b: pair.b, score: pair.score })
  }
  const possible = all.filter((p) => !usedA.has(p.a) && !usedB.has(p.b)).map(({ a, b, score }) => ({ a, b, score }))
  return { sure, possible }
}
