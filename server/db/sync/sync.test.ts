import { describe, expect, it } from 'vitest'
import { buildRegatta } from '../import/build'
import { parseDetails, type FullScores } from '../import/fullScores'
import { parseRaceList, parseSailorsPage } from '../import/sailorsPage'
import { currentSeasons, parseSeasonPage, parseUpcoming, regattaStatus, usDate } from './techscore'

// Cut down from a real page: a continuation row, a division change, a reserves row, an
// apostrophe in a name, an unlinked sailor and a no-show.
const SAILORS = `<table class="coordinate sailors"><thead><tr><th>School</th><th>Team</th><th>Div.</th><th>Rank</th><th>Skipper</th><th>Races</th><th>Crew</th><th>Races</th></tr></thead><tbody>
<tr class="topborder row1"><td class="schoolname" rowspan="4"><a href="/schools/boston-university/f25/">Boston University</a></td><td class="teamname" rowspan="4">Terriers</td><td rowspan="2" class="division-cell">A</td><td rowspan="2" class="rank-cell" title="">12</td><td><a href="/sailors/porter-bell/">Porter Bell &#039;26</a></td><td></td><td><a href="/sailors/tim-nguyen/">Tim Nguyen &#039;28</a></td><td class="races">1-2,7</td></tr>
<tr class="row1"><td></td><td></td><td><a href="/sailors/nicholas-thibodeau/">Nicholas Thibodeau &#039;26</a></td><td class="races">3-6</td></tr>
<tr class="row1"><td rowspan="2" class="division-cell">B</td><td rowspan="2" class="rank-cell" title="">11</td><td><a href="/sailors/max-teo/">Max Teo &#039;28</a></td><td class="races">1-4</td><td>Jane Doe &#039;27</td><td class="races">1-4</td></tr>
<tr class="row1"><td>No show</td><td></td><td><a href="/sailors/piper-lyons/">Piper Lyons &#039;28</a></td><td class="races">5-7</td></tr>
<tr class="topborder row0"><td class="schoolname" rowspan="3"><a href="/schools/bowdoin/f25/">Bowdoin College</a></td><td class="teamname" rowspan="3">Polar Bears</td><td rowspan="1" class="division-cell">A</td><td rowspan="1" class="rank-cell" title="">9</td><td><a href="/sailors/michelangelo-vecchio/">Michelangelo Vecchio &#039;27</a></td><td></td><td><a href="/sailors/marjorie-ohara/">Caroline O&#039;Hara &#039;29</a></td><td></td></tr>
<tr class="reserves-row row0"><td title="Reserves" colspan="2">Reserves</td><td class="reserves-cell" colspan="4"><span class="reserve-entry"><a href="/sailors/owen-benison/">Owen Benison &#039;29</a></span></td></tr>
</tbody></table>`

describe('parseSailorsPage', () => {
  const page = parseSailorsPage(SAILORS, (link) => (link === 'boston-university' ? 'BU' : undefined))

  it('reads every sailor line with team, division, role and races', () => {
    expect(page.lines.map((l) => [l.teamLink, l.teamName, l.division, l.role, l.sailorKey, l.races])).toEqual([
      ['boston-university', 'Terriers', 'A', 'skipper', 'porter-bell', null],
      ['boston-university', 'Terriers', 'A', 'crew', 'tim-nguyen', [1, 2, 7]],
      ['boston-university', 'Terriers', 'A', 'crew', 'nicholas-thibodeau', [3, 4, 5, 6]],
      ['boston-university', 'Terriers', 'B', 'skipper', 'max-teo', [1, 2, 3, 4]],
      ['boston-university', 'Terriers', 'B', 'crew', 'Jane Doe-BU', [1, 2, 3, 4]],
      ['boston-university', 'Terriers', 'B', 'crew', 'piper-lyons', [5, 6, 7]],
      ['bowdoin', 'Polar Bears', 'A', 'skipper', 'michelangelo-vecchio', null],
      ['bowdoin', 'Polar Bears', 'A', 'crew', 'marjorie-ohara', null],
    ])
  })

  it('keeps names, links and class years, and keys unlinked sailors by school as the full-scores page names it', () => {
    expect(page.sailors.get('marjorie-ohara')).toEqual({ link: 'marjorie-ohara', name: "Caroline O'Hara", gradYear: 2029 })
    expect(page.sailors.get('Jane Doe-BU')).toEqual({ link: null, name: 'Jane Doe', gradYear: 2027 })
    expect(page.sailors.has('owen-benison')).toBe(false)
  })
})

describe('parseRaceList', () => {
  it('expands ranges and treats a blank as every race', () => {
    expect(parseRaceList('1-2,7')).toEqual([1, 2, 7])
    expect(parseRaceList(' 3 - 5 , 9')).toEqual([3, 4, 5, 9])
    expect(parseRaceList('')).toBeNull()
  })
})

