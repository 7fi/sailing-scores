import { describe, expect, it } from 'vitest'
import { ownRecords } from './ownRecord'

const record = (name: string, gradYear: number | null = 2028, lastSeason: string | null = 'f26') => {
  const [firstName, lastName] = name.split('|') as [string, string]
  return { firstName, lastName, gradYear, lastSeason }
}
const suggested = (name: string, ...records: ReturnType<typeof record>[]) =>
  ownRecords(name, records, 'f26').map((r) => `${r.firstName} ${r.lastName} ${r.gradYear ?? ''}`.trim())

describe('ownRecords', () => {
  it('knows a name with a middle name, an accent or other punctuation', () => {
    expect(suggested('Charles Robert Wilkinson', record('Charles|Wilkinson'))).toHaveLength(1)
    expect(suggested('Charles Wilkinson', record('Charles R|Wilkinson'))).toHaveLength(1)
    expect(suggested('José Nunez', record('Jose|Núñez'))).toHaveLength(1)
    expect(suggested('mary kate ohara', record('Mary-Kate|O’Hara'))).toHaveLength(1)
  })

  it('knows short forms either way round', () => {
    for (const [typed, on] of [['Matt', 'Matthew'], ['Charles', 'Charlie'], ['Bill', 'William'], ['Will', 'Bill'], ['Kate', 'Kathryn'], ['Sammy', 'Samuel'], ['Drew', 'Andrew']]) {
      expect(suggested(`${typed} Reed`, record(`${on}|Reed`)), `${typed}, ${on}`).toHaveLength(1)
    }
  })

  it("doesn't take one person's relatives and namesakes for them", () => {
    expect(suggested('Jane Reed', record('John|Reed'), record('Jane|Reeder'), record('Al|Reed'))).toEqual([])
    expect(suggested('Al Reed', record('Alexandra|Reed'))).toEqual([])
  })

  it('knows half of a double last name', () => {
    expect(suggested('Maria Garcia', record('Maria|Garcia Lopez'))).toHaveLength(1)
    expect(suggested('Maria Garcia Lopez', record('Maria|Lopez'))).toHaveLength(1)
    expect(suggested('Maria Garcia Lopez', record('Maria|Garcia-Lopez'))).toHaveLength(1)
  })

  it('puts the likeliest first: still in college, the name as it is, then who sailed last', () => {
    expect(
      suggested('Ben Smith', record('Ben|Smith', 2015, 'f14'), record('Benjamin|Smith', 2029), record('Ben|Smith', 2027, 's25'), record('Ben|Smith', 2028, 'f25')),
    ).toEqual(['Ben Smith 2028', 'Ben Smith 2027', 'Benjamin Smith 2029', 'Ben Smith 2015'])
  })

  it('suggests someone who has left college only for the same name', () => {
    expect(suggested('Ben Smith', record('Benjamin|Smith', 2015, 'f14'), record('Ben|Smith-Jones', 2015, 'f14'))).toEqual([])
    expect(suggested('Ben Smith', record('Ben|Smith', 2015, 'f14'))).toHaveLength(1)
  })

  it('has nothing to go by without a last name', () => {
    expect(suggested('Ben', record('Ben|Smith'))).toEqual([])
    expect(suggested('  ', record('Ben|Smith'))).toEqual([])
  })
})
