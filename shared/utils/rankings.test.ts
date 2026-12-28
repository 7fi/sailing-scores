import { describe, expect, it } from 'vitest'
import { bySeason, likelyText, likelyWords, listHeading, positionMarks, rankingPath, ranksText, ratingMarks, ratingText, roleOf, SAILOR_LISTS, sailorListOf, signed } from './rankings'

describe('ranking text', () => {
  it('names a position on each list', () => {
    expect(ranksText([{ list: 'open', position: 1 }, { list: 'women', position: 3 }])).toBe("1st open, 3rd women's")
    expect(ranksText([{ list: 'skippers', position: 12 }, { list: 'crews', position: 2 }])).toBe('12th skipper, 2nd crew')
    expect(ranksText([{ list: 'singlehanded', position: 4 }])).toBe('4th singlehanded')
    expect(ranksText([])).toBe('')
    expect(listHeading('women-team-racing')).toBe("Women's team racing")
  })
  it('shows a likely range, or one place when it is sure', () => {
    expect(likelyText({ best: 3, worst: 28 })).toBe('3–28')
    expect(likelyText({ best: 1, worst: 1 })).toBe('1')
    expect(likelyWords({ best: 3, worst: 28 })).toBe('3rd to 28th')
    expect(likelyWords({ best: 1, worst: 1 })).toBe('1st')
  })
  it('gives only crew ratings a sign', () => {
    expect(ratingText(2107.6, 'skippers')).toBe('2108')
    expect(ratingText(169.2, 'crews')).toBe('+169')
    expect(ratingText(-12.4, 'crews')).toBe('−12')
    expect(ratingText(-0.3, 'crews')).toBe('0')
    expect([signed(35.6), signed(-0.4), signed(-7.5001)]).toEqual(['+36', '0', '−8'])
  })
  it('links to the page a list is on', () => {
    expect(rankingPath('open')).toBe('/rankings')
    expect(rankingPath('women')).toBe('/rankings?women=1')
    expect(rankingPath('open-team-racing')).toBe('/rankings?racing=team')
    expect(rankingPath('women-team-racing')).toBe('/rankings?racing=team&women=1')
    expect(rankingPath('pairs')).toBe('/rankings/pairs')
    expect(rankingPath('singlehanded')).toBe('/rankings/singlehanded')
  })
  it('goes between a list and the place in the boat it is for', () => {
    expect(SAILOR_LISTS.map(roleOf)).toEqual(['skipper', 'crew', 'singlehanded'])
    expect(SAILOR_LISTS.map(roleOf).map(sailorListOf)).toEqual([...SAILOR_LISTS])
  })
})

describe('positionMarks', () => {
  it('covers the whole range', () => {
    expect(positionMarks(1, 3)).toEqual([1, 2, 3])
    expect(positionMarks(1, 1)).toEqual([1, 2])
    expect(positionMarks(4, 28)).toEqual([3, 5, 10, 20, 50])
  })
  it('leaves some out when there are many, but not the ends', () => {
    expect(positionMarks(1, 262)).toEqual([1, 5, 50, 500])
  })
})

describe('ratingMarks', () => {
  it('covers the whole range in round steps', () => {
    expect(ratingMarks(1893, 2120)).toEqual([1800, 1900, 2000, 2100, 2200])
    expect(ratingMarks(-32, 61)).toEqual([-50, 0, 50, 100])
    expect(ratingMarks(1500, 1500)).toEqual([1500, 1510])
  })
})

describe('bySeason', () => {
  it('keeps the order and starts a group when the season changes', () => {
    expect(bySeason(['2026-11-17', '2026-09-08', '2026-06-02'])).toEqual([
      { season: 'f26', name: 'Fall 2026', days: ['2026-11-17', '2026-09-08'] },
      { season: 's26', name: 'Spring 2026', days: ['2026-06-02'] },
    ])
  })
})
