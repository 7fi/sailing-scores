import type { Division, FinishCode } from '../../../shared/scoring'
import { query, queryOne } from '../../utils/db'
import type { EntrySailor, FullScores, RegattaLeader, RegattaStatus, RegattaSummary, RegattaType, RpRow, ScoredSoFar, Scoring, StandingRow, TeamRacing, TeamRef } from '../../../shared/types/api'
import { racesSailed } from '../../../shared/utils/liveChanges'
import { placeOf } from './sailorStats'
import { teamRacing } from './teamRacing'
import { entrySailorJson, hostsJson, leaderJson, parseEntrySailor, parseLeader, parseTeamRefs } from './teamRef'

interface SummaryRow {
  id: number
  slug: string
  season_slug: string
  name: string
  start_date: string
  end_date: string
  status: RegattaStatus
  type: RegattaType
  scoring: Scoring
  participant: 'coed' | 'women'
  division_count: number
  singlehanded: 0 | 1
  entry_count: number
  scheduled_count: number
  races_counted: number
  hidden: 0 | 1
  venue_slug: string | null
  venue_latitude: number | null
  venue_longitude: number | null
  venue_name: string | null
  boat_class: string | null
  hosts: TeamRef[] | string | null
  leader: RegattaLeader | string | null
}

/** Shared SELECT for regatta lists. Callers append a fixed WHERE/ORDER clause; values go in params. Lists leave out hidden ones. */
const SUMMARY_SELECT = `
  SELECT r.id, r.slug, s.slug AS season_slug, r.name, r.start_date, r.end_date, r.status, r.type,
         r.scoring, r.participant, r.division_count, r.singlehanded, r.entry_count, r.races_counted, r.hidden_at IS NOT NULL AS hidden,
         IF(r.status = 'scheduled', (SELECT COUNT(*) FROM regatta_schedule_teams st WHERE st.regatta_id = r.id AND st.status = 'scheduled'), 0) AS scheduled_count,
         v.slug AS venue_slug, v.name AS venue_name, v.latitude AS venue_latitude, v.longitude AS venue_longitude, b.name AS boat_class,
         ${hostsJson('r')} AS hosts, ${leaderJson('r')} AS leader
    FROM regattas r
    JOIN seasons s ON s.id = r.season_id
    LEFT JOIN venues v ON v.id = r.venue_id
    LEFT JOIN boat_classes b ON b.id = r.boat_class_id`

export function toSummary(row: SummaryRow): RegattaSummary {
  return {
    id: row.id,
    slug: row.slug,
    season: row.season_slug,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    type: row.type,
    scoring: row.scoring,
    participant: row.participant,
    divisionCount: row.division_count,
    singlehanded: !!row.singlehanded,
    entryCount: row.entry_count,
    scheduledCount: row.scheduled_count,
    racesCounted: row.races_counted,
    hidden: !!row.hidden,
    venue: row.venue_slug
      ? { slug: row.venue_slug, name: row.venue_name!, latitude: row.venue_latitude, longitude: row.venue_longitude }
      : null,
    boatClass: row.boat_class,
    hosts: parseTeamRefs(row.hosts),
    leader: parseLeader(row.leader),
  }
}

/** The home page: one season's regattas, split into in progress, finished and upcoming. */
const STATUS_ORDER = "FIELD(r.status, 'in_progress', 'final', 'scheduled')"

/**
 * Regattas sailed in [start, end] (any overlap), for one home-page week. With `includeLive`,
 * regattas still in progress are included wherever their dates fall.
 */
export async function regattasInWeek(start: string, end: string, includeLive: boolean): Promise<RegattaSummary[]> {
  const rows = await query<SummaryRow>(
    `${SUMMARY_SELECT}
      WHERE r.hidden_at IS NULL AND ((r.start_date <= ? AND r.end_date >= ?) OR (? AND r.status = 'in_progress'))
      ORDER BY ${STATUS_ORDER}, r.start_date, r.name`,
    [end, start, includeLive],
  )
  return rows.map(toSummary)
}

/** Site-wide totals for the home page's description. */
export async function siteTotals() {
  const row = await queryOne<{ regattas: number; teams: number; sailors: number; since: number | null }>(
    `SELECT (SELECT COUNT(*) FROM regattas WHERE status <> 'scheduled') AS regattas, (SELECT COUNT(*) FROM teams) AS teams,
            (SELECT COUNT(*) FROM sailors) AS sailors, (SELECT YEAR(MIN(start_date)) FROM regattas) AS since`,
  )
  return row!
}

/** Start date of the latest regatta that has been sailed and started before `date`, if any. */
export async function lastRegattaStartBefore(date: string): Promise<string | null> {
  const row = await queryOne<{ start: string | null }>(
    "SELECT DATE_FORMAT(MAX(start_date), '%Y-%m-%d') AS start FROM regattas WHERE start_date < ? AND status <> 'scheduled'",
    [date],
  )
  return row?.start ?? null
}

