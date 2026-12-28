import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { championshipPath, parseYearSlug, yearSlug } from './names'
import { partOf, type PartRegatta } from './part'

const regatta = (r: Partial<PartRegatta>): PartRegatta => ({
  season: 's27', slug: 'x', name: '', type: 'championship', status: 'final', scoring: 'standard', singlehanded: false, participant: 'coed', ...r,
})
const said = (r: PartRegatta) => {
  const p = partOf(r)
  return p ? `${p.key} ${p.stage === 'conference' ? p.conference : p.stage}` : 'none'
}

/**
 * Every championship and conference championship from spring 2010 to fall 2026, and every other regatta with a name
 * like one, once for each way it was named: season, name, what it's down as (N national, C conference, - neither,
 * t team racing, 1 singlehanded, w women's), whose teams were in it, and the part it played.
 */
const lines = readFileSync(new URL('part.fixture.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(' | ') as [string, string, string, string, string])

describe('partOf', () => {
  it('knows every regatta of the years here', () => {
    const wrong = lines.filter(([season, name, flags, conferences, part]) => {
      const [slugSeason, slug = 'x'] = season.split('/')
      const from = conferences === 'all' ? ['NEISA', 'MAISA', 'MCSA', 'SAISA'] : conferences.split(',').filter(Boolean)
      return part !== said(regatta({
        season: slugSeason, slug, name,
        type: flags.startsWith('N') ? 'championship' : flags.startsWith('C') ? 'conference_championship' : 'intersectional',
        scoring: flags.includes('t') ? 'team' : 'standard',
        singlehanded: flags.includes('1'),
        participant: flags.includes('w') ? 'women' : 'coed',
        conferences: Object.fromEntries(from.map((c, i) => [c, from.length - i])),
      }))
    })
    expect(lines.length).toBeGreaterThan(600)
    expect(wrong).toEqual([])
  })

  it('knows the ones on the schedule, before anyone is entered', () => {
    const scheduled = (name: string, r: Partial<PartRegatta> = {}) => said(regatta({ name, status: 'scheduled', ...r }))
    const women = { participant: 'women' } as const
    expect(scheduled('ICSA Open Team Race Nationals', { scoring: 'team' })).toBe('open-team-race final')
    expect(scheduled("Women's National Championship Series", women)).toBe('womens-fleet-race final')
    expect(scheduled('Open NE Team Race Champs - Fowle', { type: 'conference_championship' })).toBe('open-team-race NEISA')
    // SAISA's schedule has its own as fundamental.
    expect(scheduled('SAISA Open Team Race Championship', { type: 'fundamental', scoring: 'team' })).toBe('open-team-race SAISA')
    expect(scheduled('ICSA Regional Teams National Invitational', { type: 'regional' })).toBe('none')
    expect(scheduled('North Designate - Northern Regional Qualifier for Spring PCC', { type: 'fundamental' })).toBe('none')
    expect(scheduled('West Coast Champs', { season: 'f27', type: 'conference_championship' })).toBe('none')
    expect(scheduled('ILCA Singlehanded National Championship', { season: 'f27', singlehanded: true })).toBe('open-singlehanded final')
  })

  it("goes by a conference's name, even when another's sailors outnumber its own", () => {
    const r = regatta({ season: 'f23', name: 'PCCSC Single-Handed Championship - Open', type: 'conference_championship', singlehanded: true, conferences: { NWICSA: 5, PCCSC: 4 } })
    expect(said(r)).toBe('open-singlehanded PCCSC')
  })
})

describe('addresses', () => {
  it('writes and reads a school year', () => {
    expect(yearSlug(2026)).toBe('2026-27')
    expect(parseYearSlug('2009-10')).toBe(2009)
    expect(['2026', '2026-28', '26-27', 'x'].map(parseYearSlug)).toEqual([null, null, null, null])
    expect(championshipPath(2026, 'match-race')).toBe('/championships/2026-27#match-race')
  })
})
