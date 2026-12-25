import type { InjectionKey, Ref } from 'vue'
import type { Hub, HubStreamEvent } from '~~/shared/types/hub'

interface HubContext {
  data: Ref<Hub>
  /** The team's slug, for the calls in services/hub.ts */
  team: Ref<string>
  /** Base page URL: /teams/{team}/hub */
  base: Ref<string>
  refresh: () => Promise<void>
  /** Everything in a channel up to this message has been read. */
  markRead: (channelId: number, messageId: number) => void
  /** Hear about live updates while the calling component is mounted. */
  onUpdate: (handler: (event: HubStreamEvent) => void) => void
}

const key: InjectionKey<HubContext> = Symbol('team-hub')

export const provideHub = (ctx: HubContext) => provide(key, ctx)

/** The hub loaded by pages/teams/[team]/hub.vue, for its child pages and their components. */
export function useHub(): HubContext {
  const ctx = inject(key)
  if (!ctx) throw new Error('useHub() outside the team hub')
  return ctx
}
