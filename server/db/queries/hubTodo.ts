/**
 * What's left to do for a team, for the top of its Events page and for counting elsewhere. Nothing is stored: it's all worked
 * out from what isn't done yet, and goes away by doing it.
 */
import type { HubPerson } from '../../../shared/types/hub'
import type { HubTodo } from '../../../shared/types/lineup'
import { filledSeats, weekendsOf } from '../../../shared/utils/lineup'
import { asksForRp, RP_DAYS } from '../../../shared/utils/rpGaps'
import { isOff } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { hasStarted, NUDGES, today, type Clock } from '../../notifications/rules'
import { query } from '../../utils/db'
import { list } from '../statements'
import { weekendsToAnswer } from './hubAvailability'
import { teamLineups, type EventLineup } from './hubLineups'
import { practicesUnanswered } from './hubPractices'
import { isGoing } from './hubSeason'
import { teamRp } from './rpGaps'
import { teamStandings } from './schedule'

/** How many days ahead each kind of thing comes up. */
const AHEAD = { lineup: 7, practice: 2, drop: 14 }

/** For a user of the team's hub, most pressing first. Managers get what the team has to do; anyone who sails, their own weekends. */
export async function hubTodo(teamId: number, userId: string, manager: boolean, people: HubPerson[], clock: Clock): Promise<HubTodo[]> {
  const me = people.find((p) => p.userId === userId && p.sailorId)
  const [team, weekends] = await Promise.all([manager ? managersTodo(teamId, people, clock) : [], me ? weekendsToAnswer(teamId, me, today(clock)) : 0])
  return [...team, ...(weekends ? [{ kind: 'weekends' as const, count: weekends }] : [])]
}

async function managersTodo(teamId: number, people: HubPerson[], clock: Clock): Promise<HubTodo[]> {
  const day = today(clock)
  const [lineups, practices] = await Promise.all([
    // A drop deadline is weeks before its regatta, so this takes in all that's planned.
    teamLineups(teamId, people, { from: addDays(day, -RP_DAYS), to: addDays(day, 366) }),
    practicesUnanswered(teamId, day, addDays(day, AHEAD.practice), new Date(clock.now.getTime() - NUDGES.gapHours * 3_600_000)),
  ])
  const ids = lineups.map((l) => l.regattaId)
  const [standings, rps, regattas] = await Promise.all([
    teamStandings(teamId, ids),
    teamRp(teamId, lineups.filter((l) => l.startDate <= day).map((l) => l.regattaId), clock),
    query<{ id: number; season: string; hidden: 0 | 1; hosts: 0 | 1 }>(
      `SELECT r.id, s.slug AS season, r.hidden_at IS NOT NULL AS hidden, EXISTS(SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = r.id AND h.team_id = ?) AS hosts
         FROM regattas r JOIN seasons s ON s.id = r.season_id WHERE r.id IN (?)`,
      [teamId, list(ids)],
    ),
  ])
  const about = new Map(regattas.map((r) => [r.id, r]))
  /** Where it is on the season planner. */
  const whereOf = (l: EventLineup) => ({ season: about.get(l.regattaId)!.season, saturday: weekendsOf(l)[0]! })

  const rp = lineups.flatMap((l): HubTodo[] => {
    const found = rps.get(l.regattaId)
    if (!found?.missing.length || !asksForRp({ endDate: found.endDate, scoredHere: !found.techscore }, day)) return []
    return [{ kind: 'rp', eventId: l.eventId, title: l.title, rp: found, lastDay: found.endDate === day ? 'today' : 'over' }]
  })

  const ahead = lineups.filter((l) => {
    const standing = standings.get(l.regattaId)
    const { hidden, hosts } = about.get(l.regattaId) ?? {}
    return l.endDate >= day && !hidden && !(standing && isOff(standing)) && isGoing(l, standing, !!hosts)
  })
  const toPublish = ahead
    // Once races are scored it's the RP that counts.
    .filter((l) => !l.isPublished && l.startDate >= day && l.startDate <= addDays(day, AHEAD.lineup) && !rps.has(l.regattaId))
  const lineup = toPublish.length
    ? [{
        kind: 'lineup' as const, ...whereOf(toPublish[0]!),
        regattas: toPublish.map((l) => ({ eventId: l.eventId, title: l.title, startDate: l.startDate, endDate: l.endDate, ...filledSeats(l.shape, l.draft) })),
      }]
    : []
  const toDrop = ahead.flatMap((l) => {
    const deadline = standings.get(l.regattaId)?.dropDeadline
    const { filled, seats } = filledSeats(l.shape, l.draft)
    return deadline && deadline >= day && deadline <= addDays(day, AHEAD.drop) && filled < seats ? [{ ...l, deadline }] : []
  })
  const drops = [...Map.groupBy(toDrop, (l) => l.deadline)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, of]): HubTodo => ({ kind: 'drop', date, regattas: of.map(({ eventId, title }) => ({ eventId, title })), ...whereOf(of[0]!) }))
  const toRemind = practices
    .filter((p) => !hasStarted({ startDate: p.date, startTime: p.startTime }, clock))
    .map((p): HubTodo => ({ kind: 'practice', eventId: p.eventId, title: p.title, date: p.date, waiting: p.waiting }))
  return [...rp, ...toRemind, ...lineup, ...drops]
}

/** How many of those there are. */
export const todoCount = async (...of: Parameters<typeof hubTodo>) => (await hubTodo(...of)).length
