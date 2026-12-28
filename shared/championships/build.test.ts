import { describe, expect, it } from 'vitest'
import type { ChampionshipCorrection } from '../types/api'
import { buildYear, type YearEntry, type YearRegatta } from './build'
import type { ChampionshipKey } from './names'
import { RULES } from './rules'
import { howText, stateText } from './text'

let nextId = 1
const regattas: YearRegatta[] = []
const entries: YearEntry[] = []
/** Adds a regatta with these teams in their order of finish, each "School CONFERENCE" or "Sailor, School CONFERENCE". */
function sailed(season: string, name: string, who: string[], more: Partial<YearRegatta> = {}) {
  const id = nextId++
  const conference = /isa|pccsc|mcsa/i.test(name)
  regattas.push({
    id, season, slug: `r${id}`, name, type: conference ? 'conference_championship' : 'championship', status: 'final', scoring: /team race/i.test(name) ? 'team' : 'standard',
    singlehanded: /single/i.test(name), participant: /women/i.test(name) ? 'women' : 'coed', startDate: '2026-04-11', endDate: '2026-04-12', venue: null, hosts: [], ...more,
  })
  who.forEach((w, i) => entries.push({ ...person(w), regattaId: id, position: i + 1 }))
}
function person(w: string) {
  const [, sailor, school, conference] = /^(?:(.+), )?(.+) (\S+)$/.exec(w)!
  return {
    team: { slug: school!.toLowerCase(), schoolName: school! },
    conference: conference!,
    sailor: sailor ? { slug: sailor.toLowerCase(), name: sailor, gradYear: null } : null,
  }
}
function year(y: number, today = `${y + 1}-08-15`, corrections: ChampionshipCorrection[] = []) {
  const all = buildYear(y, today, regattas.splice(0), entries.splice(0), corrections)
  return (key: ChampionshipKey) => all.find((c) => c.key === key)
}
const correction = (key: ChampionshipKey, who: string, isIn: boolean, note: string | null = null): ChampionshipCorrection => ({ id: nextId++, key, ...person(who), isIn, note })
const hows = (c: ReturnType<ReturnType<typeof year>>) => Object.fromEntries(c!.rows.map((r) => [r.sailor?.name ?? r.team.schoolName, howText(r.how)]))

describe('the rules', () => {
  it('give out as many places as each championship had', () => {
    const sizes: Record<ChampionshipKey, number[]> = {
      sloop: [], 'open-singlehanded': [18], 'womens-singlehanded': [18], 'match-race': [10], 'open-team-race': [14, 16], 'womens-team-race': [12],
      'womens-fleet-race': [27, 28, 36], 'open-fleet-race': [36],
    }
    for (const [y, rules] of Object.entries(RULES)) {
      for (const [key, rule] of Object.entries(rules) as [ChampionshipKey, (typeof rules)[ChampionshipKey] & object][]) {
        if (rule.openEntry || rule.conferencesChoose) continue
        const total = Object.values(rule.places).reduce((n, p) => n + p, 0) + (rule.atLarge ?? 0)
        expect(sizes[key], `${y} ${key}: ${total}`).toContain(total)
        expect(rule.sources.length).toBeGreaterThan(0)
      }
    }
  })
})

