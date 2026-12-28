/**
 * Read a techscore "rotations" page (/{season}/{regatta}/rotations/): the sail each boat has in each
 * race. It has one table per division, with a row per entry and a column per race. Hosts post it
 * before racing starts, so it's also the first page to list a regatta's teams.
 */
import { parse, type HTMLElement } from 'node-html-parser'
import { DIVISIONS, type Division } from '../../../shared/scoring/types'
import { burgeeCode } from '../import/burgees'
import { teamLinkFrom } from '../import/names'
import { sailorCell, type PageSailor } from '../import/sailorsPage'

export interface RotationRow {
  teamLink: string
  school: string
  burgee: string | null
  /** "Terriers 2", without the school. In a singlehanded regatta, the sailor's name. */
  boatName: string
  /** Whose boat it is, in a singlehanded regatta. */
  sailor: (PageSailor & { key: string }) | null
  division: Division
  /** By race, from race 1; null where the page has none. */
  sails: (string | null)[]
  colors: (string | null)[] | null
}

export interface RotationsPage {
  description: string | null
  divisions: Division[]
  rows: RotationRow[]
}

const text = (el: HTMLElement | null | undefined) => (el?.text ?? '').replace(/\s+/g, ' ').trim()
/** Only plain hex colors: they end up in a style attribute. */
export const sailColor = (td: HTMLElement) =>
  /background:\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\s*;/i.exec(td.querySelector('.sail-color')?.getAttribute('style') ?? '')?.[1]?.toLowerCase() ?? null

/** Null if there's no rotation: some pages have only the description, and team racing has rounds, not divisions. */
export function parseRotationsPage(html: string): RotationsPage | null {
  let description: string | null = null
  const rows: RotationRow[] = []
  const divisions = new Set<Division>()
  for (const port of parse(html).querySelectorAll('.port')) {
    const heading = text(port.querySelector('h3'))
    if (heading === 'Description') description = text(port.querySelector('p')).slice(0, 500) || null
    const division = DIVISIONS.find((d) => heading === `${d} Division`)
    const table = port.querySelector('table.rotation')
    if (!division || !table) continue
    // "1", or "1A"; after the burgee and team columns.
    const races = table.querySelectorAll('thead th').slice(2).map((th) => Number.parseInt(text(th), 10))
    for (const tr of table.querySelectorAll('tbody tr')) {
      const team = tr.querySelector('td.teamname')
      const link = team?.querySelector('a')
      const teamLink = teamLinkFrom(link?.getAttribute('href'))
      if (!team || !link || !teamLink) continue
      const sails: (string | null)[] = []
      const colors: (string | null)[] = []
      tr.querySelectorAll('td').slice(2).forEach((td, i) => {
        const race = races[i]
        if (!race || race > 99) return
        sails[race - 1] = text(td).slice(0, 32) || null
        colors[race - 1] = sailColor(td)
      })
      if (!sails.some(Boolean)) continue
      const school = text(link)
      const span = team.querySelector('.singlehanded-sailor-span')
      const sailor = span ? sailorCell(span, school) : null
      const img = tr.querySelector('img')?.getAttribute('src')
      divisions.add(division)
      rows.push({
        teamLink,
        school,
        burgee: img ? burgeeCode(img) : null,
        boatName: sailor?.name ?? text(team).slice(school.length).trim(),
        sailor,
        division,
        sails: Array.from(sails, (s) => s ?? null),
        colors: colors.some(Boolean) ? Array.from(colors, (c) => c ?? null) : null,
      })
    }
  }
  return rows.length ? { description, divisions: [...divisions].sort(), rows } : null
}

/**
 * Entry names as buildRegatta gives them (a name techscore repeats for a team gets a number), so a
 * row can be matched to its entry. The same rows, with `name`.
 */
export function nameRows(page: RotationsPage): (RotationRow & { name: string })[] {
  const used = new Set<string>()
  return page.rows.map((r) => {
    const base = r.boatName.slice(0, 90)
    let name = base
    for (let n = 2; used.has(`${r.division}|${r.teamLink}|${name.toLowerCase()}`); n++) name = `${base} ${n}`
    used.add(`${r.division}|${r.teamLink}|${name.toLowerCase()}`)
    return { ...r, name }
  })
}
