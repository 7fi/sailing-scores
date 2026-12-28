import { describe, expect, it } from 'vitest'
import { matchHandMade } from './write'

describe('matchHandMade', () => {
  const newcomer = (key: string, name: string, gradYear: number | null = 2030, teamId = 5) => ({ key, name, gradYear, teamId })
  const handMade = (id: number, name: string, grad_year: number | null = 2030, team_id = 5) => ({ id, team_id, first_name: name.split(' ')[0]!, last_name: name.split(' ')[1]!, grad_year })
  const match = (...args: Parameters<typeof matchHandMade>) => Object.fromEntries(matchHandMade(...args))

  it('finds the freshman a manager added, whatever the accents and without a class year', () => {
    expect(match([newcomer('jose-diaz', 'José Díaz')], [handMade(1, 'Jose Diaz')])).toEqual({ 'jose-diaz': 1 })
    expect(match([newcomer('jose-diaz', 'José Díaz')], [handMade(1, 'Jose Diaz', null)])).toEqual({ 'jose-diaz': 1 })
  })
  it('leaves alone namesakes on another team or years apart', () => {
    expect(match([newcomer('jane-doe', 'Jane Doe')], [handMade(1, 'Jane Doe', 2030, 6), handMade(2, 'Jane Doe', 2027)])).toEqual({})
  })
  it("doesn't guess between two", () => {
    expect(match([newcomer('jane-doe', 'Jane Doe')], [handMade(1, 'Jane Doe'), handMade(2, 'Jane Doe', null)])).toEqual({})
    expect(match([newcomer('jane-doe', 'Jane Doe'), newcomer('jane-doe-2', 'Jane Doe')], [handMade(1, 'Jane Doe')])).toEqual({})
  })
})
