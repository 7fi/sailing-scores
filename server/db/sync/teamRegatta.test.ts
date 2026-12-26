import { describe, expect, it } from 'vitest'
import { parseRecord, parseTeamRaces, parseTeamRanking, parseTeamRotation, parseTeamSailors } from './teamPages'
import { buildTeamRegatta, countedRounds, recordChange } from './teamRegatta'

// Pages for a regatta of three teams, two of them Coast Guard's, in techscore's markup. Boston College and Bears 2
// tie on wins and sail off for first in a round that isn't called one. Bears 1 loses a win to a penalty.
const TEAMS = {
  bc: { id: 101, link: 'boston-college', full: 'Boston College', short: 'Boston College', code: 'BC', name: 'Eagles' },
  cg1: { id: 102, link: 'coast-guard', full: 'U. S. Coast Guard Academy', short: 'Coast Guard', code: 'CGA', name: 'Bears 1' },
  cg2: { id: 103, link: 'coast-guard', full: 'U. S. Coast Guard Academy', short: 'Coast Guard', code: 'CGA', name: 'Bears 2' },
}
type Key = keyof typeof TEAMS
const img = (t: Key) => `<img src="/inc/img/schools/${TEAMS[t].code}-40.png" alt="${TEAMS[t].short}" />`
const link = (t: Key) => `<a href="/schools/${TEAMS[t].link}/s26/">${TEAMS[t].full}</a>`

const rank = (t: Key, place: number, record: string, tiebreak = '') =>
  `<tr class="row0 team-${TEAMS[t].id}"><td class="tiebreaker" title="${tiebreak}"></td><td>${place}</td><td class="burgee-cell">${img(t)}</td><td>${link(t)}</td><td class="teamname">${TEAMS[t].name}</td><td>${record}</td><td></td></tr>`
const penalty = (t: Key, race: string, type: string, amount: string, comment = '') =>
  `<tr><td class="teamname"><span>${link(t)} ${TEAMS[t].name}</span></td><td>${race}</td><td>${type}</td><td>${amount}</td><td>${comment}</td></tr>`
const FULL_SCORES = `<table id="teamranking-summary"><tbody>
  ${rank('bc', 1, '2/1', 'Won sail-off')}${rank('cg2', 2, '2/1')}
  <tr><td class="tr-rank-group" colspan="7">Silver</td></tr>${rank('cg1', 3, '-1/3')}</tbody></table>
  <table class="penalty-table"><tbody>${penalty('cg1', 'A', 'MRP', '-1 wins, +1 losses', 'Rule 2')}${penalty('bc', '4', 'DNF', '6 points (Orig: 6)')}</tbody></table>`

const round = (name: string) => `<tr class="roundrow"><th colspan="8">${name}</th></tr>`
const race = (n: number, a: Key, b: Key, won: 1 | 2 | 'tie' | null, x = '', y = '') => {
  const css = (side: 1 | 2) => (won === 'tie' ? 'tr-tie' : won ? (won === side ? 'tr-win' : 'tr-lose') : '')
  return `<tr><td>${n}</td><td class="team1">${img(a)}</td><td class="${css(1)} team1">${link(a)} ${TEAMS[a].name}</td><td>${x}</td><td class="vscell">vs</td><td>${y}</td><td class="${css(2)} team2">${link(b)} ${TEAMS[b].name}</td><td class="team2">${img(b)}</td></tr>`
}
const all = (...rows: string[]) => `<table class="teamscorelist"><tbody>${rows.join('')}</tbody></table>`
const ALL = all(
  round('Round 1'),
  race(1, 'bc', 'cg1', 1, '1-2-6', '3-4-5'),
  race(2, 'cg2', 'bc', 2, '4-5-6', '1-2-3'),
  race(3, 'cg1', 'cg2', 2, '2-5-6', '1-3-4'),
  round('Final'),
  race(4, 'bc', 'cg2', 2, '4-5-6 DNF', '1-2-3'),
  round('For first'),
  race(5, 'bc', 'cg2', 1, '1-2-4', '3-5-6'),
)

