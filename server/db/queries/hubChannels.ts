/** The team hub's chat: channels, who can read them, and messages. */
import type { HubChannel, HubMessage, HubMessagePage, HubPerson } from '../../../shared/types/hub'
import type { HubChannelInput } from '../../../shared/validation/schemas'
import { connExec, exec, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { isListed, isManager, isMember, isOnRoster, isSailorGoing, listedPeople, peopleByKey, setPeople } from './hub'

const PAGE = 50

/** Channels `c` with their event `e` and its regatta `r`, for the user `u`. */
const FROM = `hub_channels c
  LEFT JOIN hub_events e ON e.id = c.event_id
  LEFT JOIN regattas r ON r.id = e.regatta_id`

/**
 * Whether `u`, someone on the team, can read `c`. The one place this is decided.
 * A channel: everyone, or only the people in it; a manager who isn't in it can't.
 * An event's chat: its roster and the team's managers, and only they while they're planning a regatta.
 * A regatta's sailors-only chat: the sailors on its roster, but no coach.
 */
const CAN_READ = `IF(c.event_id IS NULL,
  c.everyone OR ${isListed('hub_channel_members', 'c.id', 'u.id')},
  e.removed_at IS NULL AND IF(c.sailors_only, ${isSailorGoing('e', 'u.id')}, ${isManager('c.team_id', 'u.id')} OR ${isOnRoster('e', 'u.id')}))`

/** An event's chat is listed once it has messages, until two weeks after the event. */
const RECENT_DAYS = 14

interface ChannelRow {
  id: number
  name: string
  event_id: number | null
  sailors_only: 0 | 1
  start_date: string | null
  end_date: string | null
  everyone: 0 | 1
  archived: 0 | 1
  can_read: 0 | 1
  unread: number
  muted: 0 | 1
}

const CHANNEL_COLUMNS = `c.id, COALESCE(c.name, e.title, r.name) AS name, c.event_id, c.sailors_only,
  COALESCE(e.start_date, r.start_date) AS start_date, COALESCE(e.end_date, r.end_date) AS end_date,
  IF(c.event_id IS NULL, c.everyone, e.everyone) AS everyone, c.archived_at IS NOT NULL AS archived, ${CAN_READ} AS can_read,
  EXISTS(SELECT 1 FROM hub_channel_mutes mu WHERE mu.channel_id = c.id AND mu.user_id = u.id) AS muted`

const toChannel = (c: ChannelRow): HubChannel => ({
  id: c.id,
  name: c.name,
  event: c.event_id ? { id: c.event_id, startDate: c.start_date!, endDate: c.end_date! } : null,
  sailorsOnly: !!c.sailors_only,
  everyone: !!c.everyone,
  archived: !!c.archived,
  canRead: !!c.can_read,
  unread: c.can_read ? c.unread : 0,
  muted: !!c.muted,
})

/** The channels to list for someone on the team. Managers also get the private ones they aren't in, to look after. */
export async function hubChannels(teamId: number, userId: string, manager: boolean): Promise<HubChannel[]> {
  const rows = await query<ChannelRow & { last_id: number | null }>(
    `SELECT ${CHANNEL_COLUMNS},
            (SELECT MAX(m.id) FROM hub_messages m WHERE m.channel_id = c.id) AS last_id,
            (SELECT COUNT(*) FROM hub_messages m
              WHERE m.channel_id = c.id AND m.id > COALESCE(rd.last_message_id, 0)
                AND m.deleted_at IS NULL AND NOT (m.user_id <=> u.id)) AS unread
       FROM ${FROM} JOIN \`user\` u ON u.id = ?
       LEFT JOIN hub_reads rd ON rd.channel_id = c.id AND rd.user_id = u.id
      WHERE c.team_id = ?
     HAVING IF(event_id IS NULL, can_read OR ?, can_read AND last_id AND (unread OR end_date >= CURRENT_DATE() - INTERVAL ? DAY))
      ORDER BY event_id IS NOT NULL, start_date, name, sailors_only`,
    [userId, teamId, manager, RECENT_DAYS],
  )
  return rows.map(toChannel)
}

/** One of the team's channels as this user sees it, or 404. Whether they can read it is up to the caller to check. */
export async function hubChannel(teamId: number, channelId: number, userId: string): Promise<HubChannel> {
  const row = await queryOne<ChannelRow>(
    `SELECT ${CHANNEL_COLUMNS}, 0 AS unread FROM ${FROM} JOIN \`user\` u ON u.id = ? WHERE c.id = ? AND c.team_id = ?`,
    [userId, channelId, teamId],
  )
  if (!row) notFound('Channel')
  return toChannel(row)
}

/**
 * Everything a request about one channel needs, in one query because chat waits on it: the team, the
 * channel, and who the user is there. Null unless the hub is on and they're on the team and can read it.
 */
export async function openChannel(teamSlug: string, channelId: number, userId: string) {
  const row = await queryOne<ChannelRow & { team_id: number; manager: 0 | 1; user_slug: string | null }>(
    `SELECT ${CHANNEL_COLUMNS}, 0 AS unread, c.team_id, ${isManager('c.team_id', 'u.id')} AS manager,
            (SELECT s.slug FROM sailors s WHERE s.user_id = u.id) AS user_slug
       FROM ${FROM}
       JOIN teams t ON t.id = c.team_id
       JOIN team_hubs h ON h.team_id = c.team_id AND h.enabled
       JOIN \`user\` u ON u.id = ?
      WHERE c.id = ? AND t.slug = ? AND ${isMember('c.team_id', 'u.id')}`,
    [userId, channelId, teamSlug],
  )
  if (!row?.can_read) return null
  return { team: { id: row.team_id, slug: teamSlug }, manager: !!row.manager, userSlug: row.user_slug, channel: toChannel(row) }
}

/**
 * A regatta's sailors-only chat, made the first time one of them opens the event. Null for a team whose managers are all
 * captains: there's no coach to leave out.
 */
export async function sailorsChannel(teamId: number, eventId: number): Promise<number | null> {
  const find = () => queryOne<{ id: number }>('SELECT id FROM hub_channels WHERE event_id = ? AND sailors_only', [eventId])
  const found = await find()
  if (found) return found.id
  await query(
    `INSERT IGNORE INTO hub_channels (team_id, event_id, sailors_only)
     SELECT ?, ?, TRUE FROM DUAL WHERE EXISTS(SELECT 1 FROM team_managers m WHERE m.team_id = ? AND m.role <> 'captain')`,
    [teamId, eventId, teamId],
  )
  return (await find())?.id ?? null
}

/** Which of these users can read a channel right now: checked for every message sent live. */
export async function channelReaders(channelId: number, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return []
  const rows = await query<{ id: string }>(
    `SELECT u.id FROM ${FROM}
       JOIN team_hubs h ON h.team_id = c.team_id AND h.enabled
       JOIN \`user\` u ON u.id IN (?)
      WHERE c.id = ? AND ${isMember('c.team_id', 'u.id')} AND ${CAN_READ}`,
    [userIds, channelId],
  )
  return rows.map((r) => r.id)
}

// ---------------------------------------------------------------- creating and editing

async function checkName(teamId: number, name: string, exceptId = 0) {
  const taken = await queryOne(
    'SELECT 1 FROM hub_channels WHERE team_id = ? AND name = ? AND archived_at IS NULL AND id <> ?',
    [teamId, name, exceptId],
  )
  if (taken) fail(409, `There's already a channel called ${name}.`)
}

/** Create a channel. Whoever creates a private one is in it. */
export async function createChannel(teamId: number, userId: string, input: HubChannelInput, people: HubPerson[]) {
  await checkName(teamId, input.name)
  const members = input.everyone ? [] : peopleByKey([...input.people, ...people.filter((p) => p.userId === userId).map((p) => p.key)], people)
  return withTransaction(async (conn) => {
    const { insertId } = await connExec(conn, 'INSERT INTO hub_channels (team_id, name, everyone, created_by) VALUES (?, ?, ?, ?)', [
      teamId,
      input.name,
      input.everyone,
      userId,
    ])
    await setPeople(conn, 'hub_channel_members', [insertId], members)
    return { id: insertId }
  })
}

export async function updateChannel(teamId: number, channelId: number, input: HubChannelInput, people: HubPerson[]) {
  await checkName(teamId, input.name, channelId)
  const members = input.everyone ? [] : peopleByKey(input.people, people, await listedPeople('hub_channel_members', channelId, people))
  if (!input.everyone && !members.length) fail(422, 'Choose at least one person, or archive the channel.')
  await withTransaction(async (conn) => {
    await connExec(conn, 'UPDATE hub_channels SET name = ?, everyone = ? WHERE id = ?', [input.name, input.everyone, channelId])
    await setPeople(conn, 'hub_channel_members', [channelId], members)
  })
}

export async function setArchived(teamId: number, channel: HubChannel, archived: boolean) {
  if (!archived) await checkName(teamId, channel.name, channel.id)
  await query('UPDATE hub_channels SET archived_at = IF(?, COALESCE(archived_at, NOW()), NULL) WHERE id = ?', [archived, channel.id])
}

// ---------------------------------------------------------------- messages

interface MessageRow {
  id: number
  channel_id: number
  user_id: string | null
  author: string | null
  slug: string | null
  body: string
  created_at: Date
  edited_at: Date | null
  deleted_at: Date | null
}

const MESSAGES = `SELECT m.id, m.channel_id, m.user_id, u.name AS author, s.slug,
         m.body, m.created_at, m.edited_at, m.deleted_at
    FROM hub_messages m
    LEFT JOIN \`user\` u ON u.id = m.user_id
    LEFT JOIN sailors s ON s.user_id = m.user_id`

const toMessage = (m: MessageRow): HubMessage => ({
  id: m.id,
  channelId: m.channel_id,
  author: m.user_id ? { userId: m.user_id, name: m.author!, slug: m.slug } : null,
  body: m.body,
  createdAt: m.created_at.toISOString(),
  editedAt: m.edited_at?.toISOString() ?? null,
  deleted: !!m.deleted_at,
})

/** The latest messages, or the ones before a message. */
export async function channelMessages(channelId: number, before: number | null): Promise<HubMessagePage> {
  const rows = await query<MessageRow>(
    `${MESSAGES} WHERE m.channel_id = ? ${before ? 'AND m.id < ?' : ''} ORDER BY m.id DESC LIMIT ${PAGE + 1}`,
    before ? [channelId, before] : [channelId],
  )
  return { messages: rows.slice(0, PAGE).reverse().map(toMessage), more: rows.length > PAGE }
}

/** A message in a channel, or 404 if it isn't there or has been deleted. */
export async function channelMessage(channelId: number, messageId: number): Promise<HubMessage> {
  const row = await queryOne<MessageRow>(`${MESSAGES} WHERE m.id = ? AND m.channel_id = ?`, [messageId, channelId])
  if (!row || row.deleted_at) notFound('Message')
  return toMessage(row)
}

/** Save a message. What it looks like is already known, so it isn't read back. */
export async function addMessage(channelId: number, author: NonNullable<HubMessage['author']>, body: string): Promise<HubMessage> {
  const now = new Date()
  const { insertId } = await exec('INSERT INTO hub_messages (channel_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', [
    channelId,
    author.userId,
    body,
    now,
  ])
  return { id: insertId, channelId, author, body, createdAt: now.toISOString(), editedAt: null, deleted: false }
}

export async function editMessage(message: HubMessage, body: string): Promise<HubMessage> {
  const now = new Date()
  const { affectedRows } = await exec('UPDATE hub_messages SET body = ?, edited_at = ? WHERE id = ? AND deleted_at IS NULL', [body, now, message.id])
  if (!affectedRows) notFound('Message')
  return { ...message, body, editedAt: now.toISOString() }
}

/** Delete a message: its text is gone for good, and the chat shows that something was deleted. */
export async function deleteMessage(message: HubMessage): Promise<HubMessage> {
  await query("UPDATE hub_messages SET body = '', deleted_at = NOW(3) WHERE id = ?", [message.id])
  return { ...message, body: '', deleted: true }
}

/** Everything up to this message has been read. */
export async function markRead(channelId: number, userId: string, messageId: number) {
  await query(
    `INSERT INTO hub_reads (channel_id, user_id, last_message_id) VALUES (?, ?, ?) AS new
     ON DUPLICATE KEY UPDATE last_message_id = GREATEST(hub_reads.last_message_id, new.last_message_id)`,
    [channelId, userId, messageId],
  )
}
