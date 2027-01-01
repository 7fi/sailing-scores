/**
 * The season's schedule: what's coming, when to report, and which teams have a berth. Read from ICSA's and the conferences'
 * sheets by server/db/schedule. Every regatta on it is a row in `regattas`; what only the schedule says is in
 * regatta_schedules and regatta_schedule_teams, by the regatta's id.
 */
import type { RegattaSchedule, ScheduleConference, ScheduledBoat, ScheduleSource, ScheduleStanding, TeamComing, TeamStanding } from '../../../shared/types/schedule'
import { readLabel, scheduleUrl } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { query, queryOne } from '../../utils/db'
import { withoutEntryFee } from '../schedule/text'
import { summariesByIds } from './regattas'

/** TIMEs come as "10:30:00". */
const clock = (time: string | null) => time?.slice(0, 5) ?? null

interface ScheduleRow {
  source: ScheduleSource
  gid: string
  read_at: Date
  report_time: string | null
  report_time_later: string | null
  start_time: string | null
  drop_deadline: string | null
  drop_deadline_text: string | null
  format: string | null
  boats: string | null
  place: string | null
  notes: string | null
  berths: { conference: string; berths: number }[] | string | null
  cancelled: 0 | 1
  gone_at: Date | null
  on_techscore: 0 | 1
  has_entries: 0 | 1
}

/**
 * What the schedule says about a regatta, or null if it isn't on it. What techscore says better is left out once it has the
 * regatta: how it's sailed, in which boats and where. So are the teams scheduled, once there are entries.
 */
export async function regattaSchedule(regattaId: number, { today, timeZone }: { today: string; timeZone: string }): Promise<RegattaSchedule | null> {
  const [row, teams] = await Promise.all([
    queryOne<ScheduleRow>(
      `SELECT s.source, s.gid, s.read_at, s.report_time, s.report_time_later, s.start_time, s.drop_deadline, s.drop_deadline_text,
              s.format, s.boats, s.place, s.notes, s.berths, s.cancelled, s.gone_at, r.source_key IS NOT NULL AS on_techscore,
              EXISTS(SELECT 1 FROM entries e WHERE e.regatta_id = r.id) AS has_entries
         FROM regatta_schedules s JOIN regattas r ON r.id = s.regatta_id
        WHERE s.regatta_id = ?`,
      [regattaId],
    ),
    query<{ code: string; conference: string | null; boat: number; status: ScheduleStanding; dropped_on: string | null; slug: string | null; school_name: string | null }>(
      `SELECT st.code, st.conference, st.boat, st.status, st.dropped_on, t.slug, t.school_name
         FROM regatta_schedule_teams st LEFT JOIN teams t ON t.id = st.team_id
        WHERE st.regatta_id = ? AND st.status <> 'removed'
        ORDER BY st.position`,
      [regattaId],
    ),
  ])
  if (!row) return null
  const berths = new Map((typeof row.berths === 'string' ? (JSON.parse(row.berths) as { conference: string; berths: number }[]) : (row.berths ?? [])).map((b) => [b.conference, b.berths]))
  const names = row.has_entries ? [] : [...new Set([...berths.keys(), ...teams.map((t) => t.conference)])]
  const conferences = names
    .sort((a, b) => (a ?? '~').localeCompare(b ?? '~'))
    .map((conference): ScheduleConference => {
      const boats = (status: ScheduleStanding) =>
        teams
          .filter((t) => t.conference === conference && t.status === status)
          .map((t): ScheduledBoat => ({ team: t.slug ? { slug: t.slug, schoolName: t.school_name! } : null, code: t.code, boat: t.boat, droppedOn: t.dropped_on }))
      const scheduled = boats('scheduled')
      const has = conference === null ? null : (berths.get(conference) ?? null)
      return { conference, berths: has, open: has === null ? null : Math.max(0, has - scheduled.length), scheduled, alternates: boats('alternate'), dropped: boats('dropped') }
    })
  const theirs = !!row.on_techscore
  const ahead = !!row.drop_deadline && row.drop_deadline >= today
  return {
    source: row.source,
    url: scheduleUrl(row.source, row.gid),
    readAt: readLabel(row.read_at, timeZone),
    reportTime: clock(row.report_time),
    reportTimeLater: clock(row.report_time_later),
    startTime: clock(row.start_time),
    dropDeadline: ahead ? row.drop_deadline : null,
    dropDeadlineText: ahead || !row.drop_deadline ? row.drop_deadline_text : null,
    format: theirs ? null : row.format,
    boats: theirs ? null : row.boats,
    place: theirs ? null : row.place,
    notes: withoutEntryFee(row.notes),
    cancelled: !!row.cancelled,
    gone: !!row.gone_at,
    conferences,
  }
}

