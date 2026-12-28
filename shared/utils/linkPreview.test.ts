import { describe, expect, it } from 'vitest'
import type { Comparison, PublicProfile, RankingPage, RankingRow, RegattaSummary, SailorStats, StandingRow } from '../types/api'
import { comparisonPreview, rankingPreview, regattaPreview, sailorPreview, statsPreview, teamPreview } from './linkPreview'

const team = (slug: string) => ({ slug, schoolName: slug[0]!.toUpperCase() + slug.slice(1) })
const row = (slug: string, position: number | null, points: number | null, more: Partial<StandingRow> = {}): StandingRow => ({
  entryId: 1, entryName: slug, team: team(slug), position, points, tiebreakNote: null, divisions: {}, ...more,
})
const regatta = {
  name: 'Fall Open', startDate: '2026-10-03', endDate: '2026-10-04', status: 'final', entryCount: 18, racesCounted: 12, boatClass: 'FJ',
  venue: { name: 'Charles River' }, hosts: [team('mit')], leader: team('yale'),
} as RegattaSummary
const standings = [row('tufts', 4, 70), row('brown', 2, 52.5, { entryName: 'Bears 1' }), row('yale', 1, 45), row('brown', 3, 60, { entryName: 'Bears 2' })]

describe('regattas', () => {
  it('has the places in the title once it is over', () => {
    expect(regattaPreview(regatta, undefined, standings)).toEqual({
      title: 'Fall Open: 1. Yale, 2. Brown 1, 3. Brown 2',
      description: '1. Yale 45, 2. Brown 1 52.5, 3. Brown 2 60. Oct 3–4, 2026 · Charles River · 18 teams · FJ',
      team: team('yale'),
    })
  })
  it('keeps places that can still change out of the title', () => {
    const p = regattaPreview({ ...regatta, status: 'in_progress', racesCounted: 1 }, undefined, standings.slice(1, 3))
    expect(p.title).toBe('Fall Open')
    expect(p.description).toMatch(/^1\. Yale 45, 2\. Brown 52\.5 after 1 race\. Oct 3–4, 2026/)
  })
  it('says when and where before there are scores', () => {
    const p = regattaPreview({ ...regatta, status: 'scheduled', racesCounted: 0, leader: null, venue: null, entryCount: 0 }, undefined, [row('yale', null, null)])
    expect(p).toEqual({ title: 'Fall Open', description: 'Oct 3–4, 2026 · FJ', team: team('mit') })
  })
  it('marks ties, and names sailors at a singlehanded regatta', () => {
    const sailor = (name: string) => ({ slug: name, name, gradYear: null })
    const tied = [row('yale', 1, 8, { sailor: sailor('Ann') }), row('yale', 1, 8, { sailor: sailor('Bo') }), row('mit', 3, 9, { sailor: sailor('Cy') })]
    expect(regattaPreview({ ...regatta, singlehanded: true }, undefined, tied)).toMatchObject({
      title: 'Fall Open: T1. Ann, T1. Bo, 3. Cy',
      description: expect.stringContaining('18 sailors'),
    })
  })
  it('names the page it is, and has no points for team racing', () => {
    expect(regattaPreview(regatta, 'Rotation').title).toBe('Rotation: Fall Open')
    expect(regattaPreview(regatta, 'Full scores', [row('yale', 1, null)]).description).toMatch(/^1\. Yale\. Oct/)
  })
})

describe('sailors and teams', () => {
  const profile = { name: 'Ann Lee', team: team('yale'), gradYear: 2027, ranks: [{ list: 'skippers', position: 12 }], results: [] } as unknown as PublicProfile
  it('has where a sailor ranks and how they did last', () => {
    const result = (slug: string, overallPosition: number | null) => ({ overallPosition, regatta: { season: 'f26', slug, name: `The ${slug}`, entryCount: 18 } })
    const results = [result('next', null), result('oberg', 3), result('oberg', 3), result('open', 9)] as PublicProfile['results']
    expect(sailorPreview({ ...profile, results })).toEqual({
      title: 'Ann Lee, Yale',
      description: 'Ranked 12th skipper · Class of 2027 · 3 regattas · Latest: 3rd of 18 at The oberg',
      team: team('yale'),
    })
  })
  it('leaves out what nobody knows', () => {
    expect(sailorPreview({ ...profile, team: null, gradYear: null, ranks: [] })).toEqual({ title: 'Ann Lee', description: '', team: null })
  })
  it('sums up stats, and says when a link is to only some of them', () => {
    const stats = { sailor: { name: 'Ann Lee', team: team('yale') }, kind: 'fleet', filters: {}, total: { share: 0.694, races: 801, regattas: 65 } } as unknown as SailorStats
    expect(statsPreview(stats)).toEqual({ title: 'Ann Lee: stats', description: 'Beat 69% of the boats in 801 races at 65 regattas', team: team('yale') })
    expect(statsPreview({ ...stats, kind: 'team', filters: { wind: 'heavy' }, total: { ...stats.total!, races: 1, regattas: 1 } }).description).toBe('Won 69% in 1 of their team races at 1 regatta')
    expect(statsPreview({ ...stats, total: null }).description).toBe('No races with results yet.')
  })
  it('has the score between two sailors', () => {
    const two = { a: { sailor: { name: 'Ann Lee', team: team('yale') } }, b: { sailor: { name: 'Bo Diaz', team: null } }, records: [{ kind: 'fleet', a: 9, b: 3 }, { kind: 'team', a: 19, b: 7 }] } as unknown as Comparison
    expect(comparisonPreview(two)).toEqual({ title: 'Ann Lee and Bo Diaz', description: 'Against each other: 9–3 in fleet races, 19–7 in team races', team: team('yale') })
    expect(comparisonPreview({ ...two, records: [] }).description).toBe("They've never raced each other.")
  })
  it('describes a team in a season', () => {
    expect(teamPreview(team('yale'), { season: 'Fall 2026', ranks: [{ list: 'open', position: 1 }], regattas: 14, best: 1 })).toMatchObject({
      title: 'Yale sailing',
      description: 'Ranked 1st open · Fall 2026 · 14 regattas · best finish 1st',
    })
    expect(teamPreview(team('yale'), { season: 'Fall 2026', ranks: [] }, 'roster')).toMatchObject({ title: 'Yale sailing roster', description: 'Fall 2026' })
  })
})

describe('rankings', () => {
  const ranked = (position: number, slug: string, conference: string, conferencePosition: number, ...names: string[]) =>
    ({ position, conferencePosition, conference, team: team(slug), sailors: names.map((name) => ({ slug: name, name })) }) as RankingRow
  const page = { day: '2026-12-22', rows: [ranked(1, 'yale', 'NEISA', 1, 'Ann', 'Bo'), ranked(2, 'navy', 'MAISA', 1, 'Cy', 'Di')] } as RankingPage

  it('lists the top, of the country or a conference', () => {
    expect(rankingPreview('Pair rankings', page, '')).toEqual({
      title: 'College sailing pair rankings', description: 'Dec 22, 2026: 1. Ann and Bo (Yale), 2. Cy and Di (Navy)', team: team('yale'),
    })
    expect(rankingPreview('Pair rankings', page, 'MAISA')).toMatchObject({ title: 'MAISA pair rankings', description: 'Dec 22, 2026: 1. Cy and Di (Navy)' })
    expect(rankingPreview('Pair rankings', { ...page, day: null, rows: [] }, '')).toMatchObject({ description: 'There are no rankings yet.' })
  })
})
