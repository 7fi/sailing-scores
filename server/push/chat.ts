import type { HubChannel, HubMessage } from '../../shared/types/hub'
import type { PushNotice } from '../../shared/types/push'

/** Phones show about four lines, and a push service takes 4 KB in all. */
const BODY_MAX = 300

const cut = (text: string) => {
  const letters = [...text]
  return letters.length > BODY_MAX ? `${letters.slice(0, BODY_MAX).join('').trimEnd()}…` : text
}

/** What a new message looks like as a notification. */
export function chatNotice(team: string, channel: Pick<HubChannel, 'id' | 'name' | 'sailorsOnly'>, message: HubMessage): PushNotice {
  return {
    title: channel.sailorsOnly ? `${channel.name} (sailors only)` : channel.name,
    body: `${message.author?.name ?? 'Someone'}: ${cut(message.body.replace(/\s+/g, ' '))}`,
    url: `/hub/${team}/chat/${channel.id}`,
    tag: `chat-${channel.id}`,
    order: message.id,
  }
}
