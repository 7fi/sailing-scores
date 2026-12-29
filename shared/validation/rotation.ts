import type { RotationInput } from './schemas'
import { canHaveTwoFleets } from '../scoring/rotation'
import type { Division } from '../scoring/types'

export interface RotationContext {
  entryIds: number[]
  divisions: Division[]
  combined: boolean
}

/** Problems with a rotation before saving, as sentences. */
export function validateRotation(input: RotationInput, ctx: RotationContext): string[] {
  const errors: string[] = []
  const entries = new Set(ctx.entryIds)
  const seen = new Set<string>()
  const bySail = new Map<string, Division[]>()
  for (const s of input.sails) {
    if (!entries.has(s.entryId)) {
      errors.push('A sail is for a team that is not in this regatta.')
      continue
    }
    if (!ctx.divisions.includes(s.division)) {
      errors.push(`Division ${s.division} is not part of this regatta.`)
      continue
    }
    const key = `${s.division}:${s.entryId}`
    if (seen.has(key)) errors.push(`A team has two sails in division ${s.division}.`)
    seen.add(key)
    const sail = s.sail.toUpperCase()
    bySail.set(sail, [...(bySail.get(sail) ?? []), s.division])
  }
  if (seen.size < entries.size * ctx.divisions.length) errors.push('Give every team a sail in every division.')
  for (const [sail, divisions] of bySail) {
    const repeated = divisions.find((d, i) => divisions.indexOf(d) !== i)
    if (repeated) errors.push(`Sail ${sail} is used twice in division ${repeated}.`)
    else if (ctx.combined && divisions.length > 1) {
      errors.push(`Sail ${sail} is in ${divisions.join(' and ')}. Divisions sail together in combined scoring, so they need different sails.`)
    }
  }
  if (input.style === 'swap' && entries.size % 2) {
    errors.push(`Direct swap needs an even number of teams (there are ${entries.size}).`)
  }
  if (input.twoFleets) {
    const [a, b] = input.twoFleets.names.map((n) => n.trim().toLowerCase())
    if (!canHaveTwoFleets(ctx.divisions.length, ctx.combined)) errors.push('Two fleets need two divisions that race apart.')
    if (a === b) errors.push('Give the two fleets different names.')
  }
  return [...new Set(errors)]
}
