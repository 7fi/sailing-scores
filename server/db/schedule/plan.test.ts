import { describe, expect, it } from 'vitest'
import { readTeams, toEvent, type Cells } from './interpret'
import { mergeEvents, inOrder } from './merge'
import { describeChange, makePlan, subjectOf, whyNotAdded, type State, type StoredEvent, type StoredRegatta } from './plan'
import type { ListedEvent } from './event'
import type { Tab } from './sources'
import { oneOfEach } from './store'

const TODAY = '2027-01-10'
const team = (id: number, slug: string, schoolName: string, conference: string) => ({ id, slug, schoolName, nickname: '', conference })
const TEAMS = [
  team(1, 'yale', 'Yale', 'NEISA'), team(2, 'boston-university', 'Boston University', 'NEISA'), team(3, 'navy', 'Navy', 'MAISA'),
  team(4, 'south-florida', 'South Florida', 'SAISA'), team(5, 'tufts', 'Tufts', 'NEISA'),
]
const ICSA: Tab = { source: 'icsa', gid: '1', name: '2027 Schedule' }
const NEISA: Tab = { source: 'neisa', gid: '2', name: 'Spring 2027' }
const SAISA: Tab = { source: 'saisa', gid: '3', name: '2027 Spring Schedule' }

const event = (tab: Tab, name: string, host: string | undefined, dates: string, cells: Partial<Cells> = {}): ListedEvent =>
  toEvent({ source: tab.source, tab: tab.name, year: { year: 2027, fall: false }, name, host, dates, format: 'Open Fleet Race', ...cells })!
let ids = 100
const stored = (tab: Tab, e: ListedEvent, regattaId: number | null, rest: Partial<StoredEvent> = {}): StoredEvent => ({ id: ++ids, source: tab.source, gid: tab.gid, key: e.key, regattaId, gone: false, event: e, ...rest })
const regatta = (id: number, e: ListedEvent, scheduleOnly = true, rest: Partial<StoredRegatta> = {}): StoredRegatta => ({
  ...subjectOf(e, TEAMS.filter((t) => ({ Y: 'yale', BU: 'boston-university', NA: 'navy', USF: 'south-florida', TUF: 'tufts' })[e.host ?? ''] === t.slug)),
  id,
  scheduleOnly,
  ...rest,
})
const state = (rest: Partial<State> = {}): State => ({ events: [], regattas: [], apart: new Set(), teams: TEAMS, ...rest })
const names = (events: { name: string }[]) => events.map((e) => e.name)

const VIETOR = event(ICSA, 'Vietor Trophy', 'Y', 'Apr 3-4')
const TRUXTUN = event(ICSA, 'Truxtun Umsted', 'NA', 'Apr 17-18')

