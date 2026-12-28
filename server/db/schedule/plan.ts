/**
 * What a reading of the sheets changes: which regatta each event is, which are new, which have gone. Works on what was read
 * and what's stored, and touches neither, so a dry run plans exactly what a real one would do.
 */
import type { ReportEvent, ScheduleReport, ScheduleSource } from '../../../shared/types/schedule'
import { dateRange } from '../../../shared/utils/format'
import { SCHEDULE_SHEETS } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { teamOf } from './codes'
import type { ListedEvent, ListedTeam } from './event'
import { hostInName, hostTeams, namesOf, type Team } from './hosts'
import { SURE, compare, pairUp, sameNameApart, type Subject } from './match'
import { SOURCES, conferenceOf, tabPeriod, type Tab } from './sources'

export interface StoredEvent {
  id: number
  source: ScheduleSource
  /** The tab it was on. */
  gid: string
  key: string
  regattaId: number | null
  gone: boolean
  event: ListedEvent
}

export interface StoredRegatta extends Subject {
  id: number
  /** Only here because of the schedule, and not scored here: techscore's or one made here can take its place. */
  scheduleOnly: boolean
}

export interface State {
  events: StoredEvent[]
  /** Regattas about now and later. */
  regattas: StoredRegatta[]
  /** "event:regatta" ids that an admin said aren't the same. */
  apart: Set<string>
  teams: Team[]
}

export interface Reading {
  tab: Tab
  events: ListedEvent[]
}

export interface Placed {
  tab: Tab
  event: ListedEvent
  hosts: Team[]
  stored: StoredEvent | null
  /** The regatta it is: one that's here, or the nth of `fresh`. Null when it wasn't matched and isn't added. */
  regatta: { id: number } | { fresh: number } | null
  note: string | null
}

export interface Plan {
  placed: Placed[]
  /** Events to add a regatta for, by their place in `placed`. */
  fresh: number[]
  gone: StoredEvent[]
  /** Regattas only the schedule had that turn out to be ones that are here anyway. */
  joins: { keep: number; gone: number }[]
  report: ScheduleReport
}

/** Over for longer than this, an event isn't looked at any more. */
export const PAST_DAYS = 7
/** A sheet with at least this many coming events, or teams in them, that loses more than half is taken to be broken. */
const MANY_EVENTS = 5
const MANY_TEAMS = 20

export function subjectOf(event: ListedEvent, hosts: Team[]): Subject {
  const { name, start, end, oddDates, racing, women } = event
  return { name, start, end, unsure: oddDates, racing, women, hosts: hosts.map((t) => ({ slug: t.slug, names: namesOf(t) })) }
}

/** Who hosts it, by the sheet's host or else by its name: "ODU Spring Women's Team Race". */
export function hostsOf(event: ListedEvent, teams: Team[]): Team[] {
  const conference = conferenceOf(event.source)
  const named = hostTeams(event.host, conference, teams)
  return named.length ? named : event.host ? [] : hostInName(event.name, conference, teams)
}

export const inReport = (event: ListedEvent, note?: string | null): ReportEvent => ({
  source: event.source,
  name: event.name,
  startDate: event.start,
  endDate: event.end,
  host: event.host,
  ...(note ? { note } : {}),
})