describe('buildYear', () => {
  it('says who won a conference championship, and that a committee chose the rest', () => {
    sailed('s26', 'NEISA Open Team Race Championship', ['Harvard NEISA', 'Yale NEISA', 'Brown NEISA'])
    sailed('s26', 'ICSA Open Team Race National Championship', ['Yale NEISA', 'Harvard NEISA'])
    const c = year(2025)('open-team-race')
    expect(hows(c)).toEqual({ Yale: 'at-large, 2nd at the NEISA championship', Harvard: 'won the NEISA championship' })
    expect(stateText(c!)).toBe('Yale won')
  })

  it("doesn't call a team at-large when its conference's championship isn't here to say", () => {
    sailed('s26', 'NEISA Open Team Race Championship', ['Harvard NEISA'])
    sailed('s26', 'ICSA Open Team Race National Championship', ['Harvard NEISA', 'Tulane SEISA', 'Yale NEISA'])
    const c = year(2025)('open-team-race')!
    expect(c.rows.map((r) => r.way)).toEqual(['place', 'finish', 'large'])
    expect(c.rows[1]!.how).toEqual([])
    expect(c.noResults).toContain('SEISA')
  })

  it("passes a place down the order of finish where it was the conference's", () => {
    sailed('f17', 'MCSA Match Race Championship', ['Michigan MCSA', 'Purdue MCSA', 'Hope MCSA'], { startDate: '2017-10-01' })
    sailed('f17', 'ICSA Match Race National Championship', ['Yale NEISA', 'Purdue MCSA'], { startDate: '2017-11-10' })
    const c = year(2017)('match-race')!
    expect(hows(c)).toEqual({ Yale: "one of NEISA's 2 places", Purdue: "2nd at the MCSA championship, Michigan (1st) didn't go" })
    // The next one down is the first outside the places.
    expect(c.missed.map((m) => [m.team.schoolName, m.from, m.place, m.at])).toEqual([['Hope', 'field', 3, 'MCSA']])
  })

  it('claims nothing in a year without rules', () => {
    sailed('f19', 'NEISA Singlehanded Championship', ['Ann, Yale NEISA', 'Bob, Yale NEISA'])
    sailed('f19', 'Singlehanded Nationals', ['Bob, Yale NEISA', 'Cam, Tulane SEISA'])
    const c = year(2019)('open-singlehanded')!
    expect([c.hasRule, c.total, c.missed]).toEqual([false, null, []])
    expect(c.rows.map((r) => [r.way, howText(r.how)])).toEqual([['finish', '2nd at the NEISA championship'], ['finish', '']])
  })

  it('puts the semifinals and the final together', () => {
    const teams = (from: number) => Array.from({ length: 18 }, (_, i) => `T${from + i} NEISA`)
    sailed('s26', "Women's Eastern National Semis", teams(1), { startDate: '2026-05-15' })
    sailed('s26', "Women's Western National Semis", teams(21), { startDate: '2026-05-15' })
    sailed('s26', "Women's Fleet Race National Championship", ['T21 NEISA', 'T1 NEISA'], { startDate: '2026-05-17', endDate: '2026-05-18' })
    const c = year(2025)('womens-fleet-race')!
    expect(c.rows.length).toBe(36)
    expect(c.rows.slice(0, 4).map((r) => [r.team.schoolName, r.final, r.semifinal?.half, r.semifinal?.place])).toEqual([
      ['T21', 1, 'Western', 1], ['T1', 2, 'Eastern', 1], ['T2', null, 'Eastern', 2], ['T22', null, 'Western', 2],
    ])
    expect([c.startDate, c.endDate]).toEqual(['2026-05-15', '2026-05-18'])
    expect(c.missed.map((m) => `${m.team.schoolName} ${m.place} ${m.at}`)).toEqual(['T10 10 Eastern', 'T30 10 Western'])
  })

  describe('before the field is known', () => {
    const soFar = () => {
      sailed('s27', 'NEISA Open Team Race Championship', ['Harvard NEISA', 'Yale NEISA'])
      sailed('s27', 'MAISA Open Team Race Championship', [], { status: 'scheduled', startDate: '2027-04-17' })
      sailed('s27', 'ICSA Open Team Race Nationals', [], { status: 'scheduled', startDate: '2027-04-29', endDate: '2027-05-01' })
    }

    it('shows who has a place and what still decides the others', () => {
      soFar()
      const c = year(2026, '2027-04-13')('open-team-race')!
      expect(c.state).toBe('qualifying')
      expect(stateText(c)).toBe('1 of 16 places taken')
      expect(hows(c)).toEqual({ Harvard: 'won the NEISA championship' })
      expect(c.toCome.map((t) => [t.conference, t.places, t.regatta?.startDate ?? null])).toEqual([
        ['MAISA', 1, '2027-04-17'], ['MCSA', 1, null], ['PCCSC', 1, null], ['SAISA', 1, null], ['SEISA', 1, null],
      ])
      expect(c.atLarge).toEqual({ places: 10, announced: '2027-04-20' })
    })

    it('says how many places there are when nothing has been sailed', () => {
      const c = year(2026, '2026-12-28')('open-fleet-race')!
      expect([c.state, stateText(c), c.toCome.length, c.regattas]).toEqual(['upcoming', '36 places, none taken yet', 6, []])
    })

    it('still works in a year whose rules are not in yet', () => {
      sailed('s41', 'NEISA Open Team Race Championship', [], { status: 'scheduled' })
      const c = year(2040, '2041-01-10')('open-team-race')!
      expect([c.state, c.hasRule, c.toCome, stateText(c)]).toEqual(['upcoming', false, [], 'Nobody has qualified yet'])
    })

    it('listens to a site admin', () => {
      soFar()
      const c = year(2026, '2027-04-21', [correction('open-team-race', 'Harvard NEISA', false, 'Turned it down'), correction('open-team-race', 'Yale NEISA', true)])('open-team-race')!
      expect(hows(c)).toEqual({ Yale: 'at-large' })
      // The committee has Harvard's to give too: 11, and Yale has one.
      expect(c.atLarge?.places).toBe(10)
      expect(c.notGoing.map((n) => [n.team.schoolName, n.note])).toEqual([['Harvard', 'Turned it down']])
    })
  })

  it('goes by the results once the championship is here, with an admin saying how', () => {
    sailed('s26', 'NEISA Open Team Race Championship', ['Harvard NEISA', 'Yale NEISA'])
    sailed('s26', 'ICSA Open Team Race National Championship', ['Harvard NEISA', 'Yale NEISA'])
    const c = year(2025, '2026-07-01', [
      correction('open-team-race', 'Harvard NEISA', false),
      correction('open-team-race', 'Brown NEISA', true),
      correction('open-team-race', 'Yale NEISA', true, 'Host'),
    ])('open-team-race')!
    expect(hows(c)).toEqual({ Harvard: 'won the NEISA championship', Yale: 'host, 2nd at the NEISA championship' })
    expect(c.notGoing).toEqual([])
  })

  it('leaves out championships of past years with nothing here, and says which were called off', () => {
    expect(year(2013)('open-team-race')).toBeUndefined()
    expect(year(2019)('open-team-race')?.state).toBe('cancelled')
  })

  it('leaves out championships that are too far off for rules or dates', () => {
    sailed('f40', 'Match Race National Championship', [], { status: 'scheduled' })
    const of = year(2040, '2040-05-01')
    expect(of('match-race')!.state).toBe('upcoming')
    expect(of('open-fleet-race')).toBeUndefined()
  })

  it('counts a school with two boats once', () => {
    sailed('f16', 'NEISA Match Race Championship', ['Yale NEISA', 'Yale NEISA', 'Brown NEISA', 'Tufts NEISA'])
    sailed('f16', 'ICSA Match Race National Championship', ['Yale NEISA', 'Brown NEISA'])
    expect(hows(year(2016)('match-race'))).toEqual({ Yale: 'won the NEISA championship', Brown: '3rd at the NEISA championship' })
  })
})
