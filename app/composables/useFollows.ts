import type { ForKept } from '~~/shared/types/api'
import { followAll } from '~/services/profiles'
import { KEPT_FOLLOWS_KEY, KEPT_FOLLOWS_SCRIPT, correctFollows, parseKeptFollows, withFollow, type KeptFollows } from '~~/shared/utils/keptFollows'

/**
 * The sailors someone without an account follows, kept in this browser's local storage. The server doesn't have
 * the list, so pages are rendered without it and `ready` turns true once the browser has read it
 * (plugins/follows.client.ts), after the page has taken over the server's HTML.
 */
export function useKeptFollows() {
  const sailors = useState<string[]>('kept-follows', () => [])
  const ready = useState('kept-follows-ready', () => false)

  const stored = (): KeptFollows => {
    try {
      return parseKeptFollows(localStorage.getItem(KEPT_FOLLOWS_KEY))
    } catch {
      return { sailors: [] }
    }
  }
  function read() {
    sailors.value = stored().sailors
    ready.value = true
    // For the `follows` variant (main.css), as makeRoomForFollows does before the page is drawn.
    document.documentElement.toggleAttribute('data-follows', sailors.value.length > 0)
  }
  /** Whether the browser took it. Each change starts from what's stored, since another tab may have changed it too. */
  function write(kept: KeptFollows) {
    try {
      if (kept.sailors.length) localStorage.setItem(KEPT_FOLLOWS_KEY, JSON.stringify(kept))
      else localStorage.removeItem(KEPT_FOLLOWS_KEY)
    } catch {
      return false
    }
    read()
    return true
  }

  /** Follow a sailor or stop. Resolves to why it didn't work, or null. */
  function set(slug: string, on: boolean): 'full' | 'blocked' | null {
    const kept = stored()
    const next = withFollow(kept.sailors, slug, on)
    if (!next) return 'full'
    return write({ ...kept, sailors: next }) ? null : 'blocked'
  }
  /** Follow merged sailors as who they are now, and forget those the site doesn't know. */
  function correct(now: Record<string, string | null>) {
    const kept = stored()
    const next = correctFollows(kept.sailors, now)
    if (next.join() !== kept.sailors.join()) write({ ...kept, sailors: next })
  }
  /** How tall their list on the home page is, for the next visit. */
  function rememberHeight(height: number) {
    const kept = stored()
    if (kept.sailors.length && kept.height !== height) write({ ...kept, height })
  }
  const forget = (gone: string[]) => {
    const kept = stored()
    return write({ ...kept, sailors: kept.sailors.filter((s) => !gone.includes(s)) })
  }
  return { sailors: readonly(sailors) as Readonly<Ref<string[]>>, ready: readonly(ready), read, stored, set, correct, rememberHeight, forget }
}

/** Who the visitor follows: on their account, or in this browser without one. */
export function useFollows() {
  const me = useMe()
  const kept = useKeptFollows()
  return {
    sailors: computed(() => (me.value.user ? me.value.following : kept.sailors.value)),
    /** False until the browser has read its list. */
    ready: computed(() => !!me.value.user || kept.ready.value),
    kept,
  }
}

/**
 * What the site knows about the sailors followed in this browser: null while nobody is, for someone with an
 * account, and until it has answered. It's asked again when the list changes. Await it where the page should
 * wait: that's only when moving between pages, since a page from the server doesn't have the list.
 */
export function useForKept<T>(request: (sailors: string[]) => Promise<ForKept<T>>) {
  const me = useMe()
  const kept = useKeptFollows()
  const data = shallowRef<T | null>(null)
  const failed = ref(false)
  let asked = ''

  async function refresh() {
    const sailors = kept.sailors.value
    const asking = (asked = sailors.join())
    // Someone who has just stopped following the last one still gets an answer, for the page they're on.
    if (me.value.user || (!sailors.length && !data.value)) {
      data.value = null
      return
    }
    try {
      const answer = await request([...sailors])
      if (asked !== asking) return
      data.value = answer
      failed.value = false
      // The answer is right for the corrected list too, so it isn't asked for again.
      asked = correctFollows(sailors, answer.now).join()
      kept.correct(answer.now)
    } catch {
      // What's on the page stays there; `failed` is for a page with nothing yet.
      if (asked === asking) failed.value = true
    }
  }
  if (import.meta.client) {
    watch([kept.sailors, () => me.value.user?.id], () => {
      if (kept.ready.value && (me.value.user ? data.value : kept.sailors.value.join() !== asked)) refresh()
    })
  }
  const first = import.meta.client && kept.ready.value ? refresh() : Promise.resolve()
  const result = { data, failed, refresh }
  return Object.assign(first.then(() => result), result)
}

/** On a page whose layout depends on whether this browser follows anyone: makes room before it's drawn. */
export function makeRoomForFollows() {
  if (import.meta.server && !useMe().value.user) useHead({ script: [{ innerHTML: KEPT_FOLLOWS_SCRIPT, tagPosition: 'head' }] })
}

/**
 * Move what someone followed in this browser to the account they're logged in to. If the site can't be reached
 * it stays, and is tried again when a page next loads.
 */
export async function moveFollowsToAccount() {
  const me = useMe()
  const kept = useKeptFollows()
  const { sailors } = kept.stored()
  if (!me.value.user || !sailors.length) return
  try {
    await followAll(sailors)
  } catch {
    return
  }
  kept.forget(sailors)
  await refreshMe()
}
