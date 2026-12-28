import type { FollowedBoat } from '~~/shared/types/api'
import { followedBoats, keptBoats, type RegattaKey } from '~/services/regattas'

/**
 * Which boats at a regatta have sailors the visitor follows, on their account or in this browser. Asked for
 * from the browser only, and only while `live`. `refresh` it with the page: crews are posted during the day.
 */
export function useFollowedBoats(regatta: MaybeRefOrGetter<RegattaKey>, live: MaybeRefOrGetter<boolean>) {
  const me = useMe()
  const { sailors, ready, kept } = useFollows()
  const boats = shallowRef<FollowedBoat[]>([])
  const wanted = computed(() => (toValue(live) && ready.value ? sailors.value.join() : ''))

  async function refresh() {
    if (!wanted.value) {
      boats.value = []
      return
    }
    const asked = wanted.value
    try {
      if (me.value.user) {
        const answer = await followedBoats(toValue(regatta))
        if (asked === wanted.value) boats.value = answer.boats
      } else {
        const answer = await keptBoats(toValue(regatta), [...sailors.value])
        if (asked === wanted.value) boats.value = answer.boats
        kept.correct(answer.now)
      }
    } catch {
      // Nothing is highlighted, or what was stays.
    }
  }
  onMounted(() => watch(wanted, refresh, { immediate: true }))

  return { boats, refresh }
}
