/** The sheets the schedule is read from: which of their tabs, and who reads each. */
import type { ScheduleSource } from '../../../shared/types/schedule'
import type { Conference, ListedEvent } from './event'
import { withKeys } from './interpret'
import { readIcsa } from './sheets/icsa'
import { readMcsa } from './sheets/mcsa'
import { readPccsc } from './sheets/pccsc'
import { readTable } from './sheets/table'
import type { TabYear } from './text'

/** Whose word counts first when an event is on several: ICSA's, then the host's conference's (see merge.ts). */
export const SOURCES: ScheduleSource[] = ['icsa', 'offshore', 'maisa', 'mcsa', 'neisa', 'pccsc', 'saisa', 'seisa']

export const conferenceOf = (source: ScheduleSource): Conference | null =>
  source === 'icsa' || source === 'offshore' ? null : (source.toUpperCase() as Conference)

export interface Tab {
  source: ScheduleSource
  gid: string
  name: string
}

/** The tabs with a schedule on them, by name: "2027 Schedule", "FALL 2027 MAISA Schedule 3rd Draft". The ids change every year. */
const WANTED: Record<ScheduleSource, RegExp> = {
  icsa: /^20\d\d schedule$/i,
  offshore: /^20\d\d sloop\s*\/?\s*offshore schedule$/i,
  maisa: /^(spring|fall) 20\d\d maisa schedule/i,
  mcsa: /^20\d\d schedule$/i,
  neisa: /^(spring|fall) 20\d\d$/i,
  pccsc: /^(spring|fall) 20\d\d$/i,
  saisa: /^20\d\d (spring|fall) schedule$/i,
  seisa: /^20\d\d schedule$/i,
}

/** Theirs are the fall tabs that have the Rose Bowl on them, at New Year's. The others' are over in December. */
const WITH_ROSE_BOWL: ScheduleSource[] = ['icsa', 'pccsc']

/** What a tab covers, or null if it isn't a schedule. */
export function tabPeriod({ source, name }: Pick<Tab, 'source' | 'name'>): (TabYear & { from: string; to: string }) | null {
  const text = name.trim()
  if (!WANTED[source].test(text)) return null
  const year = Number(/20\d\d/.exec(text)![0])
  const spring = /spring/i.test(text)
  const fall = /fall/i.test(text)
  return { year, fall, from: fall ? `${year}-08-01` : `${year}-01-01`, to: spring ? `${year}-07-31` : WITH_ROSE_BOWL.includes(source) ? `${year + 1}-01-31` : `${year}-12-31` }
}

/** The tabs worth reading on a day: those that aren't over. */
export const currentTabs = <T extends Tab>(tabs: T[], today: string): T[] => tabs.filter((t) => (tabPeriod(t)?.to ?? '') >= today)

/** Every event on a tab. Throws when the tab isn't laid out as expected. */
export function readTab(tab: Tab, rows: string[][]): ListedEvent[] {
  const year = tabPeriod(tab)!
  const { source, name } = tab
  switch (source) {
    case 'icsa':
      return withKeys(readIcsa(rows, name, year))
    case 'mcsa':
      return withKeys(readMcsa(rows, name, year))
    case 'pccsc':
      return withKeys(readPccsc(rows, name, year))
    default:
      return withKeys(readTable(source, rows, name, year))
  }
}