/** `tabs` are those there are, read this time or not; `force` believes one that lost most of its events. */
export function makePlan(state: State, readings: Reading[], today: string, { force = false, tabs = readings.map((r) => r.tab) } = {}): Plan {
  const report: ScheduleReport = { tabs: [], added: [], attached: [], changed: [], gone: [], unmatched: [], unknownCodes: [], warnings: [], requests: 0 }
  const recent = addDays(today, -PAST_DAYS)
  const placed: Placed[] = []
  const fresh: number[] = []
  const gone: StoredEvent[] = []
  const regattas = new Map(state.regattas.map((r) => [r.id, r]))
  /** Which sheets each regatta already has an event of, by "id" or "fresh n": two events of one sheet aren't the same regatta. */
  const sources = new Map<string, Set<ScheduleSource>>()
  const claim = (where: string, source: ScheduleSource) => sources.set(where, (sources.get(where) ?? new Set()).add(source))

  for (const source of SOURCES) {
    const known = state.events.filter((e) => e.source === source)
    const read = readings.filter((r) => r.tab.source === source)
    const listed: { tab: Tab; event: ListedEvent; stored: StoredEvent | null }[] = []
    const kept: Reading[] = []
    for (const { tab, events } of read) {
      // A sheet can have the Rose Bowl on its fall tab and its spring one.
      const now = events.filter((e) => e.end >= recent && !listed.some((l) => l.event.key === e.key)).map((event) => ({ tab, event, stored: known.find((k) => k.key === event.key) ?? null }))
      const coming = known.filter((k) => !k.gone && k.event.start > today && isFrom(k, tab, tabs))
      findRenamed(now, coming, state.teams)
      const why = force ? null : looksBroken(coming, now)
      if (why) {
        report.warnings.push(`${tab.name} (${SCHEDULE_SHEETS[source].name}): ${why} Nothing from it was changed.`)
        continue
      }
      listed.push(...now)
      kept.push({ tab, events })
    }

    // What's stored and not on a tab that was read is gone. What's on one that wasn't stays as it is.
    const seen = new Set(listed.map((l) => l.stored))
    for (const k of known) {
      if (seen.has(k)) continue
      if (!k.gone && k.event.start > today && kept.some((r) => isFrom(k, r.tab, tabs))) gone.push(k)
      else if (!k.gone && k.regattaId) claim(`${k.regattaId}`, source)
    }

    const places = listed.map((l): Placed => {
      const id = l.stored?.regattaId
      if (id) claim(`${id}`, source)
      return { ...l, hosts: hostsOf(l.event, state.teams), regatta: id ? { id } : null, note: null }
    })
    // The rest: a regatta that's here, one another sheet just added, or a new one.
    const open = places.filter((p) => !p.regatta)
    const taken = (where: string) => sources.get(where)?.has(source)
    const candidates = [
      ...[...regattas.values()].filter((r) => !taken(`${r.id}`)).map((r) => ({ where: { id: r.id }, subject: r as Subject })),
      ...fresh.flatMap((at, n) => (taken(`fresh ${n}`) ? [] : [{ where: { fresh: n }, subject: subjectOf(placed[at]!.event, placed[at]!.hosts) }])),
    ]
    const pairs = pairUp(open, candidates, (p, c) => {
      if (p.stored && 'id' in c.where && state.apart.has(`${p.stored.id}:${c.where.id}`)) return null
      return compare(subjectOf(p.event, p.hosts), c.subject)
    })
    for (const { a, b } of pairs.sure) {
      a.regatta = b.where
      claim('id' in b.where ? `${b.where.id}` : `fresh ${b.where.fresh}`, source)
      if ('id' in b.where && !regattas.get(b.where.id)!.scheduleOnly) report.attached.push(inReport(a.event, regattas.get(b.where.id)!.name))
    }
    for (const p of places) {
      const at = placed.push(p) - 1
      if (p.regatta) continue
      p.note = whyNotAdded(p.event, p.hosts, today) ?? (conferenceOf(source) && whyUnsure(p, pairs.possible, candidates)) ?? null
      if (p.note) {
        if (p.note !== OVER) report.unmatched.push(inReport(p.event, p.note))
        continue
      }
      p.regatta = { fresh: fresh.push(at) - 1 }
      claim(`fresh ${fresh.length - 1}`, source)
      report.added.push(inReport(p.event))
    }
  }

  // Techscore, or someone here, may have added a regatta the schedule had first without being recognised then.
  const linked = [...state.events.filter((e) => e.regattaId && !gone.includes(e)), ...placed.flatMap((p) => (p.stored && p.regatta && 'id' in p.regatta ? [{ ...p.stored, regattaId: p.regatta.id }] : []))]
  const joins = pairUp(
    state.regattas.filter((r) => r.scheduleOnly),
    state.regattas.filter((r) => !r.scheduleOnly),
    (a, b) => {
      const events = linked.filter((e) => e.regattaId === a.id)
      if (!events.length || events.some((e) => state.apart.has(`${e.id}:${b.id}`))) return null
      if ([...(sources.get(`${a.id}`) ?? [])].some((s) => sources.get(`${b.id}`)?.has(s))) return null
      return compare(a, b)
    },
  ).sure.map(({ a, b }) => ({ keep: b.id, gone: a.id }))
  for (const j of joins) {
    const event = linked.find((e) => e.regattaId === j.gone)!.event
    report.attached.push(inReport(event, regattas.get(j.keep)!.name))
  }

  report.changed = placed.flatMap((p) => {
    const change = p.stored && p.stored.event.start >= today && describeChange(p.stored.event, p.event)
    return change ? [inReport(p.event, change)] : []
  })
  report.gone = gone.map((e) => inReport(e.event))
  report.unknownCodes = unknownCodes(placed)
  for (const p of placed) {
    if (p.regatta && p.event.oddDates && p.event.type !== 'championship') report.warnings.push(`${p.event.name} is down for ${dateRange(p.event.start, p.event.end)}, which isn't a weekend.`)
  }
  return { placed, fresh, gone, joins, report }
}

