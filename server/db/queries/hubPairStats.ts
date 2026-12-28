/** How the skippers and crews on a team do together, for its managers (shared/utils/pairAnalysis.ts has the arithmetic). */
import type { HubPair, HubPairs } from '../../../shared/types/hub'
import { analyzePairs, pairKey, type PairOuting } from '../../../shared/utils/pairAnalysis'
import { query } from '../../utils/db'
import { list } from '../statements'
import { hubPeople } from './hub'
import { BOATS } from './sailorStats'

/** School years looked at, this one included. Hardly anyone on a team started before then. */
const YEARS = 5
const schoolYear = (day: string) => Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 8 ? 1 : 0)

/**
 * Every boat these sailors skippered or crewed in fleet racing, at each regatta, with how they did. Keelboats have
 * more than a skipper and a crew, so they're not in here.
 */
async function outings(sailorIds: number[], since: string): Promise<PairOuting[]> {
  const rows = await query<{ skipper: number; crew: number; regatta_id: number; start_date: string; races: number; share: number; place: number; fleet: number }>(
    // Joined in this order: left to choose, MySQL starts from every regatta there was, which takes several times as long.
    `SELECT STRAIGHT_JOIN IF(me.role = 'skipper', me.sailor_id, other.sailor_id) AS skipper, IF(me.role = 'skipper', other.sailor_id, me.sailor_id) AS crew,
            r.id AS regatta_id, r.start_date, COUNT(*) AS races, AVG(IF(f.code IS NULL, (${BOATS} - f.place) / (${BOATS} - 1), 0)) AS share,
            AVG(f.points) AS place, AVG(${BOATS}) AS fleet
       FROM rp_entries me
       JOIN races ra ON ra.id = me.race_id
       JOIN regattas r ON r.id = ra.regatta_id AND r.start_date >= ? AND r.scoring <> 'team' AND NOT r.singlehanded AND r.entry_count > 1
       JOIN boat_classes bc ON bc.id = r.boat_class_id AND bc.crew_count = 1
       JOIN rp_entries other ON other.race_id = me.race_id AND other.entry_id = me.entry_id AND other.role <> me.role
       JOIN finishes f ON f.race_id = me.race_id AND f.entry_id = me.entry_id AND (f.code IS NULL OR f.code NOT IN ('DNS', 'DNC', 'RDG', 'BKD', 'BYE'))
      WHERE me.sailor_id IN (?) AND (me.role = 'skipper' OR other.sailor_id NOT IN (?))
      GROUP BY skipper, crew, r.id, me.entry_id, ra.division`,
    [since, list(sailorIds), list(sailorIds)],
  )
  const strength = await fleetStrengths([...new Set(rows.map((r) => r.regatta_id))])
  return rows.map(({ regatta_id, start_date, ...r }) => ({ ...r, regattaId: regatta_id, year: schoolYear(start_date), strength: strength.get(regatta_id) ?? null }))
}

/** How strong the teams at each regatta are now, on average, by the open team ranking. */
async function fleetStrengths(regattaIds: number[]): Promise<Map<number, number>> {
  const rows = await query<{ id: number; rating: number }>(
    `SELECT e.regatta_id AS id, AVG(t.rating) AS rating
       FROM entries e JOIN team_rankings t ON t.team_id = e.team_id AND t.list = 'open' AND t.run_id = (SELECT id FROM ranking_runs ORDER BY day DESC LIMIT 1)
      WHERE e.regatta_id IN (?) GROUP BY e.regatta_id`,
    [list(regattaIds)],
  )
  return new Map(rows.map((r) => [r.id, r.rating]))
}

/** How often two people were a pair at the team's practices up to today. Managers who sail count by their sailor record. */
const practices = (teamId: number, today: string) =>
  query<{ skipper: number; crew: number; practices: number; last: string }>(
    `SELECT COALESCE(k.sailor_id, ks.id) AS skipper, COALESCE(w.sailor_id, ws.id) AS crew, COUNT(*) AS practices, MAX(e.start_date) AS last
       FROM hub_events e
       JOIN hub_pairs k ON k.event_id = e.id AND k.seat = 'skipper'
       JOIN hub_pairs w ON w.event_id = e.id AND w.pair = k.pair AND w.seat = 'crew'
       LEFT JOIN sailors ks ON ks.user_id = k.user_id
       LEFT JOIN sailors ws ON ws.user_id = w.user_id
      WHERE e.team_id = ? AND e.kind = 'practice' AND e.removed_at IS NULL AND e.start_date <= ?
      GROUP BY skipper, crew
     HAVING skipper IS NOT NULL AND crew IS NOT NULL`,
    [teamId, today],
  )

const rankings = (sailorIds: number[]) =>
  query<{ skipper: number; crew: number; position: number }>(
    `SELECT skipper_id AS skipper, crew_id AS crew, position FROM pair_rankings
      WHERE run_id = (SELECT id FROM ranking_runs ORDER BY day DESC LIMIT 1) AND (skipper_id IN (?) OR crew_id IN (?))`,
    [list(sailorIds), list(sailorIds)],
  )

/** Every pair with someone who is on the team now, raced or practiced, best first. */
export async function hubPairStats(teamId: number, today: string): Promise<HubPairs> {
  const people = (await hubPeople(teamId)).flatMap((p) => p.sailorId ?? [])
  const year = schoolYear(today)
  const [raced, practiced, ranked] = await Promise.all([outings(people, `${year - YEARS + 1}-08-01`), practices(teamId, today), rankings(people)])
  const onTeam = new Set(people)
  const pairs = new Map([...raced, ...practiced].filter((p) => onTeam.has(p.skipper) || onTeam.has(p.crew)).map((p) => [pairKey(p.skipper, p.crew), { skipper: p.skipper, crew: p.crew }]))
  const results = analyzePairs(raced, [...pairs.values()], year)

  const ids = [...new Set([...people, ...results.flatMap((r) => [r.skipper, r.crew])])]
  const names = await query<{ id: number; slug: string; name: string; grad_year: number | null }>(
    "SELECT id, slug, CONCAT(first_name, ' ', last_name) AS name, grad_year FROM sailors WHERE id IN (?)",
    [list(ids)],
  )
  const about = new Map(names.map((s) => [s.id, { slug: s.slug, name: s.name, gradYear: s.grad_year, onTeam: onTeam.has(s.id) }]))
  const together = new Map(practiced.map((p) => [pairKey(p.skipper, p.crew), p]))
  const position = new Map(ranked.map((r) => [pairKey(r.skipper, r.crew), r.position]))
  return {
    pairs: results
      .map((r): HubPair => {
        const key = pairKey(r.skipper, r.crew)
        return {
          ...r,
          skipper: about.get(r.skipper)!,
          crew: about.get(r.crew)!,
          position: position.get(key) ?? null,
          practices: together.get(key)?.practices ?? 0,
          lastPractice: together.get(key)?.last ?? null,
        }
      })
      .sort((a, b) => b.expected - a.expected),
  }
}
