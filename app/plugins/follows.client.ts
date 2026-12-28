import { KEPT_FOLLOWS_KEY } from '~~/shared/utils/keptFollows'

/** Reads who this browser follows without an account once the page is up, and keeps up with other tabs. */
export default defineNuxtPlugin((nuxtApp) => {
  const me = useMe()
  const kept = useKeptFollows()
  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    kept.read()
    moveFollowsToAccount()
    window.addEventListener('storage', (e) => {
      if (e.key !== KEPT_FOLLOWS_KEY && e.key !== null) return
      const had = kept.sailors.value.length
      kept.read()
      if (me.value.user) moveFollowsToAccount()
      // An emptied list usually means that someone logged in in the other tab.
      else if (had && !kept.sailors.value.length) refreshMe()
    })
  })
})