/** Whether an event was read from this tab, or from one that's no longer there and this one takes the place of. */
function isFrom({ gid, source, event }: StoredEvent, tab: Tab, tabs: Tab[]): boolean {
  if (tabs.some((t) => t.source === source && t.gid === gid)) return gid === tab.gid
  const period = tabPeriod(tab)
  return !!period && event.start >= period.from && event.start <= period.to
}

/**
 * Finds events that are only new because they've been renamed: like one that's no longer there, or with its days, host and kind
 * of racing when no other has them.
 */
function findRenamed(now: { event: ListedEvent; stored: StoredEvent | null }[], coming: StoredEvent[], teams: Team[]) {
  const fresh = now.filter((n) => !n.stored)
  const left = coming.filter((k) => !now.some((n) => n.stored === k))
  if (!fresh.length || !left.length) return
  const subject = (e: ListedEvent) => subjectOf(e, hostsOf(e, teams))
  for (const { a, b } of pairUp(fresh, left, (n, k) => compare({ ...subject(n.event), unsure: true }, subject(k.event))).sure) a.stored = b
  const kind = (e: ListedEvent) => {
    const hosts = hostsOf(e, teams)
    return hosts.length ? [e.start, e.end, e.racing, e.women, ...hosts.map((h) => h.slug)].join('|') : null
  }
  for (const n of fresh) {
    if (n.stored || !kind(n.event)) continue
    const same = left.filter((k) => !now.some((o) => o.stored === k) && kind(k.event) === kind(n.event))
    if (same.length === 1 && fresh.filter((o) => kind(o.event) === kind(n.event)).length === 1) n.stored = same[0]!
  }
}

const boatsIn = (events: ListedEvent[]) => events.reduce((n, e) => n + e.teams.filter((t) => t.status === 'scheduled').length, 0)

/** Why a tab looks like it was cleared, moved around or read wrongly, or null. */
function looksBroken(coming: StoredEvent[], now: { event: ListedEvent; stored: StoredEvent | null }[]): string | null {
  const still = now.filter((n) => n.stored && coming.includes(n.stored))
  if (coming.length >= MANY_EVENTS && still.length < coming.length / 2) return `only ${still.length} of its ${coming.length} coming regattas are still there.`
  const [before, after] = [boatsIn(coming.map((k) => k.event)), boatsIn(still.map((n) => n.event))]
  if (before >= MANY_TEAMS && after < before / 2) return `only ${after} of the ${before} teams scheduled are still there.`
  return null
}

const OVER = 'It has started.'

