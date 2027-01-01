/**
 * Counting visits with PostHog, without saying who came (see Visits in the README). What may be sent is decided
 * here: PostHog's script collects more than that by itself, so anything that isn't on the list is taken out.
 */

/** Holds a random number for this browser, or `off` where someone doesn't want to be counted. */
export const VISITOR_COOKIE = 'visitor'
export const NOT_COUNTED = 'off'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
export const isVisitorId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** Whether a browser's Global Privacy Control or Do Not Track is on. */
export const asksNotToBeTracked = (signals: unknown[]) => signals.some((s) => s === true || s === '1' || s === 'yes')

/** A page as it's counted. */
export interface CountedPage {
  /** Which page of the site, e.g. `/:season/:regatta/full-scores`. */
  kind: string
  /** Its address without what follows a `?`, which can hold a search or the key from an email. On private pages it's the kind. */
  path: string
}

/** Pages that only some people can open. Their addresses would say which team or regatta someone works on. */
const isPrivate = (kind: string) => /^\/(hub|admin)(\/|$)/.test(kind) || /\/manage(\/|$)/.test(kind)

/** `pattern` is the route's own, such as `/:season()/:regatta()/full-scores` or `/compare/:sailors(.*)*`. */
export function countedPage(pattern: string, path: string): CountedPage {
  const kind = pattern.replace(/\([^)]*\)/g, '').replace(/[*+?]/g, '') || '/'
  return { kind, path: isPrivate(kind) ? kind : path }
}

/** What's sent of what PostHog's script collects. The rest is made below. */
const SENT = [
  // Which project it's for, and what PostHog needs to put the pages of one visit together.
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$pageview_id', '$prev_pageview_id', '$prev_pageview_duration',
  '$insert_id', '$time', '$lib', '$lib_version',
  // The kind of device.
  '$browser', '$browser_version', '$os', '$os_version', '$device_type',
  // The link that led here: another site's name, or what a link we gave out says about itself.
  '$referring_domain', 'utm_source', 'utm_medium', 'utm_campaign',
]

interface Sent {
  event: string
  properties: Record<string, unknown>
}

/** Something PostHog's script is about to send, with only what may be. `before` is the page that was open before this one. */
export function onlyWhatIsCounted<T extends Sent>(sent: T, site: URL, page: CountedPage, before: CountedPage | null): T {
  const from = sent.properties
  const properties = Object.fromEntries(SENT.filter((key) => from[key] != null).map((key) => [key, from[key]]))
  const elsewhere = typeof from.$referring_domain === 'string' && ![site.host, '$direct'].includes(from.$referring_domain)
  const last = sent.event === '$pageview' ? before : page
  const { event, properties: _, $set: __, $set_once: ___, ...rest } = sent as Sent & Record<string, unknown>
  return {
    ...rest,
    event,
    properties: {
      ...properties,
      $current_url: site.origin + page.path,
      $host: site.host,
      $pathname: page.path,
      page_kind: page.kind,
      ...(last && '$prev_pageview_duration' in properties ? { $prev_pageview_pathname: last.path } : {}),
      $referrer: elsewhere ? `https://${from.$referring_domain}/` : '$direct',
      $referring_domain: elsewhere ? from.$referring_domain : '$direct',
      // Without this PostHog keeps a profile for every visitor.
      $process_person_profile: false,
    },
  } as unknown as T
}
