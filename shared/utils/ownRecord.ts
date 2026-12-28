/**
 * Which sailors' records could be someone's own, going by the name on their account. It only suggests: they choose,
 * and a manager of the team decides. What rosters go by is in roster.ts, where a manager knows who the people are.
 */
import { nameKey } from './duplicates'
import { seasonOrder } from './format'
import { normalizeForMatch } from './match'
import { splitName } from './names'
import { hasLeft, type Career } from './roster'

export interface OwnRecord extends Career {
  firstName: string
  lastName: string
}

/** Short forms that don't start like the name they're short for. */
const SHORT_FOR: Record<string, string> = {
  abby: 'abigail', andy: 'andrew', annie: 'anne anna', becca: 'rebecca', becky: 'rebecca', bella: 'isabella', beth: 'elizabeth', betsy: 'elizabeth',
  bill: 'william', billy: 'william', bob: 'robert', bobby: 'robert', cate: 'catherine', charlie: 'charles charlotte', charley: 'charles charlotte',
  chuck: 'charles', dick: 'richard', drew: 'andrew', eli: 'elijah elias', ellie: 'eleanor elizabeth', emmy: 'emily emma', gabby: 'gabrielle gabriela',
  gus: 'august augustus', hank: 'henry', harry: 'henry harrison', izzy: 'isabel isabella isabelle', jack: 'john jackson', jake: 'jacob', jamie: 'james',
  jim: 'james', jimmy: 'james', joe: 'joseph', joey: 'joseph', johnny: 'john', kate: 'katherine kathryn catherine kaitlyn', katie: 'katherine kathryn catherine kaitlyn kathleen',
  lexi: 'alexandra alexis', libby: 'elizabeth', liv: 'olivia', liz: 'elizabeth', lizzie: 'elizabeth', lucy: 'lucille lucia', maddie: 'madeleine madeline madison',
  maggie: 'margaret', meg: 'margaret megan', mia: 'maria amelia', mike: 'michael', molly: 'mary', nate: 'nathan nathaniel', ned: 'edward', nell: 'eleanor',
  nick: 'nicholas nicolas', nora: 'eleanor', patty: 'patricia', peggy: 'margaret', penny: 'penelope', polly: 'mary', rob: 'robert', sally: 'sarah',
  sandy: 'alexander alexandra', sasha: 'alexander alexandra', steph: 'stephanie', steve: 'steven stephen', steven: 'stephen', ted: 'theodore edward', teddy: 'theodore edward',
  theo: 'theodore', tony: 'anthony', will: 'william', xander: 'alexander', zach: 'zachary zachariah', zack: 'zachary',
}
const longForms = (name: string) => [name, ...(SHORT_FOR[name]?.split(' ') ?? [])]

/** Two first names one person goes by, "Matt" and "Matthew" or "Kate" and "Katherine", whatever middle names come after them. */
function sameFirst(a: string, b: string): 'same' | 'short' | null {
  const [x, y] = [normalizeForMatch(a), normalizeForMatch(b)]
  const [first, other] = [x.split(' ')[0]!, y.split(' ')[0]!]
  if (!first || !other) return null
  if (first === other || nameKey(x) === nameKey(y)) return 'same'
  // "Matt" is how "Matthew" starts, and "Sammy" and "Samuel" start alike.
  const short = first.length < other.length ? first : other
  const alike = first.slice(0, 3) === other.slice(0, 3)
  if (short.length >= 3 && alike && (first.startsWith(other) || other.startsWith(first) || /(y|ie|e)$/.test(short))) return 'short'
  return longForms(first).some((n) => longForms(other).includes(n)) ? 'short' : null
}

/** One last name, or one of the two in a double one: "Garcia Lopez" is "Garcia" on some lists and "Lopez" on others. */
function sameLast(a: string, b: string): boolean {
  const [x, y] = [normalizeForMatch(a).split(' '), normalizeForMatch(b).split(' ')]
  return nameKey(a) === nameKey(b) || x.some((w) => w.length > 2 && y.includes(w))
}

/**
 * The records that could be theirs, likeliest first: those who could still be in college, the same name before a short
 * form of it, then who sailed last. Someone who has left college is only suggested for exactly the same name.
 */
export function ownRecords<T extends OwnRecord>(accountName: string, records: T[], season: string, limit = 6): T[] {
  // Where a middle name ends and a double last name begins is anyone's guess, so both ways count.
  const { first, last } = splitName(accountName)
  const [firstWord, ...rest] = accountName.trim().split(/\s+/)
  if (!last) return []
  const found = records.flatMap((record) => {
    if (!sameLast(last, record.lastName) && !sameLast(rest.join(' '), record.lastName)) return []
    const how = sameFirst(first, record.firstName) ?? sameFirst(firstWord!, record.firstName)
    const whole = nameKey(accountName) === nameKey(`${record.firstName} ${record.lastName}`)
    const left = hasLeft(record, season)
    if (!how || (left && !whole)) return []
    return [{ record, rank: (left ? 3 : 0) + (whole ? 0 : how === 'same' ? 1 : 2), sailed: record.lastSeason ? seasonOrder(record.lastSeason) : 0 }]
  })
  return found
    .sort((a, b) => a.rank - b.rank || b.sailed - a.sailed)
    .slice(0, limit)
    .map((f) => f.record)
}
