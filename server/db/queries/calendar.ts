/**
 * Someone's private calendar feed: its address (server/calendar/address.ts), and what's in it. The program asking has only
 * the address, so what its owner may see is worked out again every time.
 */
import type { CalendarTeam } from '../../../shared/types/api'
import { teamZone } from '../../../shared/utils/teamZone'
import { addDays, todayIn } from '../../../shared/utils/weekend'
import { newCalendarKey } from '../../calendar/address'
import { hubEntry, publicEntry } from '../../calendar/entries'
import type { Calendar, CalendarEntry } from '../../calendar/ics'
import type { Clock } from '../../notifications/rules'
import { exec, query, queryOne } from '../../utils/db'
import { isManager, isMember } from './hub'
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

/** The teams whose events or regattas are in someone's calendar: those they manage or sail for now, with the hub or without. */
async function teamsOf(userId: string) {
  const rows = await query<{ id: number; slug: string; school_name: string; conference: string | null; hub: 0 | 1; manager: 0 | 1 }>(
    `SELECT t.id, t.slug, t.school_name, c.abbreviation AS conference, COALESCE(h.enabled, 0) AS hub, ${isManager('t.id', 'u.id')} AS manager
       FROM \`user\` u
       JOIN teams t ON t.id IN (SELECT m.team_id FROM team_managers m WHERE m.user_id = u.id UNION SELECT s.team_id FROM sailors s WHERE s.user_id = u.id)
       LEFT JOIN conferences c ON c.id = t.conference_id
       LEFT JOIN team_hubs h ON h.team_id = t.id
      WHERE u.id = ? AND ${isMember('t.id', 'u.id')}
      ORDER BY t.school_name`,
    [userId],
  )
  return rows.map((r) => ({ id: r.id, slug: r.slug, schoolName: r.school_name, conference: r.conference, hub: !!r.hub, manager: !!r.manager }))
}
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

async function hubEntries(team: Team, userId: string, context: Context, clock: Clock, from: string): Promise<CalendarEntry[]> {
  await addTeamRegattas(team.id)
  const all = await hubEvents(team.id, { userId, manager: team.manager, clock }, from, null)
  // A sailor's calendar has what they're on the roster for. Until a regatta's roster is picked, it may be them.
  const events = team.manager ? all : all.filter((e) => e.onRoster || (e.regatta && !e.rosterCount))
  if (!events.length) return []
  const more = await query<{ id: number; notes: string | null; changed: Date }>(
    `SELECT e.id, e.notes, ${CHANGED('e.updated_at')} AS changed
       FROM hub_events e LEFT JOIN regattas r ON r.id = e.regatta_id LEFT JOIN regatta_schedules sc ON sc.regatta_id = r.id
      WHERE e.id IN (?)`,
    [events.map((e) => e.id)],
  )
  const moreOf = new Map(more.map((m) => [m.id, m]))
  const zone = teamZone(team, clock.timeZone)
  return events.flatMap((e) => (moreOf.has(e.id) ? [hubEntry(e, moreOf.get(e.id)!, team.slug, zone, context)] : []))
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
