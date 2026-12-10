/** One line of an entry's record of participation in one division: who sailed which races, in which role. */
export interface RpLineInput {
  sailorId: number
  role: 'skipper' | 'crew'
  races: number[]
}

export interface RpContext {
  /** Race numbers that exist in this division. */
  raceNumbers: number[]
  /** Crews per boat (boat_classes.crew_count). 0 means singlehanded. */
  crewCount: number
  /** Sailors allowed on this entry (the team's roster for the season), by id, with display names. */
  roster: Map<number, string>
}

/**
 * Check one division of one entry's RP: sailors from the roster, races that exist,
 * at most one skipper and `crewCount` crews in each race, and nobody in the boat twice in a race.
 */
export function validateRp(lines: RpLineInput[], ctx: RpContext): string[] {
  const errors: string[] = []
  const existing = new Set(ctx.raceNumbers)
  const name = (id: number) => ctx.roster.get(id) ?? `Sailor ${id}`
  const skippers = new Map<number, number[]>()
  const crews = new Map<number, number[]>()
  const inRace = new Map<string, string>()

  for (const line of lines) {
    if (!ctx.roster.has(line.sailorId)) {
      errors.push(`${name(line.sailorId)} is not on the team's roster this season.`)
      continue
    }
    if (line.role === 'crew' && ctx.crewCount === 0) {
      errors.push('This boat class has no crew.')
      continue
    }
    if (!line.races.length) errors.push(`Choose the races ${name(line.sailorId)} sailed.`)
    const missing = line.races.filter((n) => !existing.has(n))
    if (missing.length) errors.push(`Race ${missing.join(', ')} has not been sailed in this division.`)

    for (const n of line.races) {
      if (!existing.has(n)) continue
      const key = `${n}:${line.sailorId}`
      const prior = inRace.get(key)
      if (prior) {
        errors.push(
          prior === line.role
            ? `${name(line.sailorId)} is listed twice as ${line.role} in race ${n}.`
            : `${name(line.sailorId)} is both skipper and crew in race ${n}.`,
        )
        continue
      }
      inRace.set(key, line.role)
      const byRace = line.role === 'skipper' ? skippers : crews
      byRace.set(n, [...(byRace.get(n) ?? []), line.sailorId])
    }
  }

  for (const [n, ids] of [...skippers].sort((a, b) => a[0] - b[0])) {
    if (ids.length > 1) errors.push(`Race ${n} has ${ids.length} skippers: ${ids.map(name).join(', ')}.`)
  }
  for (const [n, ids] of [...crews].sort((a, b) => a[0] - b[0])) {
    if (ids.length > ctx.crewCount) {
      errors.push(`Race ${n} has ${ids.length} crews; the boat takes ${ctx.crewCount}.`)
    }
  }
  return errors
}

/**
 * Parse a race list as a scorer types it: "1-4, 7, 9-10". Returns sorted unique numbers,
 * or null if the text isn't a race list.
 */
export function parseRaceList(text: string): number[] | null {
  const out = new Set<number>()
  const parts = text.split(/[\s,]+/).filter(Boolean)
  for (const part of parts) {
    const m = /^(\d+)(?:[-–](\d+))?$/.exec(part)
    if (!m) return null
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    if (a < 1 || b < a || b - a > 200) return null
    for (let n = a; n <= b; n++) out.add(n)
  }
  return [...out].sort((x, y) => x - y)
}
