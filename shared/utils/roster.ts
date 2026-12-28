/**
 * Season rosters: who has probably left the team, and which sailor a name someone typed is. The review step on a
 * team's Manage tab shows what comes out of here, and the server goes by the same rules when it saves.
 */
import { nameKey } from './duplicates'
import { academicYear } from './format'

/** The class that graduates at the end of a season's academic year: 2027 for both f26 and s27. */
export const seniorYear = (season: string) => academicYear(season) + 1

/** Long enough that a freshman back then has graduated. */
const COLLEGE_YEARS = 4

export interface Career {
  gradYear: number | null
  /** The latest season they were on a roster. */
  lastSeason: string | null
}

/**
 * Whether someone has probably left by a season. Their class year says so, unless they have been on a roster in the
 * same academic year: fifth-years sail on after it. Without a class year it goes by how long ago they last sailed.
 */
export function hasLeft({ gradYear, lastSeason }: Career, season: string): boolean {
  const year = academicYear(season)
  if (lastSeason && academicYear(lastSeason) >= year) return false
  if (gradYear) return gradYear < seniorYear(season)
  return !!lastSeason && year - academicYear(lastSeason) >= COLLEGE_YEARS
}

export interface TypedPerson {
  firstName: string
  lastName: string
  gradYear: number | null
}

export interface KnownSailor extends TypedPerson, Career {
  /** This is their team now. */
  here: boolean
}

/** A class year can be off by one between two lists, and moves with a gap year or an extra one. */
const yearsApart = (a: number | null, b: number | null) => (a && b ? Math.abs(a - b) : 0)

/** Two first names one person could go by: "Matt" and "Matthew", or "Charlie" and "Charles". */
const alike = (a: string, b: string) => !!a && !!b && a[0] === b[0]

/**
 * How sure it is that a typed name is a sailor: `same` goes without saying, `maybe` is for someone to look at, and
 * null isn't them. A namesake at another school is only ever a maybe: they may have transferred, and they may not.
 */
export function likeness(person: TypedPerson, sailor: KnownSailor, season: string): 'same' | 'maybe' | null {
  const apart = yearsApart(person.gradYear, sailor.gradYear)
  const sameName = nameKey(`${person.firstName} ${person.lastName}`) === nameKey(`${sailor.firstName} ${sailor.lastName}`)
  if (!sailor.here) return sameName && apart <= 1 && !longGone(sailor, season) ? 'maybe' : null
  if (sameName) {
    if (apart > COLLEGE_YEARS) return null
    return apart <= 1 && (person.gradYear || !hasLeft(sailor, season)) ? 'same' : 'maybe'
  }
  const [last, first] = [nameKey(person.lastName), nameKey(person.firstName)]
  return last && last === nameKey(sailor.lastName) && alike(first, nameKey(sailor.firstName)) && apart <= 1 && !hasLeft(sailor, season) ? 'maybe' : null
}

/** Out of college for more than an extra year or two, so not someone who has transferred. */
const longGone = ({ gradYear, lastSeason }: Career, season: string) =>
  gradYear ? gradYear < seniorYear(season) - 2 : !lastSeason || academicYear(season) - academicYear(lastSeason) >= COLLEGE_YEARS

/** Two records with a name in common that a team would call one person: how the sync knows a sailor a manager added. */
export const samePerson = (a: { name: string; gradYear: number | null }, b: { name: string; gradYear: number | null }) =>
  !!nameKey(a.name) && nameKey(a.name) === nameKey(b.name) && yearsApart(a.gradYear, b.gradYear) <= 1