const sailor = (slug: string, name: string) => `<td class="sailor"><a href="/sailors/${slug}/">${name}</a></td>`
const NO_ONE = '<td class="sailor"></td>'
const MAIN = `<table class="teamranking results"><tbody>
  <tr class="row0 team-101"><td></td><td>1</td><td class="burgee-cell">${img('bc')}</td><td>${link('bc')}</td><td>Eagles</td><td>2/1</td>${sailor('ryan', "Ryan M &#039;27")}${sailor('damien', "Damien B &#039;27")}</tr>
  <tr class="row0">${sailor('cody', "Cody R &#039;29")}${sailor('cody', "Cody R &#039;29")}</tr>
  <tr class="row0 team-102"><td></td><td>3</td><td class="burgee-cell">${img('cg1')}</td><td>${link('cg1')}</td><td>Bears 1</td><td>-1/3</td>${NO_ONE}${sailor('ann', "Ann C &#039;28")}</tr></tbody></table>`

const boats = (...crews: string[][]) =>
  `<td class="tr-boattable"><table class="tr-boats"><tbody>${crews.map((names, i) => `<tr class="tr-boat-${'ABC'[i]}"><td>${names.join('<br />')}</td></tr>`).join('')}</tbody></table></td>`
const X = '<td class="tr-ns">X</td>'
const SAILORS = `<h3>Round 1</h3><table class="teamregistrations"><tbody><tr class="tr-cols"><td></td><th>Boston College</th><th>Coast Guard</th></tr>
  <tr class="tr-row team-101"><th>Boston College Eagles</th>${X}${boats(["Ryan M &#039;27", "Damien B &#039;27"], ["Cody R &#039;29"], ['No show'])}</tr>
  <tr class="tr-row team-102"><th>Coast Guard Bears 1</th>${boats(["Ann C &#039;28"], ["Some One &#039;28"])}${X}</tr></tbody></table>
  <h3>Final</h3><table class="teamregistrations"><tbody><tr class="tr-row team-101"><th>Boston College Eagles</th>${X}${boats(["Damien B &#039;27", "Cody R &#039;29"])}</tr>
  <tr class="tr-row team-103"><th>Coast Guard Bears 2</th><td></td>${X}</tr></tbody></table>`

const sails = (team: 1 | 2, nums: string[], color: string) =>
  nums.map((n) => `<td class="sail team${team}">${n}<span class="sail-color" style="background:${color};"></span></td>`).join('')
const posted = (n: number, a: Key, b: Key, x: string[], y: string[]) =>
  `<tr><td>${n}</td><td class="team1">${img(a)}</td><td class="team1">${link(a)} ${TEAMS[a].name}</td>${sails(1, x, '#f80')}<td class="vscell">vs</td>${sails(2, y, '#00f')}<td class="team2">${link(b)} ${TEAMS[b].name}</td><td class="team2">${img(b)}</td></tr>`
const flight = (label: string) => `<tr class="tr-flight"><td colspan="12">${label}</td></tr>`
// Races 1 and 2 swapped after this was posted, and race 1's teams were the other way round.
const ROTATION = `<h3>Round 1</h3><table class="tr-rotation-table"><tbody>
  ${flight('Flight 1 (Round 1)')}${posted(1, 'cg2', 'bc', ['7', '8', '9'], ['1', '2', '3'])}${posted(2, 'cg1', 'bc', ['4', '5', '6'], ['1', '2', '3'])}
  ${flight('Flight 2 (Round 1)')}${posted(3, 'cg1', 'cg2', ['4', '5', '6'], ['7', '8', '9'])}</tbody></table>`

const pages = { main: MAIN, fullScores: FULL_SCORES, all: ALL, sailors: SAILORS, rotations: ROTATION }
const nothing = { main: null, fullScores: null, all: null, sailors: null, rotations: null }

