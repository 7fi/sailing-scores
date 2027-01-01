import type { PostHog } from 'posthog-js/dist/module.slim.no-external'
import { NOT_COUNTED, VISITOR_COOKIE, asksNotToBeTracked, countedPage, isVisitorId, onlyWhatIsCounted, type CountedPage } from '~~/shared/utils/visits'

/** What's counted besides pages. Nothing goes with it, such as which sailor. */
type Use = 'followed a sailor' | 'turned on advanced stats'

/** PostHog's script, in a browser whose visits are counted. */
let script: Promise<PostHog> | null = null
let page: CountedPage | null = null
let before: CountedPage | null = null

/** Whether visits from this browser are counted, and the visitor's say in it. */
export function useVisits() {
  const cookie = useCookie<string | null>(VISITOR_COOKIE, { readonly: true })
  const wanted = useState('visits-wanted', () => cookie.value !== NOT_COUNTED)
  const asksNot = useState('visits-asks-not', () => {
    if (import.meta.server) return asksNotToBeTracked(Object.values(useRequestHeaders(['sec-gpc', 'dnt'])))
    return asksNotToBeTracked([(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl, navigator.doNotTrack])
  })
  /** Stops at once. Starting again takes until the next time the site is opened, with a new number. */
  async function want(on: boolean) {
    await $fetch('/api/visits', { method: 'PUT', body: { count: on } })
    wanted.value = on
    if (!on) script = null
  }
  return { visitor: cookie, wanted: readonly(wanted), asksNot: readonly(asksNot), want }
}

/** Load PostHog's script, if this browser is counted. It's the build without session recordings, and told to collect nothing by itself. */
export function startCounting() {
  const { key, host } = useRuntimeConfig().public.posthog
  const { visitor, wanted, asksNot } = useVisits()
  const me = useMe()
  const id = visitor.value
  if (!key || !wanted.value || asksNot.value || !isVisitorId(id)) return
  script = import('posthog-js/dist/module.slim.no-external').then(({ posthog }) => {
    posthog.init(key, {
      api_host: host,
      bootstrap: { distinctID: id },
      // Its own cookie would be shared with other sites on the domain, and with them who someone is there.
      persistence: 'sessionStorage',
      persistence_name: 'visits',
      person_profiles: 'never',
      capture_pageview: false,
      capture_pageleave: true,
      autocapture: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      before_send: (sent) => (sent && page && script && !me.value.isAdmin ? onlyWhatIsCounted(sent, new URL(location.href), page, before) : null),
    })
    return posthog
  })
  // Blocked or offline: this visit isn't counted.
  script.catch(() => (script = null))
}

/** Count the page that's open, unless it was the last one counted: a filter or a sort only changes what follows the `?`. */
export async function countPage() {
  const route = useRouter().currentRoute.value
  const pattern = route.matched.at(-1)?.path
  if (pattern === undefined || useError().value) return
  const now = countedPage(pattern, route.path)
  const posthog = await script?.catch(() => null)
  if (!posthog || now.path === page?.path) return
  before = page
  page = now
  posthog.capture('$pageview')
}

/** Count that someone used something that has no page of its own. */
export async function countUse(use: Use) {
  const posthog = await script?.catch(() => null)
  posthog?.capture(use)
}
