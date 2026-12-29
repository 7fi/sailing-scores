import type { SailorResult } from '../types/api'
import { normalizeForMatch } from './match'

/** What a search for one of a sailor's regattas found it by, besides its name, which the list shows anyway. */
export interface FoundBy {
  venue: string | null
  partners: string[]
}

/**
 * Whether a regatta is one someone means by `text`: every word is in its name, its venue or the name of someone the
 * sailor sailed with there. Null if it isn't. `boats` are the sailor's results at that regatta.
 */
export function findRegatta(boats: Pick<SailorResult, 'regatta' | 'lineups'>[], text: string): FoundBy | null {
  const words = normalizeForMatch(text).split(' ').filter(Boolean)
  const { name, venue } = boats[0]!.regatta
  if (!words.length) return { venue: null, partners: [] }
  const partners = [...new Set(boats.flatMap((b) => b.lineups.flatMap((l) => l.sailors.map((s) => s.name))))]
  const has = (field: string | null, word: string) => !!field && normalizeForMatch(field).includes(word)
  const fields = [name, venue, ...partners]
  if (!words.every((w) => fields.some((f) => has(f, w)))) return null
  // With all the words in one place ("Charles River"), a partner called Charles has nothing to do with it.
  const whole = fields.some((f) => words.every((w) => has(f, w)))
  const by = (field: string | null) => (whole ? words.every((w) => has(field, w)) : words.some((w) => has(field, w)))
  return { venue: by(venue) ? venue : null, partners: partners.filter(by) }
}
