import { describe, expect, it } from 'vitest'
import { cameShare, cameText, startingMark, tallyMarks } from './attendance'

describe('startingMark', () => {
  it('goes by what people answered', () => {
    expect(startingMark(true, 'going')).toBe('there')
    expect(startingMark(true, 'maybe')).toBe('missed')
    expect(startingMark(true, 'not_going')).toBe('missed')
    expect(startingMark(true, undefined)).toBe('missed')
  })
  it('takes everyone to have come when nobody was asked', () => {
    expect(startingMark(false, undefined)).toBe('there')
  })
})

describe('tallyMarks', () => {
  it('counts late as having come, and leaves excused out', () => {
    const t = tallyMarks(['there', 'there', 'late', 'missed', 'excused'])
    expect(t).toEqual({ there: 2, late: 1, missed: 1, excused: 1, came: 3, of: 4 })
    expect(cameShare(t)).toBe(0.75)
    expect(cameText(t)).toBe('75%')
  })
  it('has no share when nothing counts', () => {
    expect(cameShare(tallyMarks([]))).toBeNull()
    expect(cameShare(tallyMarks(['excused']))).toBeNull()
    expect(cameText(tallyMarks(['excused']))).toBe('–')
  })
  it('rounds to the nearest', () => {
    expect(cameText(tallyMarks(['there', 'there', 'missed']))).toBe('67%')
  })
  it('does not round up to all of them', () => {
    expect(cameText(tallyMarks([...Array(199).fill('there'), 'missed']))).toBe('99%')
    expect(cameText(tallyMarks(['there']))).toBe('100%')
  })
})
