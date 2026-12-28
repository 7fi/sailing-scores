import { describe, expect, it } from 'vitest'
import { readClassYear, readRoster } from './rosterPaste'

/** "Jane Doe 2030" for each person read. */
const read = (text: string) => readRoster(text, 's27').people.map((p) => `${p.firstName}|${p.lastName}${p.gradYear ? ` ${p.gradYear}` : ''}`)

describe('readRoster', () => {
  it('reads a plain list, numbered or not, with class years written any way', () => {
    expect(read("Jane Doe\n2. Bob Lee '29\n- Mary Kate Smith (2028)\n\n• Cy Orr, 2030\nDi Fox Jr. class of 2027")).toEqual([
      'Jane|Doe', 'Bob|Lee 2029', 'Mary Kate|Smith 2028', 'Cy|Orr 2030', 'Di|Fox Jr. 2027',
    ])
  })
  it('reads a CSV with a header, in any order, and leaves out everything else', () => {
    expect(read('Email,Class Year,Name,Phone\njd@x.edu,2030,Jane Doe,617-555-0101\nbl@x.edu,,"Lee, Bob",')).toEqual(['Jane|Doe 2030', 'Bob|Lee'])
    expect(read('Last Name,First Name,Grad Year\nDoe,Jane,2030\nLee,Bob,28')).toEqual(['Jane|Doe 2030', 'Bob|Lee 2028'])
    expect(read('Sailor\tYear\nJane Doe\tFreshman\nBob Lee\tSr')).toEqual(['Jane|Doe 2030', 'Bob|Lee 2027'])
  })
  it('reads a CSV without one', () => {
    expect(read('jd@x.edu,2030,Jane Doe\nbl@x.edu,2029,Bob Lee')).toEqual(['Jane|Doe 2030', 'Bob|Lee 2029'])
    expect(read('Jane\tDoe\t2030\nBob\tLee\t2029')).toEqual(['Jane|Doe 2030', 'Bob|Lee 2029'])
    expect(read('Jane,Doe,2030\nBob,Lee,2029')).toEqual(['Jane|Doe 2030', 'Bob|Lee 2029'])
  })
  it('takes last names first when they are written that way', () => {
    expect(read('Doe, Jane\nVan Dyke, Mary Kate\nLee, Bob 2029')).toEqual(['Jane|Doe', 'Mary Kate|Van Dyke', 'Bob|Lee 2029'])
    expect(readRoster('Doe, Jane', 's27').eitherOrder).toBe(true)
    expect(readRoster('Jane Doe', 's27').eitherOrder).toBe(false)
  })
  it('reads several people on a line, as from an email', () => {
    expect(read('Jane Doe <jd@x.edu>, Bob Lee <bl@x.edu>, "Orr, Cy" <co@x.edu>')).toEqual(['Jane|Doe', 'Bob|Lee', 'Cy|Orr'])
    expect(read('Jane Doe; Bob Lee; Cy Orr')).toEqual(['Jane|Doe', 'Bob|Lee', 'Cy|Orr'])
    expect(read("Jane Doe, 2030, Bob Lee, 2028")).toEqual(['Jane|Doe 2030', 'Bob|Lee 2028'])
  })
  it('keeps nothing of an email address', () => {
    expect(JSON.stringify(readRoster('Jane Doe jane.doe@x.edu\nbob@x.edu', 's27'))).not.toMatch(/@|x\.edu|bob/)
  })
  it('says which lines it could not read', () => {
    const { people, unread } = readRoster('Varsity 2027\nCher\nJane Doe', 's27')
    expect(people).toHaveLength(1)
    expect(unread).toContain('Cher')
  })
  it('lists someone once, and tidies names in capitals', () => {
    expect(read("JANE DOE\nJane Doe, 2030\nanne-marie o'neil\nJohn van der Berg\nJANE DOE 2027")).toEqual(['Jane|Doe 2030', "Anne-Marie|O'Neil", 'John van der|Berg', 'Jane|Doe 2027'])
  })
  it('tells Ms. So from a sophomore', () => {
    expect(read('So, Jane\nLee, Bob')).toEqual(['Jane|So', 'Bob|Lee'])
    expect(read('Jane Doe, So\nBob Lee, Fr')).toEqual(['Jane|Doe 2029', 'Bob|Lee 2030'])
  })
  it('reads nothing from nothing', () => {
    expect(readRoster(' \n,,\n', 's27')).toEqual({ people: [], unread: [], eitherOrder: false })
  })
})

it('two digits are a class year only for people at college now', () => {
  expect(['27', "'31", '2019', '19', '99', 'junior', 'Class of 2028', 'c/o 28', 'A'].map((t) => readClassYear(t, 's27'))).toEqual([2027, 2031, 2019, null, null, 2028, 2028, 2028, null])
})
