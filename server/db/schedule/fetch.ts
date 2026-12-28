/**
 * Fetching the sheets, one request at a time. They're public, but someone else's: a run asks once for each tab it needs, and
 * for a sheet's list of tabs once a day.
 */
import type { ScheduleSource } from '../../../shared/types/schedule'
import { SCHEDULE_SHEETS } from '../../../shared/utils/schedule'
import { parseCsv } from './csv'
import type { Tab } from './sources'

const USER_AGENT = process.env.SYNC_USER_AGENT || 'sailing-scores-sync/1.0'
const BASE = 'https://docs.google.com/spreadsheets/d/'
/** Between requests. */
const PAUSE_MS = 300

export let requestCount = 0

async function get(url: string, accept: string): Promise<string> {
  if (requestCount) await new Promise((r) => setTimeout(r, PAUSE_MS))
  requestCount++
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20_000), redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  // A sheet that stopped being public answers with a sign-in page.
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes(accept)) throw new Error(`expected ${accept}, got ${type.split(';')[0] || 'nothing'}`)
  return res.text()
}

/** The names and ids of a sheet's tabs, from the script on its page: `items.push({name: "2027 Schedule", pageUrl: "…gid\x3d92…"` */
export function parseTabs(html: string): { gid: string; name: string }[] {
  const tabs = [...html.matchAll(/items\.push\(\{name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*?gid(?:=|\\x3d)(\d+)/g)]
  return tabs.map((m) => ({ gid: m[2]!, name: m[1]!.replace(/\\x([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\\(.)/g, '$1') }))
}

export async function fetchTabs(source: ScheduleSource): Promise<{ gid: string; name: string }[]> {
  const tabs = parseTabs(await get(`${BASE}${SCHEDULE_SHEETS[source].id}/htmlview`, 'text/html'))
  if (!tabs.length) throw new Error('no tabs found')
  return tabs
}

export const fetchRows = async (tab: Tab): Promise<string[][]> =>
  parseCsv(await get(`${BASE}${SCHEDULE_SHEETS[tab.source].id}/export?format=csv&gid=${tab.gid}`, 'text/csv'))
