import type { NotificationChoices } from '../../shared/types/api'
import type { ChannelLevel, HubChannel, HubMessage } from '../../shared/types/hub'
import type { PushNotice } from '../../shared/types/push'
import { pings } from '../../shared/utils/pings'

/** Phones show about four lines, and a push service takes 4 KB in all. */
const BODY_MAX = 300

const cut = (text: string) => {
  const letters = [...text]
  return letters.length > BODY_MAX ? `${letters.slice(0, BODY_MAX).join('').trimEnd()}…` : text
}

/** Whether someone's devices say that a message arrived. Everyone who wants to hear of messages hears of their pings too. */
export function hears(message: HubMessage, userId: string, level: ChannelLevel, { on, kinds }: NotificationChoices['push']): boolean {
  if (!on || level === 'none') return false
  return (level === 'all' && kinds.messages) || (kinds.pings && pings(message.pings, userId))
}

/** What a new message looks like as a notification for this user. */
export function chatNotice(team: string, channel: Pick<HubChannel, 'id' | 'name' | 'sailorsOnly'>, message: HubMessage, userId: string): PushNotice {
  const where = channel.sailorsOnly ? `${channel.name} (sailors only)` : channel.name
  const who = message.author?.name ?? 'Someone'
  return {
    title: pings(message.pings, userId) ? `${who} pinged ${message.pings.people.some((p) => p.userId === userId) ? 'you' : 'everyone'} in ${where}` : where,
    body: `${who}: ${cut(message.body.replace(/\s+/g, ' '))}`,
    url: `/hub/${team}/chat/${channel.id}`,
    tag: `chat-${channel.id}`,
    stack: true,
    order: message.id,
  }
}
