import type { Division, FinishCode } from '../../../shared/scoring'
import { query } from '../../utils/db'
import type { RegattaStatus, SailorPartner, SailorResult, SailorVenue, TeamRef } from '../../../shared/types/api'
import { outcomeFor } from '../../../shared/utils/teamRacing'
import { parseTeamRef, teamRefJson } from './teamRef'

/** SQL: the division a race `ra` of regatta `r` was in, where that says which boat it was. */
const BOAT_DIVISION = "IF(r.scoring = 'team' OR r.division_count = 1, NULL, ra.division)"

/**
 * Every boat a sailor sailed in, newest first: one row per regatta, division and role,
 * joined to the division and overall placement of that entry. A team racing regatta is one row per
 * role, with the team's record in the races they sailed.
 */
export async function sailorResults(sailorId: number, limit?: number): Promise<SailorResult[]> {
  const rows = await query<{
    entry_id: number
    regatta_slug: string
    season_slug: string
    regatta_name: string
    start_date: string
    status: RegattaStatus
    entry_count: number
    singlehanded: 0 | 1
    entry_name: string
    team: TeamRef | string
    boat_division: Division | null
    role: 'skipper' | 'crew'
    division_position: number | null
    overall_position: number | null
    team_racing: 0 | 1
    wins: number | null
    losses: number | null
    ties: number | null
  }>(
    `SELECT e.id AS entry_id, ANY_VALUE(r.slug) AS regatta_slug, ANY_VALUE(s.slug) AS season_slug, ANY_VALUE(r.name) AS regatta_name,
            ANY_VALUE(r.start_date) AS start_date, ANY_VALUE(r.status) AS status, ANY_VALUE(r.entry_count) AS entry_count,
            ANY_VALUE(r.singlehanded) AS singlehanded,
            ANY_VALUE(e.name) AS entry_name, ANY_VALUE(${teamRefJson('t')}) AS team,
            ${BOAT_DIVISION} AS boat_division, rp.role,
            ANY_VALUE(IF(r.division_count > 1, edr.position, NULL)) AS division_position, ANY_VALUE(er.position) AS overall_position,
            ANY_VALUE(r.scoring) = 'team' AS team_racing,
            SUM(rd.counted AND tr.result = IF(tr.entry1_id = e.id, 'team1', 'team2')) AS wins,
            SUM(rd.counted AND tr.result = IF(tr.entry1_id = e.id, 'team2', 'team1')) AS losses,
            SUM(rd.counted AND tr.result = 'tie') AS ties
       FROM rp_entries rp
       JOIN races ra ON ra.id = rp.race_id
       JOIN entries e ON e.id = rp.entry_id
       JOIN teams t ON t.id = e.team_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN seasons s ON s.id = r.season_id
       LEFT JOIN entry_division_results edr ON edr.entry_id = e.id AND edr.division = ra.division
       LEFT JOIN entry_results er ON er.entry_id = e.id
       LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ra.number
       LEFT JOIN team_rounds rd ON rd.id = tr.round_id
      WHERE rp.sailor_id = ?
      GROUP BY e.id, boat_division, rp.role
      ORDER BY start_date DESC, regatta_name, boat_division, rp.role
      ${limit ? 'LIMIT ?' : ''}`,
    limit ? [sailorId, limit] : [sailorId],
  )
  const races = Map.groupBy(await racesOf(sailorId, [...new Set(rows.map((r) => r.entry_id))]), boatKey)
  return rows.map((r) => ({
    regatta: {
      slug: r.regatta_slug,
      season: r.season_slug,
      name: r.regatta_name,
      startDate: r.start_date,
      status: r.status,
      entryCount: r.entry_count,
      singlehanded: !!r.singlehanded,
    },
    entryName: r.entry_name,
    team: parseTeamRef(r.team)!,
    division: r.boat_division,
    role: r.role,
    ...(r.team_racing ? { record: { wins: r.wins ?? 0, losses: r.losses ?? 0, ties: r.ties ?? 0 } } : {}),
    ...racesAndLineups(races.get(boatKey(r)) ?? []),
    divisionPosition: r.division_position,
    overallPosition: r.overall_position,
  }))
}

interface SailedRace {
  entry_id: number
  boat_division: Division | null
  role: 'skipper' | 'crew'
  number: number
  points: number | null
  code: FinishCode | null
  partner_slug: string | null
  partner: string | null
  partner_year: number | null
  partner_role: 'skipper' | 'crew' | null
  /** The rest is for team races. */
  round: string | null
  counted: 0 | 1 | null
  entry1_id: number | null
  entry2_id: number | null
  result: 'team1' | 'team2' | 'tie' | null
  places: string | null
  opponent: TeamRef | string
  opponent_entry: string | null
}
const boatKey = (r: Pick<SailedRace, 'entry_id' | 'boat_division' | 'role'>) => `${r.entry_id} ${r.boat_division} ${r.role}`

