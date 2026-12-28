import { describe, expect, it } from 'vitest'
import { lineupProblems, seatsNeeded } from './planWeekend'

const [sat, sun] = ['2027-03-20', '2027-03-21']
const both = { startDate: sat, endDate: sun }

describe('seatsNeeded', () => {
  it('adds up the regattas of a day', () => {
    expect(seatsNeeded([{ ...both, seats: 4 }, { ...both, seats: 8 }])).toEqual({ seats: 12, day: null })
  })
  it("doesn't add a Saturday regatta to a Sunday one", () => {
    expect(seatsNeeded([{ startDate: sat, endDate: sat, seats: 4 }, { startDate: sun, endDate: sun, seats: 6 }])).toEqual({ seats: 6, day: sun })
    expect(seatsNeeded([{ ...both, seats: 4 }, { startDate: sat, endDate: sat, seats: 4 }])).toEqual({ seats: 8, day: sat })
  })
  it('is nothing without regattas', () => {
    expect(seatsNeeded([])).toEqual({ seats: 0, day: null })
  })
})

describe('lineupProblems', () => {
  const placed = (...keys: string[]) => keys.map((key) => ({ person: { key, name: key.toUpperCase() }, place: 'reserve' }))
  const one = { eventId: 1, title: 'One', ...both, placed: placed('ann', 'bo', 'cy') }
  const none = { answers: new Map(), onTeam: new Set(['ann', 'bo', 'cy']) }
  it('finds people down for two regattas at once, but not on different days', () => {
    const two = { eventId: 2, title: 'Two', startDate: sun, endDate: sun, placed: placed('bo') }
    const saturday = { eventId: 3, title: 'Three', startDate: sat, endDate: sat, placed: placed('bo') }
    expect(lineupProblems(one, [one, two], none)).toEqual([{ key: 'bo', name: 'BO', trouble: 'also at Two' }])
    expect(lineupProblems(two, [saturday], none)).toEqual([])
  })
  it('finds people who said they can’t, or left', () => {
    const answers = new Map([['ann', { free: false, reason: 'Exam' }], ['bo', { free: true, reason: null }]])
    expect(lineupProblems(one, [], { answers, onTeam: new Set(['ann', 'bo']) })).toEqual([
      { key: 'ann', name: 'ANN', trouble: "can't come (Exam)" }, { key: 'cy', name: 'CY', trouble: 'not on the team any more' },
    ])
  })
  it('says all that’s wrong for one person at once', () => {
    const others = ['Two', 'Three'].map((title, i) => ({ eventId: i + 2, title, ...both, placed: placed('ann') }))
    expect(lineupProblems(one, others, { ...none, answers: new Map([['ann', { free: false, reason: null }]]) })).toEqual([{ key: 'ann', name: 'ANN', trouble: "can't come, also at Two, Three" }])
  })
})
