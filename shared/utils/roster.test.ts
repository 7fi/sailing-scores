import { describe, expect, it } from 'vitest'
import { hasLeft, likeness, samePerson, seniorYear, type KnownSailor } from './roster'

it('the class graduating is the same in fall and spring', () => {
  expect([seniorYear('f26'), seniorYear('s27'), seniorYear('f27')]).toEqual([2027, 2027, 2028])
})

describe('hasLeft', () => {
  it('goes by class year', () => {
    expect(hasLeft({ gradYear: 2027, lastSeason: 's26' }, 's27')).toBe(false)
    expect(hasLeft({ gradYear: 2026, lastSeason: 's26' }, 'f26')).toBe(true)
    expect(hasLeft({ gradYear: 2026, lastSeason: null }, 'f26')).toBe(true)
  })
  it('keeps a fifth-year who sailed this academic year, and not the one after', () => {
    expect(hasLeft({ gradYear: 2026, lastSeason: 'f26' }, 's27')).toBe(false)
    expect(hasLeft({ gradYear: 2026, lastSeason: 's27' }, 'f27')).toBe(true)
  })
  it('goes by when they last sailed without a class year', () => {
    expect(hasLeft({ gradYear: null, lastSeason: 'f23' }, 's27')).toBe(false)
    expect(hasLeft({ gradYear: null, lastSeason: 's23' }, 's27')).toBe(true)
    expect(hasLeft({ gradYear: null, lastSeason: null }, 's27')).toBe(false)
  })
})

describe('likeness', () => {
  const known = (over: Partial<KnownSailor> = {}): KnownSailor => ({ firstName: 'Matthew', lastName: "O'Brien", gradYear: 2028, lastSeason: 'f26', here: true, ...over })
  const typed = (name: string, gradYear: number | null = null) => ({ firstName: name.split(' ')[0]!, lastName: name.split(' ').slice(1).join(' '), gradYear })
  it('knows a teammate by name, whatever the accents, case and punctuation', () => {
    expect(likeness(typed('matthew OBrien', 2028), known(), 's27')).toBe('same')
    expect(likeness(typed('Matthew O’Brien'), known(), 's27')).toBe('same')
    expect(likeness(typed('José Díaz', 2028), known({ firstName: 'Jose', lastName: 'Diaz' }), 's27')).toBe('same')
  })
  it('asks when the class years differ, and rules out a namesake from long before', () => {
    expect(likeness(typed('Matthew OBrien', 2029), known(), 's27')).toBe('same')
    expect(likeness(typed('Matthew OBrien', 2030), known(), 's27')).toBe('maybe')
    expect(likeness(typed('Matthew OBrien', 2030), known({ gradYear: 2015, lastSeason: 's15' }), 's27')).toBeNull()
  })
  it('asks about someone who has graduated, unless the class year says it is them', () => {
    const graduate = known({ gradYear: 2024, lastSeason: 's24' })
    expect(likeness(typed('Matthew OBrien'), graduate, 's27')).toBe('maybe')
    expect(likeness(typed('Matthew OBrien', 2024), graduate, 's27')).toBe('same')
  })
  it('offers short names and siblings', () => {
    expect(likeness(typed('Matt OBrien', 2028), known(), 's27')).toBe('maybe')
    expect(likeness(typed('Matt OBrien', 2030), known(), 's27')).toBeNull()
    expect(likeness(typed('Kate OBrien', 2028), known(), 's27')).toBeNull()
  })
  it('never takes a namesake at another school for granted', () => {
    expect(likeness(typed('Matthew OBrien', 2028), known({ here: false }), 's27')).toBe('maybe')
    expect(likeness(typed('Matt OBrien', 2028), known({ here: false }), 's27')).toBeNull()
    expect(likeness(typed('Matthew OBrien'), known({ here: false, gradYear: 2019 }), 's27')).toBeNull()
  })
})

it('samePerson takes one name and a class year at most one apart', () => {
  expect(samePerson({ name: 'Mary-Kate Doe', gradYear: 2030 }, { name: 'Mary Kate Doe', gradYear: null })).toBe(true)
  expect(samePerson({ name: 'Mary Doe', gradYear: 2030 }, { name: 'Mary Doe', gradYear: 2028 })).toBe(false)
  expect(samePerson({ name: '', gradYear: null }, { name: '', gradYear: null })).toBe(false)
})
