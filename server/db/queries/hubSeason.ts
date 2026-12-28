/** A team's season for its managers: every regatta to come by weekend, how its lineup stands, and who can sail. */
import type { HubPerson } from '../../../shared/types/hub'
import type { HubSeason, PlannedRegatta, PlannedWeekend } from '../../../shared/types/lineup'
import type { ScheduleSource, TeamStanding } from '../../../shared/types/schedule'
import { answerFor, filledSeats, lineupChanges, weekendsOf } from '../../../shared/utils/lineup'
import { lineupProblems, seatsNeeded } from '../../../shared/utils/planWeekend'
import { isOff, scheduleUrl } from '../../../shared/utils/schedule'
import { query } from '../../utils/db'
import { list } from '../statements'
import { weekendAnswers } from './hubAvailability'
import { teamLineups, type EventLineup } from './hubLineups'
import { summariesByIds } from './regattas'
import { teamStandings } from './schedule'

/**
 * Whether a regatta's lineup is the team's to fill: it has a berth, isn't on the schedule or among the entries at all but was
 * put on the calendar, or somebody has started a lineup. A host may not sail, and an alternate may never get a berth.
 */
export const isGoing = (l: Pick<EventLineup, 'draft' | 'isPublished'>, standing: TeamStanding | undefined, hosts: boolean) =>
  !!standing?.boats || l.draft.length > 0 || l.isPublished || (!standing?.standing && !hosts)

const seasonsAhead = (teamId: number, today: string) =>
  query<{ slug: string; name: string; start_date: string; end_date: string }>(
    `SELECT s.slug, s.name, s.start_date, s.end_date FROM seasons s
      WHERE EXISTS(SELECT 1 FROM hub_events e JOIN regattas r ON r.id = e.regatta_id
                    WHERE e.team_id = ? AND e.removed_at IS NULL AND r.season_id = s.id AND r.end_date >= ?)
      ORDER BY s.start_date`,
    [teamId, today],
  )

/** `asked`: a season's slug. Otherwise the first with regattas still to come. */
export async function hubSeason(team: { id: number; slug: string }, people: HubPerson[], today: string, asked: string | null): Promise<HubSeason> {
  const seasons = await seasonsAhead(team.id, today)
  const season = seasons.find((s) => s.slug === asked) ?? seasons[0]
  if (!season) return { season: null, seasons: [], weekends: [] }
  const from = today > season.start_date ? today : season.start_date
  const lineups = await teamLineups(team.id, people, { from, to: season.end_date })
  const ids = lineups.map((l) => l.regattaId)
  const saturdays = [...new Set(lineups.flatMap(weekendsOf))].sort()
  const [regattas, standings, schedules, answers] = await Promise.all([
    summariesByIds(ids),
    teamStandings(team.id, ids),
    query<{ regatta_id: number; source: ScheduleSource; gid: string; boats: string | null }>('SELECT regatta_id, source, gid, boats FROM regatta_schedules WHERE regatta_id IN (?)', [list(ids)]),
    weekendAnswers(team.id, saturdays),
  ])
  const sailors = people.filter((p) => p.sailorId)
  const onTeam = new Set(sailors.map((p) => p.key))
  const sailing = lineups.filter((l) => {
    const standing = standings.get(l.regattaId)
    return !regattas.get(l.regattaId)?.hidden && !(standing && isOff(standing))
  })

  const planned = lineups.flatMap((l): PlannedRegatta[] => {
    const regatta = regattas.get(l.regattaId)
    if (!regatta) return []
    const standing = standings.get(l.regattaId)
    const off = !sailing.includes(l)
    if (off && !l.draft.length && !l.isPublished) return []
    const schedule = schedules.find((s) => s.regatta_id === l.regattaId)
    const weekends = weekendsOf(l)
    const said = new Map(sailors.flatMap((p) => {
      const answer = answerFor(weekends.map((w) => answers.get(p.sailorId!)?.get(w)))
      return answer ? [[p.key, answer] as const] : []
    }))
    const changes = lineupChanges(l.published, l.draft)
    return [
      {
        eventId: l.eventId, regatta, standing: standing ?? null, off,
        going: !off && isGoing(l, standing, regatta.hosts.some((h) => h.slug === team.slug)),
        shape: l.shape,
        boats: regatta.boatClass ? null : (schedule?.boats ?? null),
        scheduleUrl: schedule ? scheduleUrl(schedule.source, schedule.gid) : null,
        ...filledSeats(l.shape, l.draft),
        published: l.isPublished,
        changed: l.isPublished && Object.values(changes).some((c) => c.length),
        problems: off ? [] : lineupProblems({ ...l, placed: l.draft }, sailing.map((o) => ({ ...o, placed: o.draft })), { answers: said, onTeam }),
      },
    ]
  })

  const weekends = [...Map.groupBy(planned, (r) => weekendsOf(r.regatta)[0]!)].map(([saturday, ofWeekend]): PlannedWeekend => {
    const answerOf = (p: HubPerson) => answers.get(p.sailorId!)?.get(saturday)
    const brief = ({ key, name }: HubPerson) => ({ key, name })
    return {
      saturday,
      regattas: ofWeekend,
      needed: seatsNeeded(ofWeekend.filter((r) => r.going).map((r) => ({ ...r.regatta, seats: r.seats }))),
      free: sailors.filter((p) => answerOf(p)?.free).map(brief),
      cant: sailors.filter((p) => answerOf(p)?.free === false).map((p) => ({ ...brief(p), reason: answerOf(p)!.reason })),
      unknown: sailors.filter((p) => !answerOf(p)).map(brief),
    }
  })
  return { season: season.slug, seasons: seasons.map(({ slug, name }) => ({ slug, name })), weekends }
}
