/**
 * Names and slugs for imported data.
 */
import { slugify } from '../../../shared/utils/slug'

/** "Badgers 2" -> "Badgers"; collapses stray whitespace. */
export const baseNickname = (boatName: string) => cleanName(boatName).replace(/\s*\d+$/, '')

export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * A team's techscore link, from the address of one of its pages ("/schools/tufts/f25/" -> "tufts"), or
 * undefined. In lowercase, since techscore has changed the case of one (HOSEI, then hosei).
 */
export const teamLinkFrom = (href: string | undefined) => href?.split('/')[2]?.toLowerCase() || undefined

/** Split "Mary Kate Smith" into first "Mary Kate", last "Smith". */
export function splitName(full: string): { first: string; last: string } {
  const parts = cleanName(full).split(' ')
  if (parts.length === 1) return { first: parts[0]!, last: '' }
  // Keep suffixes with the last name: "John Smith Jr." -> last "Smith Jr."
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts.at(-1)!) && parts.length > 2 ? 2 : 1
  return { first: parts.slice(0, -suffix).join(' '), last: parts.slice(-suffix).join(' ') }
}

/** A slugger that never hands out a slug twice (case-insensitively, like MySQL's collation). */
export function slugRegistry() {
  const taken = new Set<string>()
  return (text: string) => {
    const base = (slugify(text) || 'unnamed').slice(0, 88).replace(/-+$/, '')
    let slug = base
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
    taken.add(slug)
    return slug
  }
}
