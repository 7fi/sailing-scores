/**
 * Read a techscore "sailors" page (/{season}/{regatta}/sailors/): the record of participation.
 *
 * Its table has a group of rows per entry. The first row names the school (linked to
 * /schools/{link}/{season}/) and the entry ("Terriers"), each division starts with a division
 * cell, and every row ends with the same four cells: skipper, their races, crew, their races. A
 * blank races cell means every race of the division. Reserves rows list sailors who didn't race.
 */
import { parse, type HTMLElement } from 'node-html-parser'
import type { RpLine } from './build'
import { teamLinkFrom } from './names'

export interface PageSailor {
  /** techscore's sailor link ("porter-bell"), or null for a sailor techscore never linked. */
  link: string | null
  name: string
  gradYear: number | null
}

export interface SailorsPage {
  lines: RpLine[]
  /** Every sailor in `lines`, by sailor key. */
  sailors: Map<string, PageSailor>
}

/** "1-2,7" -> [1, 2, 7]; blank -> null (every race). */
export function parseRaceList(text: string): number[] | null {
  const out: number[] = []
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part)
    if (!m) continue
    const from = Number(m[1])
    const to = m[2] ? Number(m[2]) : from
    for (let n = from; n <= to && n - from < 100; n++) out.push(n)
  }
  return out.length ? out : null
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * The sailor in a skipper or crew cell, or null if it's empty or a no-show. The key matches the
 * rating project's (and so sailors.source_key): the techscore link, or "Name-School".
 */
export function sailorCell(td: HTMLElement, school: string): (PageSailor & { key: string }) | null {
  const raw = td.text
  const shown = squash(raw)
  if (!shown || /^no show$/i.test(shown)) return null
  const href = td.querySelector('a')?.getAttribute('href')
  const link = href?.split('/')[2]?.split(' ')[0] || null
  // Techscore puts an asterisk after some sailors it has no page for.
  const year = /\s'(\d{2})\s*\*?\s*$/.exec(raw)
  const name = raw.split(" '")[0]!
  return {
    key: link ?? `${name}-${school}`,
    link,
    name: squash(name),
    gradYear: year ? 2000 + Number(year[1]) : null,
  }
}

/**
 * @param schoolName the school's name as the full-scores page shows it, by team link; unlinked
 *   sailors are keyed by it. Falls back to the name on this page.
 */
export function parseSailorsPage(html: string, schoolName: (teamLink: string) => string | undefined = () => undefined): SailorsPage {
  const lines: RpLine[] = []
  const sailors = new Map<string, PageSailor>()
  const table = parse(html).querySelector('table.sailors')
  let teamLink = ''
  let school = ''
  let teamName = ''
  let division = ''
  for (const row of table?.querySelectorAll('tbody > tr') ?? []) {
    if (row.classList.contains('reserves-row')) continue
    const schoolCell = row.querySelector('td.schoolname')
    if (schoolCell) {
      teamLink = teamLinkFrom(schoolCell.querySelector('a')?.getAttribute('href')) ?? ''
      school = schoolName(teamLink) ?? squash(schoolCell.text)
      teamName = squash(row.querySelector('td.teamname')?.text ?? '')
    }
    const divisionCell = row.querySelector('td.division-cell')
    if (divisionCell) division = squash(divisionCell.text)
    const tds = row.querySelectorAll('td')
    if (!teamLink || !division || tds.length < 4) continue
    const [skipper, skipperRaces, crew, crewRaces] = tds.slice(-4) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
    for (const [cell, races, role] of [[skipper, skipperRaces, 'skipper'], [crew, crewRaces, 'crew']] as const) {
      const s = sailorCell(cell, school)
      if (!s) continue
      if (!sailors.has(s.key)) sailors.set(s.key, { link: s.link, name: s.name, gradYear: s.gradYear })
      lines.push({ teamLink, teamName, division, races: parseRaceList(races.text), role, sailorKey: s.key })
    }
  }
  return { lines, sailors }
}
