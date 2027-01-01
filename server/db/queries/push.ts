/** The devices that get notifications, and the channels people have muted. */
import { query, queryOne } from '../../utils/db'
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

/** The devices to tell about a message: of everyone who can read its channel now and hasn't muted it, but not its author. */
export async function devicesForChannel(teamId: number, channelId: number, authorId: string): Promise<PushDevice[]> {
  const devices = await query<PushDevice>(
    `SELECT d.session_id AS sessionId, s.userId, d.endpoint, d.p256dh, d.auth
       FROM push_devices d JOIN \`session\` s ON s.id = d.session_id
      WHERE s.userId <> ?
        AND (s.userId IN (SELECT m.user_id FROM team_managers m WHERE m.team_id = ?)
             OR s.userId IN (SELECT sa.user_id FROM sailors sa WHERE sa.team_id = ? AND sa.user_id IS NOT NULL))
        AND NOT EXISTS(SELECT 1 FROM hub_channel_mutes x WHERE x.channel_id = ? AND x.user_id = s.userId)`,
    [authorId, teamId, teamId, channelId],
  )
  const readers = new Set(await channelReaders(channelId, [...new Set(devices.map((d) => d.userId))]))
  return devices.filter((d) => readers.has(d.userId))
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

export function setMuted(channelId: number, userId: string, muted: boolean) {
  return query(
    muted ? 'INSERT IGNORE INTO hub_channel_mutes (channel_id, user_id) VALUES (?, ?)' : 'DELETE FROM hub_channel_mutes WHERE channel_id = ? AND user_id = ?',
    [channelId, userId],
  )
}
