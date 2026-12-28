/**
 * What's next for someone, for the top of the home page. Part of it comes from their team's private pages, so it only goes
 * out in answers to them that nothing caches (/api/me/home).
 */
import type { HomeNext, NextPractice, NextRegatta, StartedAs, TeamRef } from '../../../shared/types/api'
import type { HubEvent } from '../../../shared/types/hub'
import { isAhead, pickNext } from '../../../shared/utils/nextUp'
import { isOff } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { clockOf, localTime, today as todayOf, type Clock } from '../../notifications/rules'
import { query, queryOne } from '../../utils/db'
import { followedBy, MAY_BE_ABOARD } from './following'
import { hubPeople, teamsOf } from './hub'
import { addTeamRegattas, hubEvent, hubEvents } from './hubEvents'
import { practicesToAnswer, REMIND_DAYS } from './hubPractices'
import { hubTodo } from './hubTodo'
import { summariesByIds } from './regattas'
import { MAY_SAIL_FOR } from './sailorRacing'
import { sailorResults } from './sailors'
import { comingForTeam } from './schedule'
import { parseTeamRef, teamRefJson } from './teamRef'

/** Lines of each kind: most people have one team, and follow a few sailors. */
const FEW = 3

type Team = Awaited<ReturnType<typeof teamsOf>>[number]
type Found = Omit<NextRegatta, 'more' | 'position'>
const ref = ({ slug, schoolName }: TeamRef): TeamRef => ({ slug, schoolName })
const soonest = (a: NextRegatta, b: NextRegatta) =>
  a.regatta.startDate.localeCompare(b.regatta.startDate) || a.team.schoolName.localeCompare(b.team.schoolName)

// ---------------------------------------------------------------- where sailors may be going

interface MaySail {
  regattaId: number
  teamId: number
  team: TeamRef
  sailor: { slug: string; name: string }
  /** The team has named them. */
  named: boolean
}

/**
 * The regattas sailors may be in that aren't over, soonest first: those they're named in, and until their team has said who
 * sails, those it's entered in or has a berth in. `before` leaves out the ones racing now.
 */
async function comingForSailors(sailorIds: number[], today: string, { before = false } = {}): Promise<MaySail[]> {
  if (!sailorIds.length) return []
  const COLUMNS = `r.id AS regatta_id, r.start_date, r.name AS regatta_name, t.id AS team_id, ${teamRefJson('t')} AS team, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name`
  // No regatta takes a month; this lets the index on start_date find them.
  const AHEAD = `r.start_date >= ? AND r.end_date >= ? AND r.hidden_at IS NULL AND ${before ? "r.status = 'scheduled'" : "r.status <> 'final'"}`
  const dates = [addDays(today, -31), today]
  const NAMED = '(e.sailor_id <=> s.id OR EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id = s.id))'
  const rows = await query<{ regatta_id: number; start_date: string; regatta_name: string; team_id: number; team: TeamRef | string; slug: string; name: string; named: 0 | 1 }>(
    `SELECT ${COLUMNS}, ${NAMED} AS named
       FROM regattas r JOIN sailors s ON s.id IN (?) JOIN entries e ON e.regatta_id = r.id JOIN teams t ON t.id = e.team_id
      WHERE ${AHEAD} AND (${NAMED} OR ${MAY_BE_ABOARD})
     UNION
     SELECT ${COLUMNS}, 0
       FROM sailors s JOIN regatta_schedule_teams e ON e.team_id = s.team_id AND e.status = 'scheduled'
       JOIN regattas r ON r.id = e.regatta_id JOIN teams t ON t.id = e.team_id
      WHERE s.id IN (?) AND ${AHEAD} AND ${MAY_SAIL_FOR} AND NOT (r.participant = 'women' AND s.gender <=> 'M')
        AND NOT EXISTS(SELECT 1 FROM entries n WHERE n.regatta_id = r.id)
      ORDER BY start_date, regatta_name, named DESC, name`,
    [sailorIds, ...dates, sailorIds, ...dates],
  )
  return rows.map((r) => ({ regattaId: r.regatta_id, teamId: r.team_id, team: parseTeamRef(r.team)!, sailor: { slug: r.slug, name: r.name }, named: !!r.named }))
}

/** What the teams of the sailors someone follows sail next, a line for each. Racing now is in the list of their results. */
async function followedNext(userId: string, own: Team[], today: string): Promise<NextRegatta[]> {
  const coming = await comingForSailors(await followedBy(userId), today, { before: true })
  const theirs = coming.filter((c) => !own.some((t) => t.id === c.teamId))
  const summaries = await summariesByIds([...new Set(theirs.map((c) => c.regattaId))])
  return [...Map.groupBy(theirs, (c) => c.teamId).values()]
    .flatMap((rows) => {
      const regattas = [...Map.groupBy(rows, (c) => c.regattaId)].map(([id, sailing]): Found => {
        const named = sailing.filter((c) => c.named)
        return {
          team: sailing[0]!.team, regatta: summaries.get(id)!, event: null, standing: null, part: named.length ? 'lineup' : null,
          sailors: (named.length ? named : sailing).map((c) => c.sailor),
        }
      })
      return pickNext(regattas) ?? []
    })
    .map((r) => ({ ...r, position: null }))
    .sort(soonest)
    .slice(0, FEW)
}

// ---------------------------------------------------------------- someone's own team

interface Viewer {
  userId: string
  sailorId: number | null
  clock: Clock
}

