import type { ExpectedFinish, RegattaSummary, RegattaType, TeamRef } from '../../../shared/types/api'
import { addDays } from '../../../shared/utils/weekend'
import { LEAST_KNOWN, STAND_IN, canExpect, chancesOf, expectedPlaces, isForecast, likelyRatings, type Boat, type Field, type Known, type Role, type Sent, type Squad } from '../../expectedFinish/model'
import { isKeelboats } from '../../history/editions'
import { query, queryOne } from '../../utils/db'

/** How far back who a team sent still says something. */
const DAYS_BACK = 300
/** No regatta takes a month; this lets the index on start_date find those around a day. */
const LONGEST = 31

export interface Going extends Boat {
  team: TeamRef
  /** Null while it's only on the schedule. */
  entry: { id: number; name: string } | null
}

type About = Pick<RegattaSummary, 'id' | 'name' | 'startDate' | 'endDate' | 'scoring' | 'participant' | 'divisionCount' | 'singlehanded' | 'hidden'>

/**
 * Where everyone going to a regatta that hasn't started is likely to finish, or null when that can't be said: it's a kind
 * the ratings don't cover, or too few of those going are known.
 */
export async function expectedFinish(regatta: About, today: string): Promise<ExpectedFinish | null> {
  if (regatta.hidden || !isForecast(regatta)) return null
  const known = await knownBefore(regatta, today)
  if (!known || !canExpect(known)) return null
  const { boats, type } = known.field
  if (boats.length < (boats.length + known.open) * LEAST_KNOWN) return null
  const places = expectedPlaces(chancesOf(likelyRatings(known), type))
  return {
    day: known.day,
    open: known.open,
    boats: boats
      .map((b, i) => ({ team: b.team, name: b.entry?.name ?? (b.boat > 1 ? String(b.boat) : null), ...places[i]! }))
      .sort((a, b) => a.place - b.place),
  }
}

/**
 * All there is to go by on a day before a regatta: who's going to it and to the others on the same days, how good everyone
 * is by the last rankings, and who each team sent to regattas in the months before. Who's going comes from the entries once
 * there are any, and from the schedule before that. Null for keelboats, or when there are no rankings yet.
 */
export async function knownBefore(regatta: About, day: string): Promise<(Known<Going> & { day: string; open: number }) | null> {
  const teamRacing = regatta.scoring === 'team'
  const women = regatta.participant === 'women'
  const [run, going, berths] = await Promise.all([
    queryOne<{ id: number; day: string }>('SELECT id, day FROM ranking_runs WHERE day <= ? ORDER BY day DESC LIMIT 1', [day]),
    goingThatWeekend(regatta),
    openBerths(regatta.id),
  ])
  const field = going.get(regatta.id)
  if (!run || !field) return null
  going.delete(regatta.id)
  const teams = [...new Set(field.boats.map((b) => b.teamId))]
  const list = women ? 'women' : 'open'
  const [ratings, squads, sent] = await Promise.all([
    query<{ list: string; team_id: number; rating: number }>('SELECT list, team_id, rating FROM team_rankings WHERE run_id = ? AND list IN (?)', [run.id, [list, `${list}_team_racing`]]),
    squadsOf(run.id, teams, women),
    teamRacing ? new Map<number, Sent[]>() : sentLately(run.id, teams, women, day),
  ])
  const ratingsOn = (name: string) => new Map(ratings.filter((r) => r.list === name).map((r) => [r.team_id, r.rating]))
  return {
    day: run.day,
    open: field.boats.some((b) => b.entry) ? 0 : berths,
    field,
    teamRacing,
    others: [...going.values()],
    fleetRatings: ratingsOn(list),
    teamRatings: ratingsOn(`${list}_team_racing`),
    squads,
    sent,
  }
}

/** Who's going to a regatta and to every other fleet racing one that shares a day with it and is for the same sailors, by regatta. */
async function goingThatWeekend(regatta: About): Promise<Map<number, Field<Going>>> {
  const rows = await query<{ regatta_id: number; name: string; type: RegattaType; keelboats: 0 | 1 | null; entry_id: number | null; entry: string | null; team_id: number; boat: number; slug: string; school_name: string }>(
    `WITH near AS (
       SELECT r.id, r.name, r.type, IF(s.source = 'offshore', 1, b.crew_count > 1) AS keelboats, EXISTS(SELECT 1 FROM entries e WHERE e.regatta_id = r.id) AS entered
         FROM regattas r LEFT JOIN boat_classes b ON b.id = r.boat_class_id LEFT JOIN regatta_schedules s ON s.regatta_id = r.id
        WHERE r.id = ?
           OR (? AND r.start_date BETWEEN ? AND ? AND r.end_date >= ? AND r.participant = ? AND r.scoring <> 'team' AND r.singlehanded = 0 AND r.hidden_at IS NULL)
     ), going AS (
       SELECT n.id, e.id AS entry_id, e.name AS entry, e.team_id, ROW_NUMBER() OVER (PARTITION BY n.id, e.team_id ORDER BY e.name) AS boat
         FROM near n JOIN entries e ON e.regatta_id = n.id
       UNION ALL
       SELECT n.id, NULL, NULL, st.team_id, ROW_NUMBER() OVER (PARTITION BY n.id, st.team_id ORDER BY st.boat)
         FROM near n JOIN regatta_schedule_teams st ON st.regatta_id = n.id AND st.status = 'scheduled'
        WHERE NOT n.entered
     )
     SELECT n.id AS regatta_id, n.name, n.type, n.keelboats, g.entry_id, g.entry, g.team_id, g.boat, t.slug, t.school_name
       FROM going g JOIN near n ON n.id = g.id JOIN teams t ON t.id = g.team_id
      ORDER BY n.id, t.school_name, g.boat`,
    [regatta.id, regatta.scoring !== 'team', addDays(regatta.startDate, -LONGEST), regatta.endDate, regatta.startDate, regatta.participant],
  )
  const fields = [...Map.groupBy(rows, (r) => r.regatta_id)].filter(([, [r]]) => !/match rac/i.test(r!.name) && !isKeelboats({ name: r!.name, keelboats: r!.keelboats === null ? null : !!r!.keelboats }))
  return new Map(
    fields.map(([id, all]) => [
      id,
      {
        name: all[0]!.name,
        type: all[0]!.type,
        boats: all.map((r) => ({ teamId: r.team_id, boat: r.boat, team: { slug: r.slug, schoolName: r.school_name }, entry: r.entry_id ? { id: r.entry_id, name: r.entry! } : null })),
      },
    ]),
  )
}

