import type { TeamRef } from '../../../shared/types/api'

/**
 * JSON_OBJECT expression producing a TeamRef for teams aliased as `alias`.
 * `alias` is always a literal from our own SQL, never user input.
 */
export const teamRefJson = (alias: string) => `JSON_OBJECT('slug', ${alias}.slug, 'schoolName', ${alias}.school_name)`

/** mysql2 parses JSON columns, but a JSON value from a subquery can arrive as a string. */
export const parseTeamRef = (value: TeamRef | string | null): TeamRef | null =>
  value == null ? null : typeof value === 'string' ? (JSON.parse(value) as TeamRef) : value

/** Parse a JSON array of TeamRefs (JSON_ARRAYAGG), sorted by school name. */
export const parseTeamRefs = (value: TeamRef[] | string | null): TeamRef[] => {
  const list = value == null ? [] : typeof value === 'string' ? (JSON.parse(value) as TeamRef[]) : value
  return [...list].sort((a, b) => a.schoolName.localeCompare(b.schoolName))
}
