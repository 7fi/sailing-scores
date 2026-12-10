import type { InjectionKey, Ref } from 'vue'
import type { ManageRegatta } from '~~/shared/types/api'
import type { RegattaKey } from '~/services/regattas'

interface ManageContext {
  data: Ref<ManageRegatta>
  /** The regatta's season and slug, for the calls in services/scoring.ts */
  key: Ref<RegattaKey>
  /** Base page URL: /{season}/{slug} */
  base: Ref<string>
  refresh: () => Promise<void>
}

const key: InjectionKey<ManageContext> = Symbol('manage-regatta')

export const provideManageRegatta = (ctx: ManageContext) => provide(key, ctx)

/** The regatta loaded by pages/[season]/[regatta]/manage.vue, for its child pages. */
export function useManageRegatta(): ManageContext {
  const ctx = inject(key)
  if (!ctx) throw new Error('useManageRegatta() outside the manage pages')
  return ctx
}
