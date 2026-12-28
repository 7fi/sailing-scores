import { describe, expect, it } from 'vitest'
import { teamOf } from './codes'
import { readTeams, splitName, toEvent, withKeys, type Cells } from './interpret'

const event = (cells: Partial<Cells>) => toEvent({ source: 'icsa', tab: '2027 Schedule', year: { year: 2027, fall: false }, name: 'Oberg Trophy', dates: 'Apr 17-18', ...cells })
const boats = (text: string, conference: Parameters<typeof readTeams>[2] = null, status: Parameters<typeof readTeams>[1] = 'scheduled') =>
  readTeams(text, status, conference, '2027-04-18').map((t) => `${t.code} ${t.boat}${t.droppedOn ? ` ${t.droppedOn}` : ''}`)

describe('toEvent', () => {
  it('works out the kind of racing, who for, and the key', () => {
    expect(event({ name: "Women's SNETR @ CC", format: 'Team Race' })).toMatchObject({ name: "Women's SNETR", host: 'CC', racing: 'team', women: true, key: 's27/womens-snetr-team' })
    expect(event({ format: 'Open Fleet Race', notes: ['2 Divisions. FJs'] })).toMatchObject({ racing: 'fleet', women: false, divisions: 2 })
    expect(event({ name: 'ILCA 7 Qualifier' })).toMatchObject({ racing: 'singlehanded', divisions: 1 })
    // Techscore can have it as either, so nothing is claimed.
    expect(event({})).toMatchObject({ women: null })
  })

  it('believes the name over a format cell copied from the row above', () => {
    expect(event({ name: 'Marchiando Team Race', format: 'Open Fleet Race' })?.racing).toBe('team')
  })

  it('leaves out what is no regatta, and what has no date yet', () => {
    for (const name of ['ICSA Annual Meeting', 'Race Committee Clinic', 'Thanksgiving', 'TBD', '']) expect(event({ name })).toBeNull()
    expect(event({ dates: 'TBD' })).toBeNull()
  })

  it('tells national championships from the conferences', () => {
    expect(event({ name: "ICSA Women's Nationals" })?.type).toBe('championship')
    expect(event({ name: 'SAISA Open Championship' })?.type).toBe('conference_championship')
    expect(event({ name: 'NE Singlehanded Nationals Qualifier' })?.type).toBe('conference_championship')
    expect(event({ type: 'CR' })?.type).toBe('cross_regional')
  })

  it('says when the dates are at no weekend', () => {
    expect(event({ dates: 'Apr 19-20' })?.oddDates).toBe(true)
    expect(event({})?.oddDates).toBe(false)
  })
})

describe('splitName', () => {
  it.each([
    ['Azalea Bowl Regatta @ NCS (Wilmington, NC)', { name: 'Azalea Bowl Regatta', host: 'NCS (Wilmington, NC)', cancelled: false }],
    ['Vietor TR - CANCELED', { name: 'Vietor Team Race', cancelled: true }],
    ['Finals @ Kennedy Cup', { name: 'Kennedy Cup Finals', host: null }],
    ['2027 Bob Bavier WTR', { name: "Bob Bavier Women's Team Race" }],
  ])('%s', (text, parts) => {
    expect(splitName(text)).toMatchObject(parts)
  })
})

describe('readTeams', () => {
  it('reads boats, numbered or not', () => {
    expect(boats('UCSB2, KP, TUL 2, KP')).toEqual(['UCSB 2', 'KP 1', 'TUL 2', 'KP 2'])
    expect(boats('BC\nBU; H')).toEqual(['BC 1', 'BU 1', 'H 1'])
  })
  it('leaves out placeholders', () => {
    expect(boats('MAISA(4), At-Large, TBD, NE Sail In, HOST, YALE')).toEqual(['YALE 1'])
  })
  it('reads when each dropped', () => {
    expect(boats('ROL 9.3 MIA 9.21', 'SAISA', 'dropped')).toEqual(['ROL 1 2026-09-03', 'MIA 1 2026-09-21'])
    expect(boats('GWU 01/16, NA (12/15)', null, 'dropped')).toEqual(['GWU 1 2027-01-16', 'NA 1 2026-12-15'])
  })
})

describe('teamOf', () => {
  it('knows whose list a code is in', () => {
    expect(teamOf('USC', 'SAISA')?.slug).toBe('south-carolina')
    expect(teamOf('USC', 'PCCSC')?.slug).toBe('southern-cal')
    expect(teamOf('kp', null)?.slug).toBe('kings-point')
    expect(teamOf('ZZZ', null)).toBeNull()
  })
})

describe('withKeys', () => {
  it('counts an event listed twice for the same days once, and tells others apart by date', () => {
    const [a, b] = [event({}), event({ dates: 'Apr 24-25' })]
    expect(withKeys([a!, { ...a! }, b!]).map((e) => e.key)).toEqual(['s27/oberg-trophy-fleet', 's27/oberg-trophy-fleet-2027-04-24'])
  })
})
