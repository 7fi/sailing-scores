import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { ManageRegatta } from '~~/shared/types/api'
import type { RegattaKey } from '~/services/regattas'
import type { RaceDrafts } from './useRaceDrafts'
import type { TeamRaceDrafts } from './useTeamRaceDrafts'

interface ManageContext {
  data: Ref<ManageRegatta>
  /** The regatta's season and slug, for the calls in services/scoring.ts */
  key: Ref<RegattaKey>
  /** Base page URL: /{season}/{slug} */
  base: Ref<string>
  /** Load it again. False if the site couldn't be reached, which leaves the page as it was. */
  refresh: () => Promise<boolean>
  /** Nothing can be changed (except the rotation, on a techscore regatta): it's final, or scored on techscore. */
  locked: ComputedRef<boolean>
  /** Finishes typed in on this device and not saved yet. */
  drafts: RaceDrafts
  /** The same for team racing's results. */
  teamDrafts: TeamRaceDrafts
}

const key: InjectionKey<ManageContext> = Symbol('manage-regatta')

export const provideManageRegatta = (ctx: ManageContext) => provide(key, ctx)

/** The regatta loaded by pages/[season]/[regatta]/manage.vue, for its child pages. */
export function useManageRegatta(): ManageContext {
  const ctx = inject(key)
  if (!ctx) throw new Error('useManageRegatta() outside the manage pages')
  return ctx
}