/** Start date of the first regatta that starts after `date`, if any. */
export async function nextRegattaStartAfter(date: string): Promise<string | null> {
  const row = await queryOne<{ start: string | null }>(
    "SELECT DATE_FORMAT(MIN(start_date), '%Y-%m-%d') AS start FROM regattas WHERE start_date > ? AND hidden_at IS NULL",
    [date],
  )
  return row?.start ?? null
}

export async function regattasInSeason(seasonId: number) {
  const rows = await query<SummaryRow>(`${SUMMARY_SELECT} WHERE r.season_id = ? AND r.hidden_at IS NULL ORDER BY r.start_date DESC, r.name`, [
    seasonId,
  ])
  return rows.map(toSummary)
}

/** The latest regattas at a venue, newest first, and the coming ones, soonest first. */
export async function regattasAtVenue(venueId: number, limit = 50) {
  const [past, coming] = await Promise.all([
    query<SummaryRow>(`${SUMMARY_SELECT} WHERE r.venue_id = ? AND r.status <> 'scheduled' ORDER BY r.start_date DESC LIMIT ?`, [venueId, limit]),
    query<SummaryRow>(
      `${SUMMARY_SELECT} WHERE r.venue_id = ? AND r.status = 'scheduled' AND r.hidden_at IS NULL ORDER BY r.start_date, r.name LIMIT ?`,
      [venueId, limit],
    ),
  ])
  return { regattas: past.map(toSummary), coming: coming.map(toSummary) }
}

export async function findRegatta(seasonSlug: string, slug: string) {
  const row = await queryOne<SummaryRow>(`${SUMMARY_SELECT} WHERE s.slug = ? AND r.slug = ?`, [seasonSlug, slug])
  return row ? toSummary(row) : undefined
}

/** The season a regatta is in, by id. */
export async function seasonIdOf(regattaId: number): Promise<number> {
  return (await queryOne<{ season_id: number }>('SELECT season_id FROM regattas WHERE id = ?', [regattaId]))!.season_id
}

// ---------------------------------------------------------------- standings

export async function standings(regattaId: number): Promise<StandingRow[]> {
  const entries = await query<
    {
      id: number
      name: string
      team_slug: string
      school_name: string
      singlehanded: 0 | 1
      sailor: EntrySailor | string | null
      position: number | null
      points: number | null
      wins: number | null
      losses: number | null
      ties: number | null
      rank_group: number | null
      tiebreak_note: string | null
    }
  >(
    `SELECT e.id, e.name, t.slug AS team_slug, t.school_name, r.singlehanded, ${entrySailorJson('s')} AS sailor, er.position, er.points, er.wins, er.losses, er.ties, er.rank_group, er.tiebreak_note
       FROM entries e
       JOIN regattas r ON r.id = e.regatta_id
       JOIN teams t ON t.id = e.team_id
       LEFT JOIN sailors s ON s.id = e.sailor_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE e.regatta_id = ?
      ORDER BY er.position IS NULL, er.position, t.school_name, e.name`,
    [regattaId],
  )
  const divisions = await query<{
    entry_id: number
    division: Division
    position: number
    points: number
    penalty_points: number
    tiebreak_note: string | null
  }>(
    `SELECT entry_id, division, position, points, penalty_points, tiebreak_note
       FROM entry_division_results WHERE regatta_id = ?`,
    [regattaId],
  )
  const byEntry = new Map<number, StandingRow['divisions']>()
  for (const d of divisions) {
    const map = byEntry.get(d.entry_id) ?? {}
    map[d.division] = { position: d.position, points: d.points, penaltyPoints: d.penalty_points, tiebreakNote: d.tiebreak_note }
    byEntry.set(d.entry_id, map)
  }
  return entries.map((e) => ({
    entryId: e.id,
    entryName: e.name,
    team: { slug: e.team_slug, schoolName: e.school_name },
    ...(e.singlehanded ? { sailor: parseEntrySailor(e.sailor) } : {}),
    position: e.position,
    points: e.points,
    tiebreakNote: e.tiebreak_note,
    divisions: byEntry.get(e.id) ?? {},
    ...(e.wins != null ? { record: { wins: e.wins, losses: e.losses!, ties: e.ties! }, group: e.rank_group! } : {}),
  }))
}

// ---------------------------------------------------------------- full scores

/**
 * When a regatta's scores last changed (ISO): a result came out different (db/results.ts), or a race was added
 * that doesn't count yet.
 */
export async function scoresChangedAt(regattaId: number): Promise<string | null> {
  const [row] = await query<{ at: number | null }>(
    `SELECT UNIX_TIMESTAMP(MAX(at)) AS at FROM (
       SELECT MAX(computed_at) AS at FROM entry_results WHERE regatta_id = ?
       UNION ALL SELECT MAX(computed_at) FROM entry_division_results WHERE regatta_id = ?
       UNION ALL SELECT MAX(created_at) FROM races WHERE regatta_id = ?
     ) x`,
    [regattaId, regattaId, regattaId],
  )
  return row?.at ? new Date(Number(row.at) * 1000).toISOString() : null
}