describe('season page and upcoming schedule', () => {
  const season = `<table class="season-summary"><thead><tr><th>Name</th></tr></thead><tbody><tr><th colspan="7">Week 12</th></tr>
    <tr class="row0"><td><a href="/f26/arena-racing/">Arena Racing</a></td><td>Western Michigan</td><td>Fundamental</td><td>1 Division</td><td>11/21/2026</td><td><strong>Official</strong></td><td></td></tr>
    <tr class="row1"><td><a href="/f26/oberg/">Oberg Trophy</a></td><td>Northeastern</td><td>Regional</td><td>3 Divisions</td><td>10/24/2026</td><td>In progress: 3C</td><td></td></tr>
    </tbody></table>`
  const home = `<table class="coming-regattas"><thead><tr><th>Name</th></tr></thead><tbody>
    <tr><td><a href="/s27/saisa-women-top-fleet-race/">SAISA Women&#039;s Top 6 Fleet Race</a></td><td>Rollins</td><td>Fundamental</td><td>Combined</td><td>02/20/2027 @ 10:00</td></tr>
    </tbody></table>`

  it('lists each regatta with its key, scoring, start and status', () => {
    expect(parseSeasonPage(season)).toEqual([
      { key: 'f26/arena-racing', season: 'f26', slug: 'arena-racing', name: 'Arena Racing', host: 'Western Michigan', type: 'Fundamental', scoring: '1 Division', start: '2026-11-21', status: 'Official' },
      { key: 'f26/oberg', season: 'f26', slug: 'oberg', name: 'Oberg Trophy', host: 'Northeastern', type: 'Regional', scoring: '3 Divisions', start: '2026-10-24', status: 'In progress: 3C' },
    ])
    expect(parseUpcoming(home)).toEqual([
      { key: 's27/saisa-women-top-fleet-race', season: 's27', slug: 'saisa-women-top-fleet-race', name: "SAISA Women's Top 6 Fleet Race", host: 'Rollins', type: 'Fundamental', scoring: 'Combined', start: '2027-02-20', status: null },
    ])
  })

  it('reads US dates', () => {
    expect(usDate('02/20/2027 @ 10:00')).toBe('2027-02-20')
    expect(usDate('soon')).toBeNull()
  })
})

describe('parseDetails', () => {
  it('reads a regatta page that has no scores yet', () => {
    const html = `<span itemprop="name">2027 Thomas H. Stafford Jr. Trophy</span><ul>
      <li><span class="page-info-key">Host</span><span class="page-info-value"><span itemprop="location">North Carolina State</span></span></li>
      <li><span class="page-info-key">Date</span><span class="page-info-value"><time datetime="2027-02-27T10:00" itemprop="startDate">February 27, 2027</time></span></li>
      <li><span class="page-info-key">Type</span><span class="page-info-value"><span itemprop="description">Fundamental Regatta</span></span></li>
      <li><span class="page-info-key">Boat</span><span class="page-info-value">FJ</span></li>
      <li><span class="page-info-key">Scoring</span><span class="page-info-value">2 Divisions</span></li></ul>`
    expect(parseDetails(html)).toMatchObject({
      name: '2027 Thomas H. Stafford Jr. Trophy', host: 'North Carolina State', start: '2027-02-27', end: '2027-02-27',
      type: 'Fundamental Regatta', boat: 'FJ', scoring: '2 Divisions',
    })
    expect(parseDetails('<p>Not found</p>')).toBeNull()
  })
})

describe('currentSeasons', () => {
  it('is fall from August and spring from January, with the season before in its first month', () => {
    expect(currentSeasons('2026-10-03')).toEqual(['f26'])
    expect(currentSeasons('2026-12-20')).toEqual(['f26'])
    expect(currentSeasons('2027-01-10')).toEqual(['s27', 'f26'])
    expect(currentSeasons('2027-04-01')).toEqual(['s27'])
    expect(currentSeasons('2027-08-15')).toEqual(['f27', 's27'])
  })
})

describe('regattaStatus', () => {
  it('is final once techscore says so, or a day after a regatta it never finalized', () => {
    expect(regattaStatus('Official', '2026-12-20', '2026-12-20')).toBe('final')
    expect(regattaStatus('In progress: 3C', '2026-12-20', '2026-12-20')).toBe('in_progress')
    expect(regattaStatus('In progress: 3C', '2026-12-19', '2026-12-20')).toBe('in_progress')
    expect(regattaStatus('In progress: 3C', '2026-10-25', '2026-12-20')).toBe('final')
    expect(regattaStatus(null, '2026-12-20', '2026-12-20')).toBe('in_progress')
  })
})

describe('buildRegatta RP', () => {
  const place = (n: number) => ({ kind: 'place' as const, place: n })
  const entry = (teamLink: string, boatName: string, p: number) => ({
    place: p, teamLink, school: teamLink, burgee: null, sailor: null, boatName, penalties: [], penaltyPoints: 0, total: 0,
    races: new Map([['A', new Map([[1, place(p)], [2, place(p)]])], ['B', new Map([[1, place(p)]])]]),
  })
  const page: FullScores = {
    name: 'Test', location: '', host: '', dateText: '', start: '2026-10-01', end: '2026-10-01', type: '', boat: 'FJ',
    scoring: '2 Divisions', divisions: ['A', 'B'], raceNumbers: [1, 2],
    entries: [entry('bu', 'Terriers', 1), entry('mit', 'Engineers', 2)],
  }

  it('puts a sailor with no races listed in every race their division sailed', () => {
    const built = buildRegatta(page, 'test', [{ teamLink: 'bu', teamName: 'Terriers', division: 'A', races: null, role: 'skipper', sailorKey: 'a' }])
    expect(built.rp.map((r) => built.races[r.race])).toEqual([{ division: 'A', number: 1 }, { division: 'A', number: 2 }])
  })

  it('keeps only the first boat a sailor is entered in for a race', () => {
    const built = buildRegatta(page, 'test', [
      { teamLink: 'bu', teamName: 'Terriers', division: 'B', races: [1], role: 'skipper', sailorKey: 'a' },
      { teamLink: 'mit', teamName: 'Engineers', division: 'B', races: [1], role: 'skipper', sailorKey: 'a' },
      { teamLink: 'bu', teamName: 'Terriers', division: 'B', races: [1], role: 'crew', sailorKey: 'a' },
    ])
    expect(built.rp).toEqual([{ entry: 0, race: 2, sailorKey: 'a', role: 'skipper' }])
  })
})