/** Berths at a regatta that nobody has taken, or that a team not on this site has. */
async function openBerths(regattaId: number): Promise<number> {
  type Berths = { conference: string; berths: number }[]
  const [schedule, taken] = await Promise.all([
    queryOne<{ berths: Berths | string | null }>('SELECT berths FROM regatta_schedules WHERE regatta_id = ?', [regattaId]),
    query<{ conference: string; boats: number }>(
      "SELECT conference, COUNT(*) AS boats FROM regatta_schedule_teams WHERE regatta_id = ? AND status = 'scheduled' AND team_id IS NOT NULL GROUP BY conference",
      [regattaId],
    ),
  ])
  const berths = typeof schedule?.berths === 'string' ? (JSON.parse(schedule.berths) as Berths) : (schedule?.berths ?? [])
  return berths.reduce((n, b) => n + Math.max(0, b.berths - (taken.find((t) => t.conference === b.conference)?.boats ?? 0)), 0)
}

/** How good each team's sailors were in a run of the rankings, best first; only women for women's regattas. */
async function squadsOf(run: number, teams: number[], women: boolean): Promise<Map<number, Squad>> {
  const rows = await query<{ team_id: number; role: Role; own_part: number; team_part: number; gender: string | null }>(
    `SELECT k.team_id, k.role, k.own_part, k.team_part, s.gender
       FROM sailor_rankings k JOIN sailors s ON s.id = k.sailor_id
      WHERE k.run_id = ? AND k.role IN ('skipper', 'crew') AND k.team_id IN (?)
      ORDER BY k.own_part DESC, k.sailor_id`,
    [run, teams],
  )
  const squads = new Map<number, Squad>()
  for (const [team, all] of Map.groupBy(rows, (r) => r.team_id)) {
    // A crew's `team_part` is only a share of it.
    const skipper = all.find((r) => r.role === 'skipper')
    const best = (role: Role) => all.filter((r) => r.role === role && (!women || r.gender === 'F')).map((r) => r.own_part)
    squads.set(team, { team: skipper?.team_part ?? null, skipper: best('skipper'), crew: best('crew') })
  }
  return squads
}

/** Who each team sent to fleet racing regattas in the months before a day, and how strong those were, all by one run of the rankings. */
async function sentLately(run: number, teams: number[], women: boolean, day: string): Promise<Map<number, Sent[]>> {
  const rows = await query<{ team_id: number; role: Role; days: number; strength: number; own: number }>(
    `WITH past AS (
       SELECT r.id, r.end_date
         FROM regattas r LEFT JOIN boat_classes b ON b.id = r.boat_class_id
        WHERE r.start_date BETWEEN ? AND ? AND r.end_date > ? AND r.end_date < ? AND r.participant = ? AND r.status = 'final' AND r.scoring <> 'team'
          AND r.singlehanded = 0 AND r.hidden_at IS NULL AND r.name NOT LIKE '%match rac%' AND COALESCE(b.crew_count, 1) = 1
     ), strengths AS (
       SELECT p.id, p.end_date, AVG(k.rating) AS strength
         FROM past p JOIN entries e ON e.regatta_id = p.id JOIN team_rankings k ON k.run_id = ? AND k.list = ? AND k.team_id = e.team_id
        GROUP BY p.id, p.end_date
     )
     SELECT e.team_id, rp.role, DATEDIFF(?, x.end_date) AS days, x.strength, AVG(COALESCE(k.own_part, IF(rp.role = 'skipper', ?, ?))) AS own
       FROM strengths x
       JOIN entries e ON e.regatta_id = x.id AND e.team_id IN (?)
       JOIN rp_entries rp ON rp.entry_id = e.id AND rp.role IN ('skipper', 'crew')
       LEFT JOIN sailor_rankings k ON k.run_id = ? AND k.role = rp.role AND k.sailor_id = rp.sailor_id
      GROUP BY e.team_id, rp.role, x.id, x.end_date, x.strength`,
    [addDays(day, -DAYS_BACK - LONGEST), day, addDays(day, -DAYS_BACK), day, women ? 'women' : 'coed', run, women ? 'women' : 'open', day, STAND_IN.skipper, STAND_IN.crew, teams, run],
  )
  const sent = new Map<number, Sent[]>()
  for (const r of rows) {
    const all = sent.get(r.team_id) ?? []
    all.push({ role: r.role, daysAgo: r.days, strength: r.strength, own: r.own })
    sent.set(r.team_id, all)
  }
  return sent
}
