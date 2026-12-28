import { describe, expect, it } from 'vitest'
import { codesText, otherPlaces, parsePlaces, placesText, racePenalties, scoreTeamRace, type TeamRaceBoatInput, type TeamRaceCode, type TeamRaceInput } from './teamRace'

type Boat = number | [place: number, code: TeamRaceCode, points?: number]
const boat = (b: Boat): TeamRaceBoatInput => (typeof b === 'number' ? { place: b, code: null, points: null } : { place: b[0], code: b[1], points: b[2] ?? null })
const race = (one: Boat[], two: Boat[], more: Partial<Pick<TeamRaceInput, 'decided'>> & { added?: [number, number] } = {}) => ({
  sides: [
    { boats: one.map(boat), added: more.added?.[0] ?? null },
    { boats: two.map(boat), added: more.added?.[1] ?? null },
  ] as TeamRaceInput['sides'],
  decided: more.decided ?? null,
})

describe('scoring a team race (RRS D3)', () => {
  it('gives the race to the lower total', () => {
    expect(scoreTeamRace(race([1, 2, 5], [3, 4, 6]))).toMatchObject({ totals: [8, 13], result: 'team1', brokenByFirst: false })
    expect(scoreTeamRace(race([1, 4, 6], [2, 3, 5]))).toMatchObject({ totals: [11, 10], result: 'team2' })
  })

  it('gives equal totals to the team without first place (D3.4)', () => {
    const r = scoreTeamRace(race([1, 4, 5], [2, 3, [6, 'PEN', -1]]))
    expect(r.totals).toEqual([10, 10])
    expect(r).toMatchObject({ result: 'team2', brokenByFirst: true })
    expect(scoreTeamRace(race([2, 3, [6, 'PEN', -1]], [1, 4, 5])).result).toBe('team1')
  })

  it('scores a boat that did not start, finish or retired 6, and moves up the boats behind her (D3.1(a), (e))', () => {
    const r = scoreTeamRace(race([1, [2, 'RET'], 5], [3, 4, 6]))
    expect(r.boats.map((side) => side.map((b) => [b.finish, b.score]))).toEqual([[[1, 1], [4, 4], [6, 6]], [[2, 2], [3, 3], [5, 5]]])
    expect(r.totals).toEqual([11, 10])
    // Two boats out: each scores 6, not 5 and 6.
    expect(scoreTeamRace(race([1, 2, 3], [4, [5, 'DNF'], [6, 'DNS']])).totals).toEqual([6, 16])
  })

  it('adds points to a boat that keeps her place: 10 for OCS, 6 for DSQ and NSC', () => {
    expect(scoreTeamRace(race([1, 2, [3, 'OCS']], [4, 5, 6])).totals).toEqual([16, 15])
    expect(scoreTeamRace(race([1, 2, [3, 'DSQ']], [4, 5, 6])).totals).toEqual([12, 15])
    expect(scoreTeamRace(race([1, 2, [3, 'NSC']], [4, 5, 6])).totals).toEqual([12, 15])
    // As techscore has them: a DSQ of the boat in 2nd is "8 points (Orig: 2)".
    const dsq = race([1, [2, 'DSQ'], 3], [4, 5, 6])
    expect(racePenalties(scoreTeamRace(dsq), dsq)).toEqual([{ side: 0, type: 'DSQ', amount: '8 points (Orig: 2)' }])
  })

  it('still counts first place for a boat penalized after winning', () => {
    expect(scoreTeamRace(race([[1, 'PEN', 1], 4, 5], [2, 3, 6]))).toMatchObject({ totals: [11, 11], result: 'team2', brokenByFirst: true })
  })

  it('takes points on top of a code, given points, and points on a team', () => {
    expect(scoreTeamRace(race([1, 2, [6, 'DNF', 6]], [3, 4, 5])).totals).toEqual([15, 12])
    expect(scoreTeamRace(race([1, [6, 'BKD', 2], 5], [2, 3, 4])).totals).toEqual([8, 9])
    const added = race([1, 2, 5], [3, 4, 6], { added: [6, 0] })
    expect(scoreTeamRace(added)).toMatchObject({ totals: [14, 13], result: 'team2' })
    expect(racePenalties(scoreTeamRace(added), added)).toEqual([{ side: 0, type: 'PEN', amount: '+6 points' }])
  })

  it('takes a decision over the points, and ties only when nobody finished', () => {
    expect(scoreTeamRace(race([1, 2, 3], [4, 5, 6], { decided: 'team2' }))).toMatchObject({ byPoints: 'team1', result: 'team2' })
    expect(scoreTeamRace(race([1, 2, 3], [4, 5, 6], { decided: 'tie' })).result).toBe('tie')
    const none = scoreTeamRace(race([[1, 'DNS'], [2, 'DNS'], [3, 'DNS']], [[4, 'DNF'], [5, 'DNF'], [6, 'DNF']]))
    expect(none).toMatchObject({ totals: [18, 18], result: 'tie', brokenByFirst: false })
  })
})

describe('places as typed', () => {
  it('reads three places however they are written', () => {
    for (const text of ['1-2-5', '125', '5 1 2', '1, 2, 5', '1–2–5', '2.1.5']) expect(parsePlaces(text)).toEqual([1, 2, 5])
    for (const text of ['', '12', '1255', '1-1-5', '1-2-7', '0-1-2', 'abc']) expect(parsePlaces(text)).toBeNull()
    expect(otherPlaces([1, 2, 5])).toEqual([3, 4, 6])
  })

  it('writes places and codes as techscore does', () => {
    const { boats } = scoreTeamRace(race([1, [2, 'DNF'], 5], [3, 4, [6, 'DSQ']]))
    expect(boats.map(placesText)).toEqual(['1-4-6', '2-3-5'])
    expect(boats.map(codesText)).toEqual(['DNF', 'DSQ'])
    expect(codesText([{ code: null }])).toBeNull()
  })
})
