import type { InjectionKey, Ref } from 'vue'
import type { ManageRegatta } from '~~/shared/types/api'

interface ManageContext {
  data: Ref<ManageRegatta>
  /** Base API URL: /api/manage/regattas/{season}/{slug} */
  api: Ref<string>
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