describe("techscore's team racing pages", () => {
  it('reads the ranking with its groups, tiebreaks and penalties', () => {
    const { teams, penalties } = parseTeamRanking(FULL_SCORES)!
    expect(teams[0]).toEqual({
      teamLink: 'boston-college', school: 'Boston College', burgee: 'BC', boatName: 'Eagles', id: '101',
      place: 1, tiebreak: 'Won sail-off', wins: 2, losses: 1, ties: 0, group: 1,
    })
    expect(teams.map((t) => [t.school, t.boatName, t.wins, t.group])).toEqual([
      ['Boston College', 'Eagles', 2, 1], ['Coast Guard', 'Bears 2', 2, 1], ['Coast Guard', 'Bears 1', -1, 2],
    ])
    expect(penalties[0]).toEqual({ teamLink: 'coast-guard', boatName: 'Bears 1', race: 'All', type: 'MRP', amount: '-1 wins, +1 losses', comment: 'Rule 2' })
    expect(penalties[1]).toMatchObject({ race: '4', comment: null })
  })

  it('has no ranking before racing', () => {
    expect(parseTeamRanking('<table id="teamranking-summary"><tbody></tbody></table>')).toBeNull()
  })

  it('reads fractions and ties in records', () => {
    expect(parseRecord('17.50/4')).toEqual({ wins: 17.5, losses: 4, ties: 0 })
    expect(parseRecord('3/2/1')).toEqual({ wins: 3, losses: 2, ties: 1 })
    expect(parseRecord('')).toBeNull()
  })

  it('reads who won each race, the places and their codes', () => {
    const races = parseTeamRaces(ALL)
    expect(races.map((r) => [r.round, r.number, r.winner])).toEqual([
      ['Round 1', 1, 1], ['Round 1', 2, 2], ['Round 1', 3, 2], ['Final', 4, 2], ['For first', 5, 1],
    ])
    expect(races[3]).toMatchObject({ places: ['4-5-6', '1-2-3'], codes: ['DNF', null] })
    const odd = parseTeamRaces(all(round('Round 1'), race(1, 'bc', 'cg1', 'tie', '1-4-5', '2-3-6'), race(2, 'bc', 'cg2', null), race(3, 'bc', 'cg2', 2, '4-5-6DNS,DNS', '1-2-3')))
    expect(odd.map((r) => r.winner)).toEqual(['tie', null, 2])
    expect(odd[1]).toMatchObject({ places: [null, null], codes: [null, null] })
    expect(odd[2]!.codes[0]).toBe('DNS,DNS')
  })

  it("reads each team's skippers and crews", () => {
    const sailors = parseTeamSailors(MAIN)
    expect(sailors.get('101')!.map((s) => [s.link, s.role, s.shown])).toEqual([
      ['ryan', 'skipper', "Ryan M '27"], ['damien', 'crew', "Damien B '27"], ['cody', 'skipper', "Cody R '29"], ['cody', 'crew', "Cody R '29"],
    ])
    expect(sailors.get('102')!.map((s) => [s.link, s.role, s.gradYear])).toEqual([['ann', 'crew', 2028]])
  })

  it('reads the boats of each race in the rotation', () => {
    const [first, , third] = parseTeamRotation(ROTATION)
    expect(first).toMatchObject({ round: 'Round 1', number: 1, flight: 1, boat: null })
    expect(first!.boats).toEqual([
      [{ sail: '7', color: '#f80' }, { sail: '8', color: '#f80' }, { sail: '9', color: '#f80' }],
      [{ sail: '1', color: '#00f' }, { sail: '2', color: '#00f' }, { sail: '3', color: '#00f' }],
    ])
    expect(third!.flight).toBe(2)
  })
})