/** Every race a sailor sailed for these entries, in order, with a row for each person who was in the boat with them. */
async function racesOf(sailorId: number, entryIds: number[]): Promise<SailedRace[]> {
  if (!entryIds.length) return []
  return query<SailedRace>(
    `SELECT rp.entry_id, ${BOAT_DIVISION} AS boat_division, rp.role, ra.number, f.points, f.code,
            p.slug AS partner_slug, CONCAT(p.first_name, ' ', p.last_name) AS partner, p.grad_year AS partner_year, other.role AS partner_role,
            rd.name AS round, rd.counted, tr.entry1_id, tr.entry2_id, tr.result,
            IF(tr.entry1_id = rp.entry_id, tr.places1, tr.places2) AS places, ${teamRefJson('ot')} AS opponent, oe.name AS opponent_entry
       FROM rp_entries rp
       JOIN races ra ON ra.id = rp.race_id
       JOIN regattas r ON r.id = ra.regatta_id
       LEFT JOIN finishes f ON f.race_id = rp.race_id AND f.entry_id = rp.entry_id
       LEFT JOIN rp_entries other ON other.race_id = rp.race_id AND other.entry_id = rp.entry_id AND other.sailor_id <> rp.sailor_id
       LEFT JOIN sailors p ON p.id = other.sailor_id
       LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ra.number
       LEFT JOIN team_rounds rd ON rd.id = tr.round_id
       LEFT JOIN entries oe ON oe.id = IF(tr.entry1_id = rp.entry_id, tr.entry2_id, tr.entry1_id)
       LEFT JOIN teams ot ON ot.id = oe.team_id
      WHERE rp.sailor_id = ? AND rp.entry_id IN (?)
      ORDER BY ra.number, other.role, partner`,
    [sailorId, entryIds],
  )
}

/** One boat's races, and the same ones by who was in it. */
function racesAndLineups(rows: SailedRace[]): Pick<SailorResult, 'races' | 'lineups' | 'teamRaces'> {
  const races = [...Map.groupBy(rows, (r) => r.number).values()].map((aboard) => ({
    ...aboard[0]!,
    partners: aboard.flatMap((r) =>
      r.partner_slug ? [{ slug: r.partner_slug, name: r.partner!, gradYear: r.partner_year, role: r.partner_role!, own: false }] : [],
    ),
  }))
  const together = Map.groupBy(races, (r) => r.partners.map((p) => p.slug).join(' '))
  const teamRaces = races.flatMap((r) =>
    r.round == null
      ? []
      : {
          number: r.number,
          round: r.round,
          counted: !!r.counted,
          opponent: { team: parseTeamRef(r.opponent)!, entryName: r.opponent_entry! },
          result: outcomeFor({ entryIds: [r.entry1_id!, r.entry2_id!], result: r.result }, r.entry_id),
          places: r.places,
          aboard: true,
        },
  )
  return {
    races: races.map((r) => ({ number: r.number, points: r.points, code: r.code })),
    lineups: [...together.values()].map((same) => ({ sailors: same[0]!.partners, races: same.map((r) => r.number) })),
    ...(teamRaces.length ? { teamRaces } : {}),
  }
}

/** Everywhere a sailor has raced, most races first. Regattas without a venue are left out. */
export const sailorVenues = (sailorId: number) =>
  query<SailorVenue>(
    `SELECT v.slug, v.name, COUNT(DISTINCT r.id) AS regattas, COUNT(DISTINCT rp.race_id) AS races
       FROM rp_entries rp
       JOIN entries e ON e.id = rp.entry_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN venues v ON v.id = r.venue_id
      WHERE rp.sailor_id = ?
      GROUP BY v.id
      ORDER BY races DESC, regattas DESC, v.name`,
    [sailorId],
  )

/** Everyone a sailor has shared a boat with, most races first. */
export async function sailorPartners(sailorId: number): Promise<SailorPartner[]> {
  const rows = await query<{ slug: string; name: string; roles: string; races: number }>(
    `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, GROUP_CONCAT(DISTINCT other.role ORDER BY other.role) AS roles,
            COUNT(DISTINCT rp.race_id) AS races
       FROM rp_entries rp
       JOIN rp_entries other ON other.race_id = rp.race_id AND other.entry_id = rp.entry_id AND other.sailor_id <> rp.sailor_id
       JOIN sailors s ON s.id = other.sailor_id
      WHERE rp.sailor_id = ?
      GROUP BY s.id
      ORDER BY races DESC, name`,
    [sailorId],
  )
  return rows.map((r) => ({ ...r, roles: r.roles.split(',') as SailorPartner['roles'] }))
}
