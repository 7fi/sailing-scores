import { compareSails, type SailColors } from '../scoring/rotation'
import { raceRanges } from './format'

/** The colors to choose from, for sails in a rotation and for sets of boats in team racing. */
export const SAIL_COLORS = {
  Red: '#dc2626',
  Blue: '#2563eb',
  'Light blue': '#7dd3fc',
  Green: '#16a34a',
  Yellow: '#facc15',
  Orange: '#f97316',
  Purple: '#7c3aed',
  Pink: '#ec4899',
  White: '#ffffff',
  Gray: '#9ca3af',
  Black: '#111827',
}

const isNumber = (sail: string) => /^\d+$/.test(sail)

/**
 * The sails someone typed, out of the ones there are: "1-3, 7", or all of them when it's empty or "*".
 * Null if none of the boats has one of them.
 */
export function typedSails(text: string, sails: string[]): string[] | null {
  const parts = text.toUpperCase().split(/[\s,]+/).filter(Boolean)
  if (!parts.length || (parts.length === 1 && parts[0] === '*')) return [...sails]
  const out = new Set<string>()
  for (const part of parts) {
    // A sail can have a dash in its name, so that goes first.
    const range = /^(\d+)[-–](\d+)$/.exec(part)
    const found = sails.includes(part) ? [part] : range ? sails.filter((s) => isNumber(s) && Number(s) >= Number(range[1]) && Number(s) <= Number(range[2])) : []
    if (!found.length) return null
    for (const s of found) out.add(s)
  }
  return [...out]
}

/** "1–3, 7, A4", to read or to type. */
export function sailRanges(sails: string[]): string {
  const plain = sails.filter((s) => isNumber(s) && String(Number(s)) === s)
  const others = sails.filter((s) => !plain.includes(s)).sort(compareSails)
  return [raceRanges(plain.map(Number)), ...others].filter(Boolean).join(', ')
}

/** Sails of one color together, the lowest sails first: what the rotation editor lists. */
export function sailsByColor(colors: SailColors): { sails: string; color: string }[] {
  const sails = Object.keys(colors).sort(compareSails)
  return [...Map.groupBy(sails, (s) => colors[s]!)].map(([color, same]) => ({ sails: sailRanges(same), color }))
}

/** The sails to suggest for one more color: as many as the last one has, from the ones left over. Hosts mostly have three of each. */
export function nextSails(sails: string[], taken: Set<string>, count: number): string {
  return sailRanges(sails.filter((s) => !taken.has(s)).sort(compareSails).slice(0, count || 3))
}
