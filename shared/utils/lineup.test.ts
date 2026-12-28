import { describe, expect, it } from 'vitest'
import {
  answerFor, crewsOnBoats, filledSeats, lineupChanges, lineupText, movePlaced, parsePlace, PLACE_PATTERN, placeLabel, RESERVE, sailsWith, seatPlace, seatsOf, weekendsOf, withEveryone,
  type LineupShape, type Placed,
} from './lineup'

const person = (key: string) => ({ key, name: key.toUpperCase(), gradYear: null as number | null })
const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(person) as [ReturnType<typeof person>, ReturnType<typeof person>, ReturnType<typeof person>, ReturnType<typeof person>]
const at = (...list: [ReturnType<typeof person>, string][]): Placed<ReturnType<typeof person>>[] => list.map(([p, place]) => ({ person: p, place }))
const text = (placed: Placed<{ key: string }>[]) => placed.map((p) => `${p.person.key} ${p.place}`).sort()
const fleet: LineupShape = { racing: 'fleet', teams: 1, divisions: 2, crews: 1 }

describe('seats', () => {
  it('lists every boat of every team, skippers first', () => {
    expect(seatsOf({ ...fleet, teams: 2 }).map(seatPlace)).toEqual([
      '1-A-skipper-1', '1-A-crew-1', '1-B-skipper-1', '1-B-crew-1', '2-A-skipper-1', '2-A-crew-1', '2-B-skipper-1', '2-B-crew-1',
    ])
    expect(seatsOf({ racing: 'singlehanded', teams: 2, divisions: 1, crews: 0 }).map(seatPlace)).toEqual(['1-A-skipper-1', '2-A-skipper-1'])
  })
  it('reads a place back, and only real ones pass', () => {
    expect(parsePlace('2-B-crew-3')).toEqual({ team: 2, division: 'B', role: 'crew', number: 3 })
    expect(parsePlace(RESERVE)).toBeNull()
    expect(['1-A-skipper-1', '9-D-crew-9', 'reserve'].every((p) => PLACE_PATTERN.test(p))).toBe(true)
    expect(['0-A-crew-1', '1-E-crew-1', '1-A-skipper-2', '1-A-crew-0', '', 'reserve2'].some((p) => PLACE_PATTERN.test(p))).toBe(false)
  })
  it('keeps room for people in seats the regatta turned out not to have', () => {
    expect(withEveryone(fleet, at([ann, '2-C-crew-2']))).toEqual({ racing: 'fleet', teams: 2, divisions: 3, crews: 2 })
    expect(withEveryone(fleet, at([ann, RESERVE]))).toEqual(fleet)
  })
  it('counts seats, not reserves', () => {
    expect(filledSeats(fleet, at([ann, '1-A-skipper-1'], [bo, RESERVE]))).toEqual({ filled: 1, seats: 4 })
  })
})

describe('movePlaced', () => {
  const now = at([ann, '1-A-skipper-1'], [bo, '1-B-skipper-1'], [cy, RESERVE])
  it('puts a new person in an empty seat, or in place of someone', () => {
    expect(text(movePlaced(now, di, '1-A-crew-1'))).toEqual(['ann 1-A-skipper-1', 'bo 1-B-skipper-1', 'cy reserve', 'di 1-A-crew-1'])
    expect(text(movePlaced(now, di, '1-A-skipper-1'))).toEqual(['bo 1-B-skipper-1', 'cy reserve', 'di 1-A-skipper-1'])
  })
  it('swaps two people who both have a place', () => {
    expect(text(movePlaced(now, ann, '1-B-skipper-1'))).toEqual(['ann 1-B-skipper-1', 'bo 1-A-skipper-1', 'cy reserve'])
    expect(text(movePlaced(now, cy, '1-A-skipper-1'))).toEqual(['ann reserve', 'bo 1-B-skipper-1', 'cy 1-A-skipper-1'])
  })
  it('adds reserves without replacing any, and takes people out', () => {
    expect(text(movePlaced(now, ann, RESERVE))).toEqual(['ann reserve', 'bo 1-B-skipper-1', 'cy reserve'])
    expect(text(movePlaced(now, bo, null))).toEqual(['ann 1-A-skipper-1', 'cy reserve'])
    expect(movePlaced(now, ann, '1-A-skipper-1')).toBe(now)
  })
})

