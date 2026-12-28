import { describe, expect, it } from 'vitest'
import { parseRotationsPage } from './rotationsPage'
import { matchRows } from './writeRotation'

// Cut down from real pages: a colored sail, sails that aren't numbers, a blank cell, two boats of
// one team, and a header row that starts with the burgee and team columns.
const row = (link: string, school: string, code: string, boat: string, sails: string[]) =>
  `<tr class="row0"><td class="burgee-cell"><img src="/inc/img/schools/${code}-40.png" alt="" /></td><td class="teamname"><a href="/schools/${link}/f26/">${school}</a> ${boat}</td>${sails.map((s) => `<td class="sail">${s}</td>`).join('')}</tr>`
const table = (division: string, rows: string[]) =>
  `<div class="port"><h3>${division} Division</h3><table class="rotation"><thead><tr><th></th><th>Team</th><th class="scored">1${division}</th><th>2${division}</th><th>3${division}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
const DESCRIPTION = '<div class="port"><h3>Description</h3><p>Rotate into the next boat in the sequence every 2 races, and\n when switching divisions.</p></div>'
const color = (c: string) => `<span class="sail-color" style="background:${c};"></span>`
const PAGE =
  DESCRIPTION +
  table('A', [
    row('boston-college', 'Boston College', 'BC', 'Eagles', [`13${color('#080')}`, `13${color('')}`, '14']),
    row('brown', 'Brown', 'BR', 'Bears 1', ['WWU12', 'SLO 103', '']),
    row('brown', 'Brown', 'BR', 'Bears 2', ['15', '15', '16']),
  ]) +
  table('B', [
    row('boston-college', 'Boston College', 'BC', 'Eagles', ['14', '14', '15']),
    row('brown', 'Brown', 'BR', 'Bears 1', ['15', '15', '13']),
    row('brown', 'Brown', 'BR', 'Bears 2', ['16', '16', '14']),
  ])

describe('parseRotationsPage', () => {
  const page = parseRotationsPage(PAGE)!

  it('reads the description, divisions, teams and every sail as posted', () => {
    expect(page.description).toBe('Rotate into the next boat in the sequence every 2 races, and when switching divisions.')
    expect(page.divisions).toEqual(['A', 'B'])
    expect(page.rows).toHaveLength(6)
    expect(page.rows[0]).toEqual({
      teamLink: 'boston-college', school: 'Boston College', burgee: 'BC', boatName: 'Eagles', division: 'A',
      sailor: null,
      sails: ['13', '13', '14'], colors: ['#080', null, null],
    })
    expect(page.rows[1]).toMatchObject({ boatName: 'Bears 1', sails: ['WWU12', 'SLO 103', null], colors: null })
  })

  it('only takes hex colors, since they go in a style', () => {
    const odd = parseRotationsPage(table('A', [row('brown', 'Brown', 'BR', 'Bears', [`1${color('url(https://example.com/x.png)')}`, '2', '3'])]))!
    expect(odd.rows[0]!.colors).toBeNull()
  })

  it('finds no rotation on a page with only a description, or with rounds of team racing', () => {
    expect(parseRotationsPage(DESCRIPTION)).toBeNull()
    expect(parseRotationsPage(table('A', [row('brown', 'Brown', 'BR', 'Bears', ['1', '2', '3'])]).replace('A Division', 'Round 1'))).toBeNull()
    expect(parseRotationsPage('<html></html>')).toBeNull()
  })
})

describe('matchRows', () => {
  const page = parseRotationsPage(PAGE)!
  const ids = (entries: Parameters<typeof matchRows>[1]) => {
    const { matched, unmatched } = matchRows(page, entries)
    return { matched: matched.map((m) => `${m.entryId}${m.row.division}`), unmatched }
  }

  it('matches by team and boat name', () => {
    expect(ids([
      { id: 1, name: 'Eagles', link: 'boston-college' },
      { id: 2, name: 'bears 2', link: 'brown' },
      { id: 3, name: 'Bears 1', link: 'brown' },
    ])).toEqual({ matched: ['1A', '3A', '2A', '1B', '3B', '2B'], unmatched: 0 })
  })

  it("matches a team's only boat under another name, but never guesses between two", () => {
    expect(ids([
      { id: 1, name: 'Eagles 1', link: 'boston-college' },
      { id: 2, name: 'Bears', link: 'brown' },
    ])).toEqual({ matched: ['1A', '1B'], unmatched: 4 })
  })
})
