/**
 * Names and slugs for imported data.
 */
import { cleanName } from '../../../shared/utils/names'
import { slugify } from '../../../shared/utils/slug'

export { cleanName, splitName } from '../../../shared/utils/names'

/** "Badgers 2" -> "Badgers"; collapses stray whitespace. */
export const baseNickname = (boatName: string) => cleanName(boatName).replace(/\s*\d+$/, '')

/**
 * A team's techscore link, from the address of one of its pages ("/schools/tufts/f25/" -> "tufts"), or
 * undefined. In lowercase, since techscore has changed the case of one (HOSEI, then hosei).
 */
export const teamLinkFrom = (href: string | undefined) => href?.split('/')[2]?.toLowerCase() || undefined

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
