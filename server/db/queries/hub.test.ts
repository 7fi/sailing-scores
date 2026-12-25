import { describe, expect, it } from 'vitest'
import type { HubPerson } from '../../../shared/types/hub'
import { matchPeople, type ListRow } from './hub'

const person = (key: string, sailorId: number | null, userId: string | null, name: string): HubPerson => ({
  key, sailorId, userId, name, slug: null, gradYear: null, role: null,
})
const row = (sailor_id: number | null, user_id: string | null, name = 'From the list'): ListRow => ({ sailor_id, user_id, name, slug: null, grad_year: null })

const ann = person('s1', 1, 'ann', 'Ann')
const ben = person('s2', 2, null, 'Ben')
const coach = person('ucoach', null, 'coach', 'Coach')
const team = [ann, ben, coach]

describe('matchPeople', () => {
  it('finds sailors with and without accounts, and managers', () => {
    expect(matchPeople([row(2, null), row(null, 'coach'), row(1, 'ann')], team)).toEqual([ann, ben, coach])
  })
  it('finds someone listed by account who has since claimed a sailor, once', () => {
    expect(matchPeople([row(null, 'ann'), row(1, 'ann')], team)).toEqual([ann])
  })
  it('finds a sailor who has left the rosters but still coaches', () => {
    expect(matchPeople([row(9, 'coach')], team)).toEqual([coach])
  })
  it('keeps people who have left the team', () => {
    expect(matchPeople([row(7, null, 'Gone')], team)).toMatchObject([{ key: 's7', name: 'Gone', userId: null }])
  })
})
