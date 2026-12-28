import type { EntrySailor, RegattaLeader, TeamRef } from '../../../shared/types/api'

/**
 * JSON_OBJECT expression producing a TeamRef for teams aliased as `alias`.
 * `alias` is always a literal from our own SQL, never user input.
 */
export const teamRefJson = (alias: string) => `JSON_OBJECT('slug', ${alias}.slug, 'schoolName', ${alias}.school_name)`

/** The same for the sailor of a singlehanded entry, joined as `alias`; null where there's none. */
export const entrySailorJson = (alias: string) =>
  `IF(${alias}.id IS NULL, NULL, JSON_OBJECT('slug', ${alias}.slug, 'name', CONCAT(${alias}.first_name, ' ', ${alias}.last_name), 'gradYear', ${alias}.grad_year))`

export const parseEntrySailor = (value: EntrySailor | string | null): EntrySailor | null =>
  typeof value === 'string' ? (JSON.parse(value) as EntrySailor) : value

/** mysql2 parses JSON columns, but a JSON value from a subquery can arrive as a string. */
export const parseTeamRef = (value: TeamRef | string | null): TeamRef | null =>
  value == null ? null : typeof value === 'string' ? (JSON.parse(value) as TeamRef) : value

/** Subquery for the teams hosting a regatta aliased as `alias`, for parseTeamRefs. */
export const hostsJson = (alias: string) =>
  `(SELECT JSON_ARRAYAGG(${teamRefJson('t')}) FROM regatta_hosts h JOIN teams t ON t.id = h.team_id WHERE h.regatta_id = ${alias}.id)`

/** Subquery for who's in first place there: the first by name of those who share it. */
export const leaderJson = (alias: string) =>
  `(SELECT JSON_OBJECT('slug', t.slug, 'schoolName', t.school_name, 'tied', COUNT(*) OVER (),
                      'sailor', IF(ls.id IS NULL, NULL, CONCAT(ls.first_name, ' ', ls.last_name)))
      FROM entry_results er JOIN entries e ON e.id = er.entry_id JOIN teams t ON t.id = e.team_id
      LEFT JOIN sailors ls ON ls.id = e.sailor_id
     WHERE er.regatta_id = ${alias}.id AND er.position = 1
     ORDER BY t.school_name LIMIT 1)`

export const parseLeader = (value: RegattaLeader | string | null): RegattaLeader | null =>
  typeof value === 'string' ? (JSON.parse(value) as RegattaLeader) : value

/** Parse a JSON array of TeamRefs (JSON_ARRAYAGG), sorted by school name. */
export const parseTeamRefs = (value: TeamRef[] | string | null): TeamRef[] => {
  const list = value == null ? [] : typeof value === 'string' ? (JSON.parse(value) as TeamRef[]) : value
  return [...list].sort((a, b) => a.schoolName.localeCompare(b.schoolName))
}
