/**
 * Following without an account: the list a browser keeps, as text in its local storage. It holds the sailors'
 * slugs, and how tall their list was on the home page, to leave room for it until it has loaded.
 */
import { KEPT_FOLLOWS_MAX } from '../validation/constants'

export const KEPT_FOLLOWS_KEY = 'following'

export interface KeptFollows {
  sailors: string[]
  height?: number
}

/** What's in storage, or nobody if it's missing or isn't what we wrote. */
export function parseKeptFollows(stored: string | null): KeptFollows {
  try {
    const { sailors, height } = JSON.parse(stored ?? '') as Partial<KeptFollows>
    if (!Array.isArray(sailors)) return { sailors: [] }
    const slugs = sailors.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 96)
    return { sailors: [...new Set(slugs)].slice(0, KEPT_FOLLOWS_MAX), ...(typeof height === 'number' && height > 0 ? { height } : {}) }
  } catch {
    return { sailors: [] }
  }
}

/** The list with a sailor added or taken off, or null if it's full. */
export function withFollow(sailors: string[], slug: string, on: boolean): string[] | null {
  const others = sailors.filter((s) => s !== slug)
  if (!on) return others
  if (sailors.includes(slug)) return sailors
  return others.length < KEPT_FOLLOWS_MAX ? [...others, slug] : null
}

/**
 * The list with the slugs its sailors have `now` (see ForKept in types/api.ts): someone merged into another
 * becomes the one kept, and nobody is there twice. Sailors the site wasn't asked about stay as they are.
 */
export const correctFollows = (sailors: string[], now: Record<string, string | null>): string[] => [
  ...new Set(sailors.flatMap((s) => (s in now ? (now[s] ?? []) : s))),
]

/**
 * Run in the page's head on the home page, before anything is drawn: `data-follows` on <html> makes room for the
 * list (the `follows` variant in main.css), which the server couldn't know was needed.
 */
export const KEPT_FOLLOWS_SCRIPT = `try{var f=JSON.parse(localStorage.getItem('${KEPT_FOLLOWS_KEY}')),h=document.documentElement;if(f.sailors.length){h.dataset.follows='';if(f.height>0)h.style.setProperty('--follows-height',Number(f.height)+'px')}}catch(e){}`
