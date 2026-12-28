import { describe, expect, it } from 'vitest'
import type { TeamRaceInput } from '../scoring/teamRace'
import { blankTeamRace, placesOf, setPlaces, teamRaceForm, teamRaceInput, teamRaceText, togglePlace } from './teamRaceForm'

const tap = (side: 0 | 1, ...places: number[]) => places.reduce((form, p) => togglePlace(form, side, p), blankTeamRace())

describe('entering places', () => {
  it('gives the other team what is left once one has three', () => {
    expect(placesOf(tap(0, 1, 2), 1)).toEqual([])
    const form = tap(0, 1, 2, 5)
    expect([placesOf(form, 0), placesOf(form, 1)]).toEqual([[1, 2, 5], [3, 4, 6]])
  })

  it('works from either team', () => {
    const form = tap(1, 6, 1, 3)
    expect([placesOf(form, 0), placesOf(form, 1)]).toEqual([[2, 4, 5], [1, 3, 6]])
  })

  it('changes a place by taking one back and giving another', () => {
    let form = togglePlace(tap(0, 1, 2, 5), 0, 5)
    expect(teamRaceInput(form)).toBeNull()
    expect(placesOf(form, 1)).toEqual([3, 4, 6])
    form = togglePlace(form, 0, 6)
    expect([placesOf(form, 0), placesOf(form, 1)]).toEqual([[1, 2, 6], [3, 4, 5]])
  })

  it('takes no fourth place', () => {
    expect(placesOf(togglePlace(tap(0, 1, 2, 5), 0, 3), 0)).toEqual([1, 2, 5])
  })
})

describe('what is saved', () => {
  const entered: TeamRaceInput = {
    sides: [
      { boats: [{ place: 1, code: null, points: null }, { place: 2, code: 'OCS', points: null }, { place: 6, code: 'DNF', points: null }], added: 6 },
      { boats: [{ place: 3, code: 'PEN', points: 6 }, { place: 4, code: null, points: null }, { place: 5, code: null, points: null }], added: null },
    ],
    decided: 'team2',
    note: 'Umpires',
  }

  it('comes back the same', () => {
    expect(teamRaceInput(teamRaceForm(entered))).toEqual(entered)
  })

  it('leaves out points of a boat without a code', () => {
    const form = setPlaces(blankTeamRace(), 0, [1, 2, 3])
    form.boats[0]!.points = 4
    expect(teamRaceInput(form)!.sides[0].boats[0]).toEqual({ place: 1, code: null, points: null })
    expect(teamRaceText(form)).toBe(teamRaceText(setPlaces(blankTeamRace(), 0, [1, 2, 3])))
  })

  it('is told apart by its text', () => {
    expect(teamRaceText(teamRaceForm(null))).toBe(teamRaceText(blankTeamRace()))
    expect(teamRaceText(teamRaceForm(entered))).not.toBe(teamRaceText({ ...teamRaceForm(entered), decided: null }))
  })
})