/** For the live view, from scores already read. */
export async function scoredSoFar(regatta: RegattaSummary, scored: Pick<FullScores, 'races'> | TeamRacing): Promise<ScoredSoFar> {
  const races = racesSailed(regatta, scored)
  return { races, changedAt: Object.values(races).some((r) => r.length) ? await scoresChangedAt(regatta.id) : null }
}

export async function fullScores(regattaId: number): Promise<FullScores> {
  const [races, finishes, penalties] = await Promise.all([
    query<{ id: number; division: Division; number: number; counted: 0 | 1 }>(
      `SELECT id, division, number, counted FROM races
        WHERE regatta_id = ? AND status = 'sailed'
        ORDER BY division, number`,
      [regattaId],
    ),
    query<{
      race_id: number
      entry_id: number
      place: number | null
      code: FinishCode | null
      points: number | null
      explanation: string | null
    }>(
      `SELECT f.race_id, f.entry_id, ${placeOf('f')} AS place, f.code, f.points, f.explanation
         FROM finishes f JOIN races r ON r.id = f.race_id
        WHERE r.regatta_id = ? AND r.status = 'sailed'`,
      [regattaId],
    ),
    query<{ entry_id: number; division: Division; type: string; points: number; comment: string | null }>(
      `SELECT p.entry_id, p.division, p.type, p.points, p.comment
         FROM team_penalties p JOIN entries e ON e.id = p.entry_id
        WHERE e.regatta_id = ?`,
      [regattaId],
    ),
  ])
  return {
    races: races.map((r) => ({ id: r.id, division: r.division, number: r.number, counted: !!r.counted })),
    finishes: finishes.map((f) => ({
      raceId: f.race_id,
      entryId: f.entry_id,
      place: f.place,
      code: f.code,
      points: f.points,
      explanation: f.explanation,
    })),
    penalties: penalties.map((p) => ({
      entryId: p.entry_id,
      division: p.division,
      type: p.type,
      points: p.points,
      comment: p.comment,
    })),
  }
}

// ---------------------------------------------------------------- RP

export async function regattaRp(regattaId: number): Promise<RpRow[]> {
  const rows = await query<{
    entry_id: number
    division: Division
    role: 'skipper' | 'crew'
    slug: string
    first_name: string
    last_name: string
    grad_year: number | null
    races: string
  }>(
    `SELECT rp.entry_id, ra.division, rp.role, sa.slug, sa.first_name, sa.last_name, sa.grad_year,
            GROUP_CONCAT(ra.number ORDER BY ra.number) AS races
       FROM rp_entries rp
       JOIN races ra ON ra.id = rp.race_id
       JOIN sailors sa ON sa.id = rp.sailor_id
      WHERE ra.regatta_id = ?
      GROUP BY rp.entry_id, ra.division, rp.role, sa.id
      ORDER BY rp.entry_id, ra.division, rp.role, MIN(ra.number), sa.last_name`,
    [regattaId],
  )
  return rows.map((r) => ({
    entryId: r.entry_id,
    division: r.division,
    role: r.role,
    sailor: { slug: r.slug, name: `${r.first_name} ${r.last_name}`, gradYear: r.grad_year },
    races: r.races.split(',').map(Number),
  }))
}

/** All of a regatta's results at once, for looking at it from one of its sailors' side (shared/utils/sailorRegatta.ts). */
export async function regattaData(summary: RegattaSummary) {
  const { id, scoring } = summary
  const [rows, scores, rp, racing] = await Promise.all([
    standings(id),
    scoring === 'team' ? NO_SCORES : fullScores(id),
    regattaRp(id),
    scoring === 'team' ? teamRacing(id) : null,
  ])
  return { summary, standings: rows, scores, rp, teamRacing: racing }
}
/** Team racing has no scores by division. */
const NO_SCORES: FullScores = { races: [], finishes: [], penalties: [] }

export async function summariesByIds(ids: number[]): Promise<Map<number, RegattaSummary>> {
  if (!ids.length) return new Map()
  const rows = await query<SummaryRow>(`${SUMMARY_SELECT} WHERE r.id IN (?)`, [ids])
  return new Map(rows.map((r) => [r.id, toSummary(r)]))
}

/** Division placements for a set of entries, keyed by entry id. */
export async function divisionPlacements(entryIds: number[]) {
  const out = new Map<number, Partial<Record<Division, { position: number; points: number }>>>()
  if (!entryIds.length) return out
  const rows = await query<{ entry_id: number; division: Division; position: number; points: number }>(
    'SELECT entry_id, division, position, points FROM entry_division_results WHERE entry_id IN (?)',
    [entryIds],
  )
  for (const r of rows) {
    const m = out.get(r.entry_id) ?? {}
    m[r.division] = { position: r.position, points: r.points }
    out.set(r.entry_id, m)
  }
  return out
}
