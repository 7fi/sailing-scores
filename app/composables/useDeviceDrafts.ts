/** Something typed in but not saved. */
export interface Draft<T> {
  value: T
  /** What was saved when the user started on it, to notice if someone else has changed it since. */
  base: string
  /** When it was last changed (ms). */
  at: number
  /** The user pressed Save and it hasn't got through yet. */
  waiting?: boolean
  /** Why the site refused it. */
  errors?: string[]
}

const KEEP_FOR = 14 * 24 * 3600_000

/**
 * Unsaved work, kept in this browser so that going to another page, a reload or a lost connection doesn't
 * lose it. `name` says what it's for ("races:f26/oberg"); each account has its own. Drafts are read once the
 * page has mounted (`ready`), since the server doesn't have them.
 */
export function useDeviceDrafts<T>(name: MaybeRefOrGetter<string>) {
  const me = useMe()
  const key = computed(() => `draft:${me.value.user?.id}:${toValue(name)}`)
  const drafts = ref({}) as Ref<Record<string, Draft<T>>>
  const ready = ref(false)

  function read() {
    try {
      const stored = JSON.parse(localStorage.getItem(key.value) ?? '{}') as Record<string, Draft<T>>
      drafts.value = Object.fromEntries(Object.entries(stored).filter(([, d]) => Date.now() - d.at < KEEP_FOR))
    } catch {
      drafts.value = {}
    }
    ready.value = true
  }
  function write() {
    try {
      if (Object.keys(drafts.value).length) localStorage.setItem(key.value, JSON.stringify(drafts.value))
      else localStorage.removeItem(key.value)
    } catch {
      // Storage is full or turned off: the drafts last as long as the page does.
    }
  }
  onMounted(() => {
    read()
    watch(key, read)
  })

  const put = (id: string, draft: Draft<T>) => {
    drafts.value = { ...drafts.value, [id]: draft }
    write()
  }
  const remove = (id: string) => {
    if (!drafts.value[id]) return
    const { [id]: _gone, ...rest } = drafts.value
    drafts.value = rest
    write()
  }
  return { drafts: readonly(drafts) as Readonly<Ref<Record<string, Draft<T>>>>, ready: readonly(ready), put, remove }
}
