/** The devices that get notifications, and the channels people have muted. */
import type { ChannelLevel } from '../../../shared/types/hub'
import { query, queryOne } from '../../utils/db'
import { list } from '../statements'
import { channelReaders } from './hubChannels'

export interface PushDevice {
  sessionId: string
  userId: string
  endpoint: string
  p256dh: string
  auth: string
}

/** Send to this browser from now on. It has one address, and an address is one browser's, whoever used it before. */
export function saveDevice(device: Omit<PushDevice, 'userId'>) {
  return query('REPLACE INTO push_devices (session_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)', [
    device.sessionId, device.endpoint, device.p256dh, device.auth,
  ])
}

export const removeDevice = (sessionId: string) => query('DELETE FROM push_devices WHERE session_id = ?', [sessionId])

/** A push service says the browser no longer wants them. It may have a new address by now, which stays. */
export const dropEndpoint = (endpoint: string) => query('DELETE FROM push_devices WHERE endpoint = ?', [endpoint])

/** Whether this user gets notifications on any device. */
export async function hasDevice(userId: string): Promise<boolean> {
  return !!(await queryOne('SELECT 1 FROM push_devices d JOIN `session` s ON s.id = d.session_id WHERE s.userId = ? LIMIT 1', [userId]))
}

const DEVICES = `SELECT d.session_id AS sessionId, s.userId, d.endpoint, d.p256dh, d.auth
  FROM push_devices d JOIN \`session\` s ON s.id = d.session_id`

/** All the devices of these people. */
export const devicesOf = (userIds: string[]) => query<PushDevice>(`${DEVICES} WHERE s.userId IN (?)`, [list(userIds)])

/** The devices of everyone who can read a channel now, with what each person wants to hear of it. Not its author's, nor those of people who want nothing. */
export async function devicesForChannel(teamId: number, channelId: number, authorId: string): Promise<(PushDevice & { level: ChannelLevel })[]> {
  const devices = await query<PushDevice>(
    `${DEVICES}
      WHERE s.userId <> ?
        AND (s.userId IN (SELECT m.user_id FROM team_managers m WHERE m.team_id = ?)
             OR s.userId IN (SELECT sa.user_id FROM sailors sa WHERE sa.team_id = ? AND sa.user_id IS NOT NULL))`,
    [authorId, teamId, teamId],
  )
  const users = [...new Set(devices.map((d) => d.userId))]
  const [readers, mutes] = await Promise.all([
    channelReaders(channelId, users),
    query<{ user_id: string; but_pings: 0 | 1 }>('SELECT user_id, but_pings FROM hub_channel_mutes WHERE channel_id = ?', [channelId]),
  ])
  const quiet = new Map(mutes.map((m) => [m.user_id, m.but_pings ? ('pings' as const) : ('none' as const)]))
  return devices.filter((d) => readers.includes(d.userId)).map((d) => ({ ...d, level: quiet.get(d.userId) ?? 'all' }))
}

/** Which of these people haven't read a message yet. Nobody, once it's deleted. */
export async function stillUnread(messageId: number, userIds: string[]): Promise<Set<string>> {
  const rows = await query<{ id: string }>(
    `SELECT u.id FROM hub_messages m JOIN \`user\` u ON u.id IN (?)
       LEFT JOIN hub_reads r ON r.channel_id = m.channel_id AND r.user_id = u.id
      WHERE m.id = ? AND m.deleted_at IS NULL AND COALESCE(r.last_message_id, 0) < m.id`,
    [userIds, messageId],
  )
  return new Set(rows.map((r) => r.id))
}

/** What someone's devices say about a channel. */
export function setLevel(channelId: number, userId: string, level: ChannelLevel) {
  return level === 'all'
    ? query('DELETE FROM hub_channel_mutes WHERE channel_id = ? AND user_id = ?', [channelId, userId])
    : query('INSERT INTO hub_channel_mutes (channel_id, user_id, but_pings) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE but_pings = VALUES(but_pings)', [channelId, userId, level === 'pings'])
}