const STANDINGS: ScheduleStanding[] = ['scheduled', 'alternate', 'dropped', 'removed']

/**
 * A team's place in regattas that aren't over, by regatta id: for those with a schedule or an entry of the team's. Its entries
 * count for more than the schedule, which is what was planned.
 */
export async function teamStandings(teamId: number, regattaIds: number[]): Promise<Map<number, TeamStanding>> {
  if (!regattaIds.length) return new Map()
  const [regattas, boats] = await Promise.all([
    query<Pick<ScheduleRow, 'report_time' | 'report_time_later' | 'start_time' | 'drop_deadline' | 'gone_at'> & { id: number; cancelled: 0 | 1 | null; entries: number }>(
      `SELECT r.id, s.report_time, s.report_time_later, s.start_time, s.drop_deadline, s.cancelled, s.gone_at,
              (SELECT COUNT(*) FROM entries e WHERE e.regatta_id = r.id AND e.team_id = ?) AS entries
         FROM regattas r LEFT JOIN regatta_schedules s ON s.regatta_id = r.id
        WHERE r.id IN (?) AND r.status <> 'final'
       HAVING s.report_time IS NOT NULL OR s.cancelled IS NOT NULL OR entries > 0`,
      [teamId, regattaIds],
    ),
    query<{ regatta_id: number; status: ScheduleStanding; dropped_on: string | null }>(
      'SELECT regatta_id, status, dropped_on FROM regatta_schedule_teams WHERE team_id = ? AND regatta_id IN (?)',
      [teamId, regattaIds],
    ),
  ])
  return new Map(
    regattas.map((r) => {
      const own = boats.filter((b) => b.regatta_id === r.id)
      const count = (status: ScheduleStanding) => own.filter((b) => b.status === status).length
      return [
        r.id,
        {
          standing: r.entries ? 'scheduled' : (STANDINGS.find(count) ?? null),
          boats: r.entries || count('scheduled'),
          waiting: r.entries ? 0 : count('alternate'),
          droppedOn: own.flatMap((b) => b.dropped_on ?? []).sort().at(-1) ?? null,
          reportTime: clock(r.report_time),
          reportTimeLater: clock(r.report_time_later),
          startTime: clock(r.start_time),
          dropDeadline: r.drop_deadline,
          cancelled: !!r.cancelled,
          gone: !!r.gone_at,
        },
      ]
    }),
  )
}

/**
 * The regattas coming up for a team, soonest first: those it's scheduled for or an alternate for, or entered in. A regatta's
 * entries, once techscore has them, are who's really going, whatever the schedule says. Ones that end on `from` or later and
 * aren't over; not ones called off.
 */
export async function comingForTeam(teamId: number, from: string): Promise<TeamComing[]> {
  const rows = await query<{ id: number }>(
    `SELECT r.id FROM regattas r
      WHERE r.start_date >= ? AND r.end_date >= ? AND r.status <> 'final' AND r.hidden_at IS NULL
        AND (EXISTS(SELECT 1 FROM entries e WHERE e.regatta_id = r.id AND e.team_id = ?)
             OR (EXISTS(SELECT 1 FROM regatta_schedule_teams st WHERE st.regatta_id = r.id AND st.team_id = ? AND st.status IN ('scheduled', 'alternate'))
                 AND NOT EXISTS(SELECT 1 FROM entries e WHERE e.regatta_id = r.id)))
      ORDER BY r.start_date, r.end_date, r.name`,
    // No regatta takes a month; this lets the index on start_date find them.
    [addDays(from, -31), from, teamId, teamId],
  )
  const ids = rows.map((r) => r.id)
  const [summaries, standings] = await Promise.all([summariesByIds(ids), teamStandings(teamId, ids)])
  return ids.flatMap((id) => {
    const [regatta, standing] = [summaries.get(id), standings.get(id)]
    return regatta && standing ? [{ ...standing, standing: standing.standing === 'alternate' ? 'alternate' : 'scheduled', regatta } satisfies TeamComing] : []
  })
}

/** Where a regatta's old address leads now, when no regatta has it: ones on the schedule take techscore's name once it has them. */
export function movedRegatta(season: string, slug: string) {
  return queryOne<{ season: string; slug: string }>(
    `SELECT now_in.slug AS season, r.slug
       FROM regatta_addresses a JOIN seasons s ON s.id = a.season_id
       JOIN regattas r ON r.id = a.regatta_id JOIN seasons now_in ON now_in.id = r.season_id
      WHERE s.slug = ? AND a.slug = ? AND NOT EXISTS(SELECT 1 FROM regattas x WHERE x.season_id = a.season_id AND x.slug = a.slug)`,
    [season, slug],
  )
}
