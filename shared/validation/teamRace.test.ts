import { describe, expect, it } from 'vitest'
import type { TeamRaceBoatInput, TeamRaceInput } from '../scoring/teamRace'
import { validateTeamRace } from './teamRace'

const boat = (place: number, more: Partial<TeamRaceBoatInput> = {}): TeamRaceBoatInput => ({ place, code: null, points: null, ...more })
const race = (one: TeamRaceBoatInput[], two: TeamRaceBoatInput[], more: Partial<TeamRaceInput> = {}): TeamRaceInput => ({
  sides: [{ boats: one, added: null }, { boats: two, added: null }],
  decided: null,
  note: null,
  ...more,
})

describe('validateTeamRace', () => {
  it('accepts a race where everyone has a place', () => {
    expect(validateTeamRace(race([boat(1), boat(2), boat(5)], [boat(3), boat(4), boat(6, { code: 'DNF' })]))).toEqual([])
  })
  it('refuses two boats in one place', () => {
    expect(validateTeamRace(race([boat(1), boat(2), boat(5)], [boat(3), boat(5), boat(6)]))).toEqual(['Give each boat a different place from 1 to 6.'])
  })
  it('wants points where the code has none of its own', () => {
    expect(validateTeamRace(race([boat(1, { code: 'RDG' }), boat(2), boat(5)], [boat(3), boat(4), boat(6, { code: 'PEN' })]))).toHaveLength(2)
    expect(validateTeamRace(race([boat(1, { code: 'RDG', points: 2 }), boat(2), boat(5)], [boat(3), boat(4), boat(6, { code: 'PEN', points: 6 })]))).toEqual([])
  })
  it('wants a reason for a winner decided by hand', () => {
    expect(validateTeamRace(race([boat(1), boat(2), boat(5)], [boat(3), boat(4), boat(6)], { decided: 'team2', note: ' ' }))).toHaveLength(1)
    expect(validateTeamRace(race([boat(1), boat(2), boat(5)], [boat(3), boat(4), boat(6)], { decided: 'tie', note: 'Abandoned near the finish' }))).toEqual([])
  })
})
