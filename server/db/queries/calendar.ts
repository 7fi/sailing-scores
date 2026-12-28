/**
 * Someone's private calendar feed: its address (server/calendar/address.ts), and what's in it. The program asking has only
 * the address, so what its owner may see is worked out again every time.
 */
import type { CalendarTeam } from '../../../shared/types/api'
import { addDays, todayIn } from '../../../shared/utils/weekend'
import { newCalendarKey } from '../../calendar/address'
import { hubEntry, publicEntry } from '../../calendar/entries'
import type { Calendar, CalendarEntry } from '../../calendar/ics'
import { clockOf, type Clock } from '../../notifications/rules'
import { exec, query, queryOne } from '../../utils/db'
import { teamsOf } from './hub'
import { addTeamRegattas, hubEvents, TEAM_REGATTAS } from './hubEvents'
import { summariesByIds } from './regattas'
import { teamStandings } from './schedule'

/** Events stay in the feed this long after they're over: programs drop what's gone from it. */
const KEEP_DAYS = 60

// ---------------------------------------------------------------- the address

/** The key of the user's calendar, made the first time. */
export async function calendarKey(userId: string): Promise<string> {
  await exec('INSERT IGNORE INTO calendar_feeds (user_id, feed_key, created_at) VALUES (?, ?, UTC_TIMESTAMP())', [userId, newCalendarKey()])
  return (await queryOne<{ feed_key: string }>('SELECT feed_key FROM calendar_feeds WHERE user_id = ?', [userId]))!.feed_key
}

/** Give the calendar a new address. The old one stops working. */
export async function replaceCalendarKey(userId: string) {
  await exec('UPDATE calendar_feeds SET feed_key = ?, created_at = UTC_TIMESTAMP() WHERE user_id = ?', [newCalendarKey(), userId])
}

export const calendarOwner = async (key: string) =>
  (await queryOne<{ user_id: string }>('SELECT user_id FROM calendar_feeds WHERE feed_key = ?', [key]))?.user_id ?? null

// ---------------------------------------------------------------- what's in it

type Team = Awaited<ReturnType<typeof teamsOf>>[number]

export const calendarTeams = async (userId: string): Promise<CalendarTeam[]> =>
  (await teamsOf(userId)).map(({ slug, schoolName, hub }) => ({ slug, schoolName, hub }))

/** The schedule is read again every 6 hours, and doesn't say what changed when, so each reading may have. */
const CHANGED = (own: string) => `GREATEST(${own}, COALESCE(r.updated_at, ${own}), COALESCE(sc.read_at, ${own}))`

interface Feed {
  clock: Clock
  site: string
}
type Context = Parameters<typeof hubEntry>[4]

async function hubEntries(team: Team, userId: string, context: Context, site: Clock, from: string): Promise<CalendarEntry[]> {
  const clock = clockOf(team, site)
  await addTeamRegattas(team.id)
  const all = await hubEvents(team.id, { userId, manager: team.manager, clock }, from, null)
  // A sailor's calendar has what they're on the roster or in the lineup for. Until a regatta's roster is picked, it may be them.
  const events = team.manager ? all : all.filter((e) => e.onRoster || e.place || (e.regatta && !e.rosterCount))
  if (!events.length) return []
  const more = await query<{ id: number; notes: string | null; changed: Date }>(
    `SELECT e.id, IF(e.planning AND NOT ?, NULL, e.notes) AS notes, ${CHANGED('e.updated_at')} AS changed
       FROM hub_events e LEFT JOIN regattas r ON r.id = e.regatta_id LEFT JOIN regatta_schedules sc ON sc.regatta_id = r.id
      WHERE e.id IN (?)`,
    [team.manager, events.map((e) => e.id)],
  )
  const moreOf = new Map(more.map((m) => [m.id, m]))
  return events.flatMap((e) => (moreOf.has(e.id) ? [hubEntry(e, moreOf.get(e.id)!, team.slug, clock.timeZone, context)] : []))
}

/** The regattas of a team that doesn't use the hub, from what's public. */
async function publicEntries(team: Team, context: Context, from: string): Promise<CalendarEntry[]> {
  const rows = await query<{ id: number; changed: Date }>(
    `SELECT r.id, ${CHANGED('r.updated_at')} AS changed
       FROM regattas r LEFT JOIN regatta_schedules sc ON sc.regatta_id = r.id
      WHERE r.start_date >= ? AND ${TEAM_REGATTAS}
      ORDER BY r.start_date, r.name`,
    [from, team.id, team.id, team.id],
  )
  const ids = rows.map((r) => r.id)
  const [summaries, standings] = await Promise.all([summariesByIds(ids), teamStandings(team.id, ids)])
  return rows.map((r) => publicEntry(summaries.get(r.id)!, standings.get(r.id) ?? null, r.changed, context))
}

const NOTHING = "There's nothing to show: you're not on a team here, or its season hasn't got a roster with you on it yet."

export async function calendarOf(userId: string, { clock, site }: Feed): Promise<Calendar> {
  const teams = await teamsOf(userId)
  const from = addDays(todayIn(clock.timeZone, clock.now), -KEEP_DAYS)
  const entries = await Promise.all(
    teams.map((team) => {
      const context = { site, team: teams.length > 1 ? team.schoolName : null }
      return team.hub ? hubEntries(team, userId, context, clock, from) : publicEntries(team, context, from)
    }),
  )
  const without = teams.filter((t) => !t.hub).map((t) => t.schoolName)
  return {
    name: teams.length === 1 ? `${teams[0]!.schoolName} sailing` : 'Sailing',
    about: !teams.length
      ? NOTHING
      : without.length
        ? `Only regattas for ${without.join(' and ')}: practices and other events need the team's private pages, which are off.`
        : 'Practices, events and regattas from Sailing Scores.',
    entries: entries.flat(),
  }
}
