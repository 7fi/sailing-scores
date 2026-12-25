import { describe, expect, it } from 'vitest'
import { burgeeCode } from './burgees'
import { parseDates, parseFullScores } from './fullScores'
import { baseNickname, slugRegistry, splitName, teamLinkFrom } from './names'

describe('names', () => {
  it('splits names', () => {
    expect(splitName('Mary Kate  Smith')).toEqual({ first: 'Mary Kate', last: 'Smith' })
    expect(splitName('John Smith Jr.')).toEqual({ first: 'John', last: 'Smith Jr.' })
  })
  it('strips entry numbers from nicknames', () => {
    expect(baseNickname('Badgers 2')).toBe('Badgers')
  })
  it('never repeats a slug', () => {
    const slug = slugRegistry()
    expect([slug('HOSEI'), slug('hosei'), slug('Hosei')]).toEqual(['hosei', 'hosei-2', 'hosei-3'])
  })
})

describe('teamLinkFrom', () => {
  it('reads the school from its address, whatever the case', () => {
    expect(teamLinkFrom('/schools/HOSEI/s16/')).toBe('hosei')
    expect(teamLinkFrom('/schools/hosei/f19/')).toBe('hosei')
    expect(teamLinkFrom('/schools/')).toBeUndefined()
    expect(teamLinkFrom(undefined)).toBeUndefined()
  })
})

describe('parseDates', () => {
  it('reads techscore date ranges', () => {
    expect(parseDates('October 23-24, 2010')).toEqual({ start: '2010-10-23', end: '2010-10-24' })
    expect(parseDates('October 31-November 1, 2010')).toEqual({ start: '2010-10-31', end: '2010-11-01' })
    expect(parseDates('September 9, 2023')).toEqual({ start: '2023-09-09', end: '2023-09-09' })
    expect(parseDates('December 31, 2010-January 2, 2011')).toEqual({ start: '2010-12-31', end: '2011-01-02' })
  })
})

const PAGE = `
<span class="page-info-key">Host</span><span class="page-info-value">Tufts</span>
<span itemprop="name">Test Bowl</span><span itemprop="location">Tufts</span>
<span itemprop="startDate">October 23-24, 2010</span><span itemprop="description">NOT ALLOWED  In-Conference Regatta</span>
<span class="page-info-key">Boat</span><span class="page-info-value">FJ</span>
<span class="page-info-key">Scoring</span><span class="page-info-value">2 Divisions</span>
<table class="results"><thead><tr><th></th><th></th><th>Team</th><th>Div.</th><th class="right">1</th><th class="right">2</th><th></th><th class="right">TOT</th></tr></thead>
<tbody>
<tr class="divA"><td></td><td>1</td><td><a href="/schools/tufts/f10/">Tufts</a></td><td>A</td><td title="" class="right">1</td><td title="(3, Fleet + 1) " class="right">DNF</td><td title="" class="right">MRP</td><td>24</td></tr>
<tr class="divB"><td></td><td></td><td>Jumbos</td><td>B</td><td title="" class="right">2</td><td title="(1.5, Assigned) " class="right">RDG</td><td></td><td>3.5</td></tr>
<tr class="totalrow"><td></td><td></td><td class="burgee-cell"><img src="http://scores.collegesailing.org/inc/img/schools/TUF-40.png" alt="Tufts" /></td><td></td><td>3</td><td>7.5</td><td title="Penalty total">(20)</td><td>27.5</td></tr>
</tbody></table>`

describe('parseFullScores', () => {
  it('reads details, scores, codes and team penalties', () => {
    const p = parseFullScores(PAGE)!
    expect(p).toMatchObject({ name: 'Test Bowl', location: 'Tufts', start: '2010-10-23', end: '2010-10-24', boat: 'FJ', scoring: '2 Divisions' })
    expect(p.raceNumbers).toEqual([1, 2])
    const e = p.entries[0]!
    expect(e).toMatchObject({ place: 1, teamLink: 'tufts', school: 'Tufts', burgee: 'TUF', boatName: 'Jumbos', penaltyPoints: 20, total: 27.5 })
    expect(e.races.get('A')!.get(2)).toMatchObject({ kind: 'code', code: 'DNF', points: 3, how: 'fleet' })
    expect(e.races.get('B')!.get(2)).toMatchObject({ kind: 'code', code: 'RDG', points: 1.5, how: 'assigned' })
    expect(e.penalties).toEqual([{ division: 'A', type: 'MRP', comment: null }])
  })
})

describe('burgeeCode', () => {
  it('reads the school code from any size of burgee', () => {
    expect(burgeeCode('http://scores.collegesailing.org/inc/img/schools/MIT-40.png')).toBe('MIT')
    expect(burgeeCode('/inc/img/schools/HWS-sq.png')).toBe('HWS')
    expect(burgeeCode('/inc/img/schools/ume.png')).toBe('ume')
    expect(burgeeCode('/inc/img/logo.png')).toBeNull()
  })
})