describe('makePlan', () => {
  it('adds what is new, and makes one regatta of what two sheets have', () => {
    const plan = makePlan(state(), [{ tab: ICSA, events: [VIETOR, TRUXTUN] }, { tab: NEISA, events: [event(NEISA, 'Vietor Trophy Fleet Race', 'Y', 'Apr 3-4')] }], TODAY)
    expect(names(plan.report.added)).toEqual(['Vietor Trophy', 'Truxtun Umsted'])
    expect(plan.placed.map((p) => p.regatta)).toEqual([{ fresh: 0 }, { fresh: 1 }, { fresh: 0 }])
  })

  it('takes a regatta the first time as it would the next', () => {
    // SAISA has it down as a women's one, and ICSA as open.
    const icsa = event(ICSA, 'McCarthy Cup', 'USF', 'Mar 6-7')
    const saisa = event(SAISA, 'McCarthy Cup', 'USF', 'Mar 6-7', { format: '', grade: 'WA' })
    const readings = [{ tab: ICSA, events: [icsa] }, { tab: SAISA, events: [saisa] }]
    expect(makePlan(state(), readings, TODAY).placed.map((p) => p.regatta)).toEqual([{ fresh: 0 }, { fresh: 0 }])
    const later = state({ events: [stored(ICSA, icsa, 7)], regattas: [regatta(7, icsa, true, { women: null })] })
    expect(makePlan(later, readings, TODAY).placed.map((p) => p.regatta)).toEqual([{ id: 7 }, { id: 7 }])
  })

  it("attaches the schedule to techscore's regatta or one made here, instead of adding it", () => {
    const here = regatta(7, VIETOR, false, { name: 'Vietor Memorial Trophy' })
    const plan = makePlan(state({ regattas: [here] }), [{ tab: ICSA, events: [VIETOR] }], TODAY)
    expect(plan.placed[0]!.regatta).toEqual({ id: 7 })
    expect(plan.fresh).toEqual([])
    expect(plan.report.attached).toMatchObject([{ name: 'Vietor Trophy', note: 'Vietor Memorial Trophy' }])
  })

  it('changes nothing the second time', () => {
    const plan = makePlan(state({ events: [stored(ICSA, VIETOR, 7)], regattas: [regatta(7, VIETOR)] }), [{ tab: ICSA, events: [VIETOR] }], TODAY)
    expect([plan.fresh, plan.gone, plan.joins, plan.report.changed]).toEqual([[], [], [], []])
  })

  it('knows an event that was renamed or moved', () => {
    const events = [stored(ICSA, VIETOR, 7), stored(ICSA, TRUXTUN, 8)]
    const now = [event(ICSA, 'Yale Founders Cup', 'Y', 'Apr 3-4'), event(ICSA, 'Truxtun Umsted', 'NA', 'Apr 24-25')]
    const plan = makePlan(state({ events, regattas: [regatta(7, VIETOR), regatta(8, TRUXTUN)] }), [{ tab: ICSA, events: now }], TODAY)
    expect(plan.placed.map((p) => p.regatta)).toEqual([{ id: 7 }, { id: 8 }])
    expect(plan.report.changed.map((c) => c.note)).toEqual(['was Vietor Trophy', 'Apr 17–18 to Apr 24–25'])
    expect(plan.gone).toEqual([])
  })

  it('takes off what has gone from a tab that was read, and leaves what is on one that was not', () => {
    const events = [stored(ICSA, VIETOR, 7), stored(ICSA, TRUXTUN, 8), stored(NEISA, event(NEISA, 'Hoyt Trophy', 'BU', 'Apr 10-11'), 9)]
    const plan = makePlan(state({ events }), [{ tab: ICSA, events: [VIETOR] }], TODAY, { tabs: [ICSA, NEISA] })
    expect(names(plan.report.gone)).toEqual(['Truxtun Umsted'])
  })

  it('believes no sheet that lost most of its events or teams, unless told to', () => {
    const listed = Array.from({ length: 8 }, (_, i) => event(ICSA, `Series ${i + 1} Cup`, 'Y', `Mar ${6 + i}-${7 + i}`, { teams: readTeams('BC,BU,H,Y', 'scheduled', 'NEISA', '2027-03-30') }))
    const before = state({ events: listed.map((e, i) => stored(ICSA, e, i + 1)) })
    const few = makePlan(before, [{ tab: ICSA, events: listed.slice(0, 3) }], TODAY)
    expect(few.gone).toEqual([])
    expect(few.report.warnings[0]).toBe('2027 Schedule (ICSA): only 3 of its 8 coming regattas are still there. Nothing from it was changed.')
    const empty = makePlan(before, [{ tab: ICSA, events: listed.map((e) => ({ ...e, teams: [] })) }], TODAY)
    expect(empty.report.warnings[0]).toContain('only 0 of the 32 teams')
    expect(empty.placed).toEqual([])
    expect(makePlan(before, [{ tab: ICSA, events: listed.slice(0, 3) }], TODAY, { force: true }).gone).toHaveLength(5)
  })

  it("joins a regatta only the schedule had with techscore's, unless an admin said they differ", () => {
    const e = stored(ICSA, VIETOR, 7)
    const regattas = [regatta(7, VIETOR), regatta(20, VIETOR, false, { name: 'Vietor Trophy Regatta' })]
    const readings = [{ tab: ICSA, events: [VIETOR] }]
    expect(makePlan(state({ events: [e], regattas }), readings, TODAY).joins).toEqual([{ keep: 20, gone: 7 }])
    expect(makePlan(state({ events: [e], regattas, apart: new Set([`${e.id}:20`]) }), readings, TODAY).joins).toEqual([])
  })

  it("doesn't add a conference's event that is probably one that's here", () => {
    const two = [event(ICSA, 'Sugar Bowl Regatta', 'USF', 'Mar 20-21'), event(ICSA, 'Sugar Bowl Trophy', 'USF', 'Mar 20-21')]
    const plan = makePlan(state(), [{ tab: ICSA, events: two }, { tab: SAISA, events: [event(SAISA, 'Sugar Bowl', 'USF', 'Mar 20-21')] }], TODAY)
    expect(plan.report.unmatched).toMatchObject([{ name: 'Sugar Bowl', note: 'It could be Sugar Bowl Regatta or Sugar Bowl Trophy.' }])
  })

  it('lists codes nobody has', () => {
    const e = event(ICSA, 'Vietor Trophy', 'Y', 'Apr 3-4', { teams: readTeams('BC, QQQ', 'scheduled', 'NEISA', '2027-04-04') })
    expect(makePlan(state(), [{ tab: ICSA, events: [e] }], TODAY).report.unknownCodes).toEqual([{ source: 'icsa', code: 'QQQ', events: ['Vietor Trophy'] }])
  })
})

