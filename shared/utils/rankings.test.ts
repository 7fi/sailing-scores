import { describe, expect, it } from 'vitest'
import { bySeason, likelyLines, likelyText, likelyWords, listHeading, positionMarks, rankingPath, ranksText, ratingMarks, ratingText, roleOf, SAILOR_LISTS, sailorListOf, signed, teamRankingYears } from './rankings'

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
  it('draws likely ranges around one dot, longer whenever there are more places in them', () => {
    const top = { position: 1, best: 1, worst: 4 }
    const middle = { position: 79, best: 72, worst: 94 }
    const bottom = { position: 150, best: 120, worst: 152 }
    const sure = { position: 155, best: 155, worst: 155 }
    const line = likelyLines([top, middle, bottom, sure])
    const [t, m, b, s] = [line(top), line(middle), line(bottom), line(sure)]
    expect(new Set([t, m, b, s].map((l) => l.dot)).size).toBe(1)
    const length = (l: { from: number; to: number }) => l.to - l.from
    expect(length(s)).toBe(0)
    expect(length(t)).toBeGreaterThan(0)
    expect(length(m)).toBeGreaterThan(length(t))
    expect(length(b)).toBeGreaterThan(length(m))
    // Nobody can be better than 1st, and each line reaches further to the side with more places.
    expect(t.from).toBe(t.dot)
    expect(m.to - m.dot).toBeGreaterThan(m.dot - m.from)
    expect(b.dot - b.from).toBeGreaterThan(b.to - b.dot)
    // Together they fill the width.
    expect(Math.min(t.from, m.from, b.from)).toBe(0)
    expect(Math.max(t.to, m.to, b.to)).toBe(100)
    expect(likelyLines([sure])(sure)).toEqual({ from: 50, dot: 50, to: 50 })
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

describe('teamRankingYears', () => {
  const joined = (day: string | null) => async () => day
  it('is the last 4 years, or longer for someone who has been on the team longer', async () => {
    expect(await teamRankingYears('2026-12-29', '2026-12-29', joined('2023-08-01'))).toEqual({ from: '2022-12-29', to: '2026-12-29' })
    expect(await teamRankingYears('2026-12-29', '2026-12-29', joined('2022-08-01'))).toEqual({ from: '2022-08-01', to: '2026-12-29' })
    expect(await teamRankingYears('2026-12-29', '2026-12-29', joined(null))).toEqual({ from: '2022-12-29', to: '2026-12-29' })
  })
  it('stays the same for every day in it, and for an older one ends with its school year', async () => {
    expect(await teamRankingYears('2026-12-29', '2024-03-12', joined(null))).toEqual({ from: '2022-12-29', to: '2026-12-29' })
    const asked: string[] = []
    const older = await teamRankingYears('2026-12-29', '2015-10-13', async (day) => (asked.push(day), day.startsWith('2016') ? '2011-08-01' : null))
    expect(older).toEqual({ from: '2011-08-01', to: '2016-07-31' })
    expect(asked).toEqual(['2026-12-29', '2016-07-31'])
    expect(await teamRankingYears('2026-12-29', '2016-04-05', joined(null))).toEqual({ from: '2012-07-31', to: '2016-07-31' })
  })
})
