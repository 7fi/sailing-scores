import { describe, expect, it } from 'vitest'
import { isAhead, pickNext, startHint } from './nextUp'

describe('isAhead', () => {
  const now = { date: '2027-02-02', time: '16:00' }
  const on = (endDate: string, startTime: string | null = null, endTime: string | null = null) => isAhead({ endDate, startTime, endTime }, now)
  it('goes by the end, and by the start without one', () => {
    expect(on('2027-02-02', '15:30', '18:00')).toBe(true)
    expect(on('2027-02-02', '13:00', '15:59')).toBe(false)
    expect(on('2027-02-02', '15:30')).toBe(false)
    expect(on('2027-02-02', '17:00')).toBe(true)
  })
  it('keeps one without times all day', () => {
    expect(on('2027-02-02')).toBe(true)
    expect(on('2027-02-01', '15:30', '18:00')).toBe(false)
    expect(on('2027-02-03', '06:00', '07:00')).toBe(true)
  })
})

describe('pickNext', () => {
  const at = (name: string, startDate: string, part: 'lineup' | 'roster' | 'open' | null = null) => ({ name, part, regatta: { startDate } })
  it('is the soonest, with how many others are that weekend', () => {
    expect(pickNext([at('Sat', '2027-03-20'), at('Both', '2027-03-20'), at('Sun', '2027-03-21'), at('Later', '2027-03-27')])).toMatchObject({ name: 'Sat', more: 2 })
  })
  it('puts one they are in first, and leaves out the ones they are not', () => {
    const coming = [at('Open', '2027-03-20', 'open'), at('Mine', '2027-03-20', 'roster'), at('Sunday', '2027-03-21', 'lineup')]
    expect(pickNext(coming)).toMatchObject({ name: 'Mine', more: 1 })
    expect(pickNext(coming, true)).toMatchObject({ name: 'Mine', more: 2 })
  })
  it("doesn't skip a weekend for one they're in later", () => {
    expect(pickNext([at('Open', '2027-03-20', 'open'), at('Mine', '2027-03-27', 'roster')])).toMatchObject({ name: 'Open', more: 0 })
  })
  it('is nothing without any', () => expect(pickNext([])).toBeNull())
})

describe('startHint', () => {
  const team = { slug: 'brown', schoolName: 'Brown', role: 'coach' as const }
  const nobody = { isAdmin: false, sailor: null, claim: null, teams: [], asked: [], following: [] }
  it('asks someone who has said nothing and has nothing', () => {
    expect(startHint(nobody, null)).toBe('ask')
    expect(startHint({ ...nobody, following: ['ana-lee'] }, null)).toBeNull()
    expect(startHint({ ...nobody, isAdmin: true }, null)).toBeNull()
    expect(startHint(nobody, 'skipped')).toBeNull()
    expect(startHint(nobody, 'spectator')).toBeNull()
  })
  it('says what a sailor or coach has left to do until they have asked', () => {
    expect(startHint({ ...nobody, following: ['ana-lee'] }, 'sailor')).toBe('sailor')
    expect(startHint({ ...nobody, claim: { sailor: { slug: 'ana-lee', name: 'Ana Lee' } } }, 'sailor')).toBeNull()
    expect(startHint(nobody, 'coach')).toBe('coach')
    expect(startHint({ ...nobody, asked: [team] }, 'coach')).toBeNull()
    expect(startHint({ ...nobody, teams: [team] }, 'sailor')).toBeNull()
  })
})
