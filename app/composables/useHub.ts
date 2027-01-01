import type { InjectionKey, Ref } from 'vue'
import type { Hub, HubChannel, HubStreamEvent } from '~~/shared/types/hub'

interface HubContext {
  data: Ref<Hub>
  /** The team's slug, for the calls in services/hub.ts */
  team: Ref<string>
  /** Base page URL: /hub/{team} */
  base: Ref<string>
  refresh: () => Promise<void>
  /** Everything in a channel up to this message has been read. */
  markRead: (channelId: number, messageId: number) => void
  /** Hear about live updates while the calling component is mounted. */
  onUpdate: (handler: (event: HubStreamEvent) => void) => void
}

const key: InjectionKey<HubContext> = Symbol('team-hub')

export const provideHub = (ctx: HubContext) => provide(key, ctx)

/** The hub loaded by pages/hub/[team].vue, for its child pages and their components. */
export function useHub(): HubContext {
  const ctx = inject(key)
  if (!ctx) throw new Error('useHub() outside the team hub')
  return ctx
}

/** How many of a channel's messages to point out: in one that's muted only pings, or none. */
export const pointedOut = (c: HubChannel) => (c.archived || c.level === 'none' ? 0 : c.level === 'pings' ? c.pinged : c.unread)
/** The same over all channels, for the Chat tab. `pinged`: some of it is for this user in particular. */
export const unreadIn = (channels: HubChannel[]) => ({
  count: channels.reduce((n, c) => n + pointedOut(c), 0),
  pinged: channels.some((c) => pointedOut(c) && c.pinged),
})