describe('lineupChanges', () => {
  it('says who came, moved and went, and leaves out everyone else', () => {
    const before = at([ann, '1-A-skipper-1'], [bo, '1-A-crew-1'], [cy, '1-B-skipper-1'])
    const after = at([ann, '1-A-skipper-1'], [bo, '1-B-skipper-1'], [di, RESERVE])
    expect(lineupChanges(before, after)).toEqual({ added: [di], moved: [bo], removed: [cy] })
    expect(lineupChanges(after, after)).toEqual({ added: [], moved: [], removed: [] })
  })
})

describe('what a place is called', () => {
  it('fits the kind of racing', () => {
    expect(placeLabel('1-A-skipper-1', fleet)).toBe('A skipper')
    expect(placeLabel('2-B-crew-1', { ...fleet, teams: 2 })).toBe('Team 2, B crew')
    expect(placeLabel('1-C-crew-1', { racing: 'team', teams: 1, divisions: 3, crews: 1 })).toBe('Boat C crew')
    expect(placeLabel('2-C-crew-1', { racing: 'team', teams: 2, divisions: 3, crews: 1 })).toBe('Team 2, boat C crew')
    expect(placeLabel('1-A-skipper-1', { ...fleet, divisions: 1 })).toBe('Skipper')
    expect(placeLabel('2-A-skipper-1', { racing: 'singlehanded', teams: 3, divisions: 1, crews: 0 })).toBe('Boat 2')
    expect(placeLabel(RESERVE, fleet)).toBe('Reserve')
  })
  it('finds the rest of the boat', () => {
    const boat = at([bo, '1-A-crew-1'], [ann, '1-A-skipper-1'], [cy, '2-A-skipper-1'], [di, RESERVE])
    expect(sailsWith(boat, '1-A-crew-1')).toEqual([ann])
    expect(sailsWith(boat, RESERVE)).toEqual([])
  })
})

describe('lineupText', () => {
  it('has a line for each boat, and says where nobody is', () => {
    const lineup = at([{ ...ann, gradYear: 2027 }, '1-A-skipper-1'], [bo, '1-A-crew-1'], [cy, RESERVE])
    expect(lineupText(lineup, fleet)).toBe("A: ANN '27, BO\nB: (nobody yet), (nobody yet)\nReserves: CY")
  })
  it('tells teams, and team racing boats, apart', () => {
    expect(lineupText(at([ann, '2-A-skipper-1']), { racing: 'team', teams: 2, divisions: 1, crews: 0 })).toBe('Team 1\nBoat A: (nobody yet)\nTeam 2\nBoat A: ANN')
  })
})

describe('crewsOnBoats', () => {
  const classes = [{ name: 'FJ', crews: 1 }, { name: '420', crews: 1 }, { name: 'Colgate 26', crews: 3 }, { name: 'J-70', crews: 3 }, { name: 'ILCA 7', crews: 0 }, { name: 'Navy 44', crews: 9 }]
  it('reads the names people give boats', () => {
    expect(crewsOnBoats('Colgate 26s', classes)).toBe(3)
    expect(crewsOnBoats('J/70', classes)).toBe(3)
    expect(crewsOnBoats('NAVY 44s', classes)).toBe(9)
    expect(crewsOnBoats('FJs & 420s', classes)).toBe(1)
    expect(crewsOnBoats('ILCA 7', classes)).toBe(0)
  })
  it("doesn't guess", () => {
    expect(crewsOnBoats('Keelboat', classes)).toBeNull()
    expect(crewsOnBoats(null, classes)).toBeNull()
  })
})

describe('weekends', () => {
  it('goes by the week a regatta is in, and by every one it touches', () => {
    expect(weekendsOf({ startDate: '2027-03-20', endDate: '2027-03-21' })).toEqual(['2027-03-20'])
    expect(weekendsOf({ startDate: '2027-03-19', endDate: '2027-03-19' })).toEqual(['2027-03-20'])
    expect(weekendsOf({ startDate: '2027-05-26', endDate: '2027-06-05' })).toEqual(['2027-05-29', '2027-06-05'])
  })
  it("only counts someone as free when they've said so for all of it", () => {
    const [free, cant] = [{ free: true }, { free: false }]
    expect(answerFor([free])).toBe(free)
    expect(answerFor([free, undefined])).toBeNull()
    expect(answerFor([undefined, cant])).toBe(cant)
    expect(answerFor([undefined])).toBeNull()
  })
})