/** The next practice they're on the roster for, or for a manager the team's next. */
async function nextPractice(team: Team, events: HubEvent[], { userId, clock }: Viewer): Promise<NextPractice | null> {
  const now = localTime(clock.now, clock.timeZone)
  const event = events.find((e) => e.kind === 'practice' && (team.manager || e.onRoster) && isAhead(e, now))
  if (!event) return null
  if (!team.manager || !event.asksRsvp) return { team: ref(team), event, noAnswer: null }
  const people = await hubPeople(team.id)
  const { everyone, roster, answers } = await hubEvent(team.id, event.id, { userId, manager: true, clock }, people)
  return { team: ref(team), event, noAnswer: (everyone ? people : roster).filter((p) => !answers[p.key]).length }
}

/** The team's coming regattas that they may be going to; for a manager all of them. */
async function ownRegattas(team: Team, events: HubEvent[] | null, { sailorId }: Viewer, today: string): Promise<Found[]> {
  const mine = new Map((await comingForSailors(sailorId ? [sailorId] : [], today)).filter((c) => c.teamId === team.id).map((c) => [c.regattaId, c]))
  const found = { team: ref(team), sailors: [] }
  const named = (id: number) => mine.get(id)?.named
  if (events) {
    return events.flatMap((event) => {
      const { regatta, standing, onRoster, place, everyone, rosterCount } = event
      if (!regatta || regatta.status === 'final' || regatta.hidden || (standing && isOff(standing))) return []
      const picked = everyone || rosterCount > 0
      if (!team.manager && !onRoster && !place && !named(regatta.id) && (picked || !mine.has(regatta.id))) return []
      return { ...found, regatta, event, standing, part: place || named(regatta.id) ? 'lineup' : onRoster ? 'roster' : picked ? null : 'open' }
    })
  }
  const coming = await comingForTeam(team.id, today)
  return coming
    .filter((c) => c.standing === 'scheduled' && (team.manager || mine.has(c.regatta.id)))
    .map(({ regatta, ...standing }) => ({ ...found, regatta, event: null, standing, part: named(regatta.id) ? 'lineup' : null }))
}

async function forTeam(team: Team, { clock: site, ...who }: Viewer) {
  const viewer = { ...who, clock: clockOf(team, site) }
  const today = todayOf(viewer.clock)
  if (team.hub) await addTeamRegattas(team.id)
  const events = team.hub ? await hubEvents(team.id, { ...viewer, manager: team.manager }, today, null) : null
  const [practice, regattas, unanswered, todo] = await Promise.all([
    events && nextPractice(team, events, viewer),
    ownRegattas(team, events, viewer, today),
    events ? practicesToAnswer(team.id, viewer.userId, today) : 0,
    team.hub ? hubPeople(team.id).then((people) => hubTodo(team.id, viewer.userId, team.manager, people, viewer.clock)) : [],
  ])
  const next = pickNext(regattas, team.manager)
  const place =
    next?.regatta.status === 'in_progress'
      ? await queryOne<{ position: number | null }>(
          'SELECT MIN(er.position) AS position FROM entries e JOIN entry_results er ON er.entry_id = e.id WHERE e.regatta_id = ? AND e.team_id = ?',
          [next.regatta.id, team.id],
        )
      : null
  const { event } = practice ?? {}
  const shown = event?.asksRsvp && event.onRoster && !event.answer && event.startDate <= addDays(today, REMIND_DAYS) ? 1 : 0
  return {
    practice,
    regatta: next && { ...next, position: place?.position ?? null },
    toAnswer: unanswered > shown ? { team: ref(team), count: unanswered - shown } : null,
    toDo: todo.length ? { team: ref(team), count: todo.length, onlyWeekends: todo.every((t) => t.kind === 'weekends') } : null,
  }
}

export async function whatsNext(userId: string, clock: Clock): Promise<HomeNext> {
  const today = todayOf(clock)
  const [teams, sailor, profile] = await Promise.all([
    teamsOf(userId),
    queryOne<{ id: number }>('SELECT id FROM sailors WHERE user_id = ?', [userId]),
    queryOne<{ started_as: StartedAs | null }>('SELECT started_as FROM profiles WHERE user_id = ?', [userId]),
  ])
  const viewer = { userId, sailorId: sailor?.id ?? null, clock }
  const [own, following, results] = await Promise.all([
    // The rest of the page doesn't need this: if a team's can't be read, it's left out.
    Promise.all(
      teams.map((team) =>
        forTeam(team, viewer).catch((err) => {
          console.error("Could not read what's next for a team:", err)
          return { practice: null, regatta: null, toAnswer: null, toDo: null }
        }),
      ),
    ),
    followedNext(userId, teams, today),
    sailor ? sailorResults(sailor.id, 2) : [],
  ])
  const regattas = own.flatMap((t) => t.regatta ?? []).sort(soonest).slice(0, FEW)
  const shown = (r: { slug: string; season: string }) => regattas.some(({ regatta }) => regatta.slug === r.slug && regatta.season === r.season)
  return {
    practices: own
      .flatMap((t) => t.practice ?? [])
      .sort((a, b) => a.event.startDate.localeCompare(b.event.startDate) || (a.event.startTime ?? '').localeCompare(b.event.startTime ?? ''))
      .slice(0, FEW),
    toAnswer: own.flatMap((t) => t.toAnswer ?? []),
    toDo: own.flatMap((t) => t.toDo ?? []),
    regattas,
    following,
    latest: results.find((r) => !shown(r.regatta)) ?? null,
    startedAs: profile?.started_as ?? null,
  }
}