describe('whyNotAdded', () => {
  const [neisa] = TEAMS
  it("leaves national championships and other conferences' regattas to their own sheets", () => {
    expect(whyNotAdded(event(NEISA, 'ICSA Open Nationals', 'Y', 'May 25-28'), [neisa!], TODAY)).toMatch(/national championship/)
    expect(whyNotAdded(event(NEISA, 'Truxtun Umsted', 'NA', 'Apr 17-18'), [TEAMS[2]!], TODAY)).toMatch(/Hosted outside NEISA/)
    expect(whyNotAdded(event(NEISA, 'Singlehanded Nationals Qualifier', 'Y', 'Apr 17-18'), [neisa!], TODAY)).toBeNull()
    expect(whyNotAdded(event(ICSA, 'ICSA Open Nationals', 'NA', 'May 25-28'), [], TODAY)).toBeNull()
  })
  it('leaves out what has started or was called off', () => {
    expect(whyNotAdded(event(ICSA, 'Vietor Trophy', 'Y', 'Jan 9-10'), [], TODAY)).toBe('It has started.')
    expect(whyNotAdded(event(ICSA, 'Vietor Trophy CANCELED', 'Y', 'Apr 3-4'), [], TODAY)).toBe('It was called off.')
  })
})

describe('describeChange', () => {
  it('says who is in and out', () => {
    const [before, after] = ['BC, BU, H', 'BC, Y'].map((t) => ({ ...VIETOR, teams: readTeams(t, 'scheduled', 'NEISA', '2027-04-04') }))
    const dropped = { ...after!, teams: [...after!.teams, ...readTeams('BU', 'dropped', 'NEISA', '2027-04-04')] }
    expect(describeChange(before!, dropped)).toBe('in: Y; out: H; dropped: BU')
    expect(describeChange(before!, before!)).toBeNull()
  })
})

describe('mergeEvents', () => {
  const conference = (cells: Partial<Cells>) => event(NEISA, 'Vietor Trophy', 'Y', 'Apr 3-4', cells)

  it("puts ICSA's word first, then the host's conference's", () => {
    const events = [conference({}), event(SAISA, 'Vietor Trophy', 'Y', 'Apr 3-4'), VIETOR]
    expect(inOrder(events, ['NEISA']).map((e) => e.source)).toEqual(['icsa', 'neisa', 'saisa'])
  })

  it("fills ICSA's gaps from the others, and takes each conference's teams whole from one", () => {
    const icsa = event(ICSA, 'Vietor Trophy', 'Y', 'Apr 3-4', { notes: ['FJs'], teams: readTeams('NA', 'scheduled', 'MAISA', '2027-04-04') })
    const neisa = conference({ report: '10:30 AM Sat 9:30 AM Sun', notes: ['420s'], teams: [...readTeams('BU, BC', 'scheduled', 'NEISA', '2027-04-04'), ...readTeams('KP', 'scheduled', 'MAISA', '2027-04-04')] })
    const merged = mergeEvents([icsa, neisa])
    expect(merged).toMatchObject({ source: 'icsa', report: '10:30', reportLater: '09:30', notes: 'FJs' })
    expect(merged.teams.map((t) => t.code)).toEqual(['NA', 'BU', 'BC'])
  })

  it("takes another sheet's weekend over dates left from last year", () => {
    const stale = event(ICSA, 'Mendelblatt', 'USF', 'Mar 3-4', { deadline: '1 Month' })
    expect(mergeEvents([stale, event(SAISA, 'Mendelblatt', 'USF', 'Mar 13-14')])).toMatchObject({ start: '2027-03-13', end: '2027-03-14', deadline: '2027-02-13' })
  })
})

describe('oneOfEach', () => {
  const list = (scheduled: string, alternates = '', drops = '') =>
    oneOfEach([...readTeams(scheduled, 'scheduled', null, '2027-04-04'), ...readTeams(alternates, 'alternate', null, '2027-04-04'), ...readTeams(drops, 'dropped', null, '2027-04-04')]).map((t) => `${t.code} ${t.boat} ${t.status}`)
  it('has each boat once, in before out', () => {
    expect(list('BC', 'BC', 'BU')).toEqual(['BC 1 scheduled', 'BC 2 alternate', 'BU 1 dropped'])
    expect(list('BC', '', 'BC')).toEqual(['BC 1 scheduled'])
  })
})