describe('buildTeamRegatta', () => {
  const built = buildTeamRegatta(pages)
  const [BC, CG2, CG1] = [0, 1, 2]

  it('puts the teams in order of the ranking, telling a school\'s apart', () => {
    expect(built.entries.map((e) => `${e.school} ${e.name}`)).toEqual(['Boston College Eagles', 'Coast Guard Bears 2', 'Coast Guard Bears 1'])
    expect(built.results.map((r) => [r.place, r.wins, r.losses])).toEqual([[1, 2, 1], [2, 2, 1], [3, -1, 3]])
  })

  it('finds the round the records leave out, whatever it is called', () => {
    expect(built.rounds).toEqual([{ name: 'Round 1', counted: true }, { name: 'Final', counted: true }, { name: 'For first', counted: false }])
    expect(built.recordsOff).toBe(0)
  })

  it('keeps who won and the places on the right side', () => {
    expect(built.races.map((r) => [r.number, r.entries, r.result])).toEqual([
      [1, [BC, CG1], 'team1'], [2, [CG2, BC], 'team2'], [3, [CG1, CG2], 'team2'], [4, [BC, CG2], 'team2'], [5, [BC, CG2], 'team1'],
    ])
  })

  it('finds the boats by who is racing, not by race number', () => {
    const sailsOf = (i: number) => built.races[i]!.boats?.map((side) => side.map((b) => b.sail).join(' '))
    expect(sailsOf(0)).toEqual(['1 2 3', '4 5 6'])
    expect(sailsOf(1)).toEqual(['7 8 9', '1 2 3'])
    expect(sailsOf(3)).toBeUndefined()
    expect(built.races.map((r) => r.flight)).toEqual([1, 1, 2, null, null])
  })

  it('puts sailors in their races, as skipper or crew', () => {
    const rp = built.rp.map((r) => `${built.races[r.race]!.number}${r.division} ${built.sailors.get(r.sailorKey)!.link} ${r.role}`)
    // Cody did both: skipper when alone or named first, crew when named second.
    expect(rp).toEqual(['1A ryan skipper', '1A damien crew', '1B cody skipper', '1A ann crew', '4A damien crew', '4A cody crew'])
    expect(built.rpUnmatched).toBe(1)
  })

  it('gives a race number used twice a new one', () => {
    const twice = buildTeamRegatta({ ...nothing, all: all(round('Round 1'), race(1, 'bc', 'cg1', 1), race(2, 'bc', 'cg2', 1), round('Sail off'), race(2, 'cg1', 'cg2', 1)) })
    expect(twice.races.map((r) => [r.number, twice.rounds[r.round]!.name])).toEqual([[1, 'Round 1'], [2, 'Round 1'], [3, 'Sail off']])
  })

  it('takes the teams and races from the rotation before racing', () => {
    const before = buildTeamRegatta({ ...nothing, rotations: ROTATION })
    expect(before.entries).toHaveLength(3)
    expect(before.results).toEqual([])
    expect(before.races.map((r) => [r.number, r.result, r.boats?.[0].length])).toEqual([[1, null, 3], [2, null, 3], [3, null, 3]])
  })

  it('has nothing for a regatta with no pages up', () => {
    expect(buildTeamRegatta(nothing)).toMatchObject({ entries: [], races: [], rounds: [], rp: [] })
  })
})

describe('countedRounds', () => {
  const won = (r: number, a: number, b: number) => ({ round: r, entries: [a, b] as [number, number], result: 'team1' as const })
  const record = (wins: number, losses: number) => ({ wins, losses, ties: 0 })
  const none = [record(0, 0), record(0, 0)]

  it('counts every round if that adds up, even one called a sail-off', () => {
    expect(countedRounds(['Round 1', 'Sail Off'], [won(0, 0, 1), won(1, 0, 1)], [record(2, 0), record(0, 2)], none)).toEqual({ counted: [true, true], recordsOff: 0 })
  })

  it('leaves out as few rounds as it can, the last first', () => {
    const rounds = ['Round 1', 'Round 2', 'Round 3']
    expect(countedRounds(rounds, [won(0, 0, 1), won(1, 0, 1), won(2, 0, 1)], [record(2, 0), record(0, 2)], none).counted).toEqual([true, true, false])
  })

  it("goes by the names when no choice adds up, and says how many records don't", () => {
    expect(countedRounds(['Round 1', 'Sailoff'], [won(0, 0, 1), won(1, 0, 1)], [record(9, 0), record(0, 1)], none)).toEqual({ counted: [true, false], recordsOff: 1 })
  })
})

describe('recordChange', () => {
  it('reads penalties on the record, and nothing from ones in a race', () => {
    expect(recordChange('-2 wins, +2 losses')).toEqual({ wins: -2, losses: 2 })
    expect(recordChange('-0.5 wins')).toEqual({ wins: -0.5, losses: 0 })
    expect(recordChange('-1 win')).toEqual({ wins: -1, losses: 0 })
    expect(recordChange('6 points (Orig: 6)')).toEqual({ wins: 0, losses: 0 })
  })
})
