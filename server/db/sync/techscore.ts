/**
 * Reading techscore (scores.collegesailing.org) for the sync: polite HTTP with conditional
 * requests, and parsers for the pages that list regattas.
 *
 * Techscore is a static site (S3 behind CloudFront). Every page has an ETag and Last-Modified,
 * so asking again for a page that hasn't changed costs one 304 and no body.
 */
import { parse } from 'node-html-parser'
import { TECHSCORE } from '../../../shared/utils/techscore'
import { limiter } from './parallel'

const USER_AGENT = process.env.SYNC_USER_AGENT || 'sailing-scores-sync/1.0'

export interface Validators {
  etag?: string
  lastModified?: string
}

export type Page =
  | { status: 'changed'; html: string; validators: Validators }
  | { status: 'unchanged' }
  | { status: 'missing' }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Requests to techscore at a time. */
export const PARALLEL = 32

export let requestCount = 0

/**
 * GET a techscore page by path ("f26/oberg/full-scores/"). With validators, asks only for a page
 * that changed since.
 */
export function getPage(path: string, validators: Validators = {}): Promise<Page> {
  const headers: Record<string, string> = { accept: 'text/html' }
  if (validators.etag) headers['if-none-match'] = validators.etag
  if (validators.lastModified) headers['if-modified-since'] = validators.lastModified
  return request<Page>(path, { headers }, async (res) => {
    if (res.status === 304) return { status: 'unchanged' }
    if (isMissing(res)) return { status: 'missing' }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return {
      status: 'changed',
      html: await res.text(),
      validators: {
        ...(res.headers.get('etag') ? { etag: res.headers.get('etag')! } : {}),
        ...(res.headers.get('last-modified') ? { lastModified: res.headers.get('last-modified')! } : {}),
      },
    }
  })
}

/** Whether techscore has a file, by its full address. One on another site isn't asked for, and is taken to exist. */
export async function fileExists(url: string): Promise<boolean> {
  if (!url.startsWith(TECHSCORE)) return true
  return request(url.slice(TECHSCORE.length), { method: 'HEAD' }, async (res) => {
    if (!res.ok && !isMissing(res)) throw new Error(`HTTP ${res.status}`)
    return res.ok
  })
}

/** S3 answers 403 for a key that doesn't exist. */
const isMissing = (res: Response) => res.status === 404 || res.status === 403

const slot = limiter(PARALLEL)

/** Retries timeouts, dropped connections, 429 and 5xx a few times. */
async function request<T>(path: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<T> {
  const headers = { ...(init.headers as Record<string, string>), 'user-agent': USER_AGENT }
  for (let attempt = 1; ; attempt++) {
    try {
      return await slot(async () => {
        requestCount++
        const res = await fetch(TECHSCORE + path, { ...init, headers, signal: AbortSignal.timeout(20_000), redirect: 'follow' })
        if (res.status === 429 || res.status >= 500) throw new RetryableError(`HTTP ${res.status}`)
        return await read(res)
      })
    } catch (err) {
      const retryable = err instanceof RetryableError || (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'TypeError'))
      if (!retryable || attempt >= 4) throw err instanceof Error ? new Error(`${path}: ${err.message}`) : err
      await sleep(1000 * 2 ** attempt)
    }
  }
}

class RetryableError extends Error {}

/** A regatta as a season page or the upcoming schedule lists it. */
export interface ListedRegatta {
  /** "f26/oberg" */
  key: string
  season: string
  slug: string
  name: string
  host: string
  type: string
  /** "2 Divisions", "Combined", "Team", … */
  scoring: string
  /** YYYY-MM-DD */
  start: string
  /** The season page's Status column ("Official", "In progress: 3C", "Pending"); null on the upcoming schedule. */
  status: string | null
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

/** "11/21/2026" or "02/20/2027 @ 10:00" -> "2026-11-21". */
export function usDate(text: string): string | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text)
  return m ? `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}` : null
}

/** "/f26/oberg/" -> ["f26", "oberg"]. */
function regattaLink(href: string | undefined): [string, string] | null {
  const m = /^\/?([fs]\d{2})\/([^/]+)\/?$/.exec(href ?? '')
  return m ? [m[1]!, m[2]!] : null
}

function listed(html: string, tableClass: string, statusColumn: number | null): ListedRegatta[] {
  const out: ListedRegatta[] = []
  for (const row of parse(html).querySelectorAll(`table.${tableClass} tbody tr`)) {
    const tds = row.querySelectorAll('td')
    const link = regattaLink(tds[0]?.querySelector('a')?.getAttribute('href'))
    const start = usDate(tds[4]?.text ?? '')
    if (!link || !start) continue
    out.push({
      key: `${link[0]}/${link[1]}`,
      season: link[0],
      slug: link[1],
      name: squash(tds[0]!.text),
      host: squash(tds[1]?.text ?? ''),
      type: squash(tds[2]?.text ?? ''),
      scoring: squash(tds[3]?.text ?? ''),
      start,
      status: statusColumn == null ? null : squash(tds[statusColumn]?.text ?? ''),
    })
  }
  return out
}

/** A season's page (/f26/): every regatta that season so far, with its status. */
export const parseSeasonPage = (html: string) => listed(html, 'season-summary', 5)

/** Techscore's home page: the "Upcoming schedule" of regattas not yet started. */
export const parseUpcoming = (html: string) => listed(html, 'coming-regattas', null)

/**
 * The seasons worth checking on a date: the current one (fall from August, spring from January),
 * and in a season's first month also the one before, whose last results may still be changing.
 */
export function currentSeasons(today: string): string[] {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const yy = (y: number) => String(y % 100).padStart(2, '0')
  const current = month >= 8 ? `f${yy(year)}` : `s${yy(year)}`
  if (month === 8) return [current, `s${yy(year)}`]
  if (month === 1) return [current, `f${yy(year - 1)}`]
  return [current]
}

export const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * This site's status for a techscore regatta that has scores. Techscore marks finished regattas
 * Official (or Final); some are never marked and stay "In progress" for good, so a regatta still
 * in progress a day after its last day is taken as final.
 */
export function regattaStatus(listedStatus: string | null, end: string, today: string): 'in_progress' | 'final' {
  if (listedStatus && /^(official|final)/i.test(listedStatus)) return 'final'
  return end >= addDays(today, -1) ? 'in_progress' : 'final'
}
