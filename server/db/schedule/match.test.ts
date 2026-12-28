import { describe, expect, it } from 'vitest'
import { SURE, compare, inWomensName, nameScore, pairUp, racingOfRegatta, sameNameApart, type Subject } from './match'

const BU = { slug: 'boston-university', names: ['boston university', 'bu'] }
const YALE = { slug: 'yale', names: ['yale'] }
const subject = (name: string, rest: Partial<Subject> = {}): Subject => ({ name, start: '2027-04-10', end: '2027-04-11', racing: 'fleet', women: inWomensName(name), hosts: [YALE], ...rest })
const sure = (a: Subject, b: Subject) => !!compare(a, b)?.sure

describe('nameScore', () => {
  it.each([
    ['Owen, Mos. Knapp', 'Owen, Mosbacher & Knapp Trophies'],
    ['Truxtun Umsted', 'Truxton Umstead Regatta'],
    ['BDC', 'Boston Dinghy Club Cup'],
    ["Women's SNETR", "Southern New England Women's Team Race"],
    ['Stafford Trophy', '2027 Thomas H. Stafford Jr. Trophy'],
    ["SAISA Women's Top 9", "SAISA Womens Top 9 Regatta"],
  ])('%s is %s', (a, b) => {
    expect(nameScore(a, b)).toBeGreaterThanOrEqual(SURE)
  })

  it.each([
    ['SAISA Open Championship', 'SEISA Open Championship'],
    ['Atlantic Coast Championship Round 1A', 'Atlantic Coast Championship Round 1B'],
    ['Southern Series 1', 'Southern Series 2'],
    ['North Regional Qualifier', 'South Regional Qualifier'],
    ['Oberg Trophy', 'Vietor Trophy'],
  ])('%s is not %s', (a, b) => {
    expect(nameScore(a, b)).toBeLessThan(SURE)
  })
})

describe('compare', () => {
  it('needs the same kind of racing, and women with women', () => {
    expect(compare(subject('Yale Trophy'), subject('Yale Trophy', { racing: 'team' }))).toBeNull()
    expect(compare(subject("Yale Women's"), subject('Yale Open'))).toBeNull()
    // Techscore has some women's regattas down as open ones, which says nothing.
    expect(sure(subject('Dellenbaugh', { women: true }), subject('Dellenbaugh Trophy', { women: null }))).toBe(true)
  })

  it('is only sure of dates that agree, give or take a day', () => {
    const vietor = subject('Vietor Trophy')
    expect(sure(vietor, subject('Vietor Trophy', { start: '2027-04-09', end: '2027-04-10' }))).toBe(true)
    expect(sure(vietor, subject('Vietor Trophy', { start: '2027-04-12', end: '2027-04-12' }))).toBe(true)
    expect(compare(vietor, subject('Vietor Trophy', { start: '2027-04-17', end: '2027-04-18' }))).toMatchObject({ sure: false })
    expect(compare(vietor, subject('Vietor Trophy', { start: '2027-05-01', end: '2027-05-02' }))).toBeNull()
  })

  it('lets doubtful dates be weeks out, for the same name and host', () => {
    const stale = subject('Mendelblatt Team Race', { racing: 'team', start: '2027-03-03', end: '2027-03-04', unsure: true })
    const real = subject('Mendelblatt Team Race', { racing: 'team', start: '2027-03-13', end: '2027-03-14' })
    expect(sure(stale, real)).toBe(true)
    expect(sure(stale, { ...real, name: 'Hines Team Race' })).toBe(false)
  })

  it("doesn't ask about ones a week apart that others host", () => {
    expect(compare(subject('George Morris', { hosts: [BU] }), subject('Gorge Invite', { start: '2027-04-17', end: '2027-04-18' }))).toBeNull()
  })
})

it('sameNameApart finds one that two sheets have weeks apart', () => {
  const later = subject('Sugar Bowl', { start: '2027-04-24', end: '2027-04-25' })
  expect(sameNameApart(subject('Sugar Bowl'), later)).toBe(true)
  expect(sameNameApart(subject('Sugar Bowl'), { ...later, hosts: [BU] })).toBe(false)
  expect(sameNameApart(subject('Sugar Bowl'), subject('Sugar Bowl'))).toBe(false)
})

it('racingOfRegatta tells match racing by its name', () => {
  expect(racingOfRegatta('Match Race Champs', false, false)).toBe('match')
  expect(racingOfRegatta('ILCA Qualifier', false, true)).toBe('singlehanded')
  expect(racingOfRegatta('Friis', true, false)).toBe('team')
})

describe('pairUp', () => {
  const names = (pairs: { a: Subject; b: Subject }[]) => pairs.map((p) => `${p.a.name} > ${p.b.name}`)

  it('pairs each once, best first', () => {
    const { sure } = pairUp([subject('Oberg'), subject('Vietor')], [subject('Vietor Trophy'), subject('Oberg Trophy')], compare)
    expect(names(sure).sort()).toEqual(['Oberg > Oberg Trophy', 'Vietor > Vietor Trophy'])
  })

  it("doesn't guess between two as good", () => {
    const { sure, possible } = pairUp([subject('Sugar Bowl')], [subject('Sugar Bowl Regatta'), subject('Sugar Bowl Trophy')], compare)
    expect(sure).toEqual([])
    expect(possible).toHaveLength(2)
  })

  it('tells the JV from the open when both are there, and gives the open one to the event left when the women have theirs', () => {
    const both = [subject('Mustang Open JV'), subject('Mustang Open')]
    expect(names(pairUp(both, [subject('Mustang Open'), subject('Mustang Open JV Regatta')], compare).sure).sort()).toEqual(['Mustang Open > Mustang Open', 'Mustang Open JV > Mustang Open JV Regatta'])
    const listed = [subject('Sailpack Oriental', { women: false }), subject("Women's Sailpack Oriental")]
    const here = [subject('Sailpack Oriental Women'), subject('Sailpack Oriental Regatta')]
    expect(names(pairUp(listed, here, compare).sure).sort()).toEqual(['Sailpack Oriental > Sailpack Oriental Regatta', "Women's Sailpack Oriental > Sailpack Oriental Women"])
  })
})