/** Why an event that matches nothing here doesn't become a regatta, or null if it does. */
export function whyNotAdded(event: ListedEvent, hosts: Team[], today: string): string | null {
  if (event.start < today) return OVER
  if (event.cancelled) return 'It was called off.'
  const conference = conferenceOf(event.source)
  if (!conference) return null
  const national = event.type === 'championship' || /\bicsa\b|\bnationals?\b|\bsemi-?\s?finals?\b/i.test(event.name)
  // A qualifier for one is the conference's own.
  if (national && !/qualif/i.test(event.name)) return "A national championship, which is ICSA's sheet's to add."
  // The same regatta under a name too different to recognise would be added twice.
  if (hosts.length && !hosts.some((t) => t.conference === conference || (conference === 'PCCSC' && t.conference === 'NWICSA'))) {
    return `Hosted outside ${conference}, so it's another sheet's to add.`
  }
  if (!hosts.length && ['regional', 'cross_regional', 'two_conference', 'showcase'].includes(event.type)) return "A regatta between conferences with no host, so it's ICSA's sheet's to add."
  return null
}

type Candidate = { subject: Subject }

/**
 * Why a conference's event that's probably one of the regattas here already isn't added, when it can't be told which, or the
 * dates don't agree. An admin can say on /admin/schedule.
 */
function whyUnsure(p: Placed, possible: { a: Placed; b: Candidate; score: number }[], candidates: Candidate[]): string | null {
  const like = possible.filter((x) => x.a === p && x.score >= SURE).map((x) => x.b.subject)
  if (like.length) return `It could be ${like.slice(0, 2).map((s) => s.name).join(' or ')}.`
  const other = candidates.find((c) => sameNameApart(subjectOf(p.event, p.hosts), c.subject))?.subject
  return other ? `${other.name} is down for ${dateRange(other.start, other.end)} elsewhere.` : null
}

const boat = (t: ListedTeam) => `${t.code}${t.boat > 1 ? t.boat : ''}`

/** "Mar 6–7 to Mar 13–14; in: KP, NA2; out: COR", or null when nothing people would notice changed. */
export function describeChange(before: ListedEvent, after: ListedEvent): string | null {
  const parts: string[] = []
  if (before.name !== after.name) parts.push(`was ${before.name}`)
  if (before.start !== after.start || before.end !== after.end) parts.push(`${dateRange(before.start, before.end)} to ${dateRange(after.start, after.end)}`)
  const said = { host: 'host', report: 'report time', reportLater: 'report time', deadline: 'drop deadline', format: 'format', boats: 'boats', notes: 'notes', type: 'type' } as const
  parts.push(...new Set(Object.entries(said).flatMap(([key, label]) => (before[key as keyof typeof said] !== after[key as keyof typeof said] ? [label] : []))))
  if (before.cancelled !== after.cancelled) parts.push(after.cancelled ? 'called off' : 'on again')
  for (const [status, label] of [['scheduled', 'in'], ['alternate', 'alternates'], ['dropped', 'dropped']] as const) {
    const [old, now] = [before, after].map((e) => e.teams.filter((t) => t.status === status).map(boat))
    const added = now!.filter((t) => !old!.includes(t))
    if (added.length) parts.push(`${label}: ${added.join(', ')}`)
    if (status !== 'scheduled') continue
    // Those that dropped out are said as that.
    const drops = after.teams.filter((t) => t.status === 'dropped').map(boat)
    const left = old!.filter((t) => !now!.includes(t) && !drops.includes(t))
    if (left.length) parts.push(`out: ${left.join(', ')}`)
  }
  return parts.join('; ') || null
}

function unknownCodes(placed: Placed[]): ScheduleReport['unknownCodes'] {
  const found = new Map<string, ScheduleReport['unknownCodes'][number]>()
  for (const { event } of placed) {
    for (const t of event.teams) {
      if (teamOf(t.code, t.conference)) continue
      const key = `${event.source} ${t.code}`
      const entry = found.get(key) ?? { source: event.source, code: t.code, events: [] }
      if (!entry.events.includes(event.name)) entry.events.push(event.name)
      found.set(key, entry)
    }
  }
  return [...found.values()].sort((a, b) => a.code.localeCompare(b.code))
}
