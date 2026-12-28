/** What useQueuedDrafts has to know about the work it keeps. */
interface Work<T> {
  /** One text for it, to tell whether two are the same. */
  text: (value: T) => string
  /** The same text for what's saved on the site; null if there's no longer anything to save it to. */
  saved: (value: T) => string | null
  send: (value: T) => Promise<unknown>
}

/** How often to try again while work is waiting for a connection. */
const RETRY_SECONDS = 15

/**
 * Races typed in on this device that aren't saved yet, by id. Pressing Save without a connection leaves one
 * waiting, and it's sent as soon as the site can be reached, whichever manage page is open. useRaceDrafts and
 * useTeamRaceDrafts are this for the two kinds of racing.
 */
export function useQueuedDrafts<T>(name: MaybeRefOrGetter<string>, { text, saved, send: submit }: Work<T>, refresh: () => Promise<boolean>) {
  const { drafts, ready, put, remove } = useDeviceDrafts<T>(name)
  const waiting = computed(() => Object.keys(drafts.value).filter((id) => drafts.value[id]!.waiting))
  const refused = computed(() => Object.keys(drafts.value).filter((id) => drafts.value[id]!.errors))

  /** Keep what's typed in, or drop it if that's what is saved. */
  function keep(id: string, value: T) {
    const typed = text(value)
    const now = saved(value)
    const before = drafts.value[id]
    if (typed === now) remove(id)
    else if (!before || text(before.value) !== typed) put(id, { value, base: before?.base ?? now ?? '', at: Date.now() })
  }

  let sending: Promise<unknown> | null = null
  /** Send one draft. True once it's saved; false leaves it waiting, or with the site's reasons in `errors`. */
  async function send(id: string): Promise<boolean> {
    const draft = drafts.value[id]
    if (!draft) return true
    put(id, { ...draft, errors: undefined })
    try {
      await submit(draft.value)
    } catch (e) {
      const now = drafts.value[id]
      if (now) put(id, isOffline(e) ? { ...now, waiting: true } : { ...now, waiting: false, errors: apiErrors(e) })
      return false
    }
    // Anything typed while it was on its way is still unsaved.
    const now = drafts.value[id]
    if (now && text(now.value) === text(draft.value)) remove(id)
    return true
  }

  /**
   * Save one. While others are waiting for a connection it joins them right away, so the scorer isn't kept
   * waiting too. 'refused' leaves the site's reasons in its draft's `errors`.
   */
  async function save(id: string, value: T): Promise<'saved' | 'waiting' | 'refused'> {
    keep(id, value)
    const draft = drafts.value[id]
    if (!draft) return 'saved'
    if (waiting.value.some((other) => other !== id) || !navigator.onLine) {
      put(id, { ...draft, at: Date.now(), waiting: true, errors: undefined })
      retry()
      return 'waiting'
    }
    const attempt = send(id)
    sending = attempt
    const ok = await attempt
    sending = null
    if (ok) await refresh()
    return ok ? 'saved' : drafts.value[id]?.waiting ? 'waiting' : 'refused'
  }

  /** Try the waiting ones again, oldest first. One that someone else saved in the meantime is left for the user to look at. */
  async function retry() {
    if (sending || !waiting.value.length || !navigator.onLine) return
    sending = (async () => {
      if (!(await refresh())) return
      for (const id of waiting.value.toSorted((a, b) => drafts.value[a]!.at - drafts.value[b]!.at)) {
        const draft = drafts.value[id]!
        const now = saved(draft.value)
        if (now === null) put(id, { ...draft, waiting: false, errors: ['This race was deleted in the meantime.'] })
        else if (now !== draft.base) {
          put(id, { ...draft, waiting: false, errors: ['Someone else saved this race in the meantime. Check it, then save yours or discard it.'] })
        } else if (!(await send(id)) && drafts.value[id]?.waiting) return
      }
      await refresh()
    })()
    await sending.catch(() => {})
    sending = null
  }

  /** Closing the page would leave these unsent until it's opened again. */
  const warn = (e: BeforeUnloadEvent) => {
    if (waiting.value.length) e.preventDefault()
  }
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    timer = setInterval(retry, RETRY_SECONDS * 1000)
    window.addEventListener('online', retry)
    window.addEventListener('beforeunload', warn)
    retry()
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    window.removeEventListener('online', retry)
    window.removeEventListener('beforeunload', warn)
  })

  return { drafts, ready, waiting, refused, keep, save, retry, discard: remove }
}
