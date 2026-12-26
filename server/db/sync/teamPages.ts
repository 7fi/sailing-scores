/**
 * Read techscore's pages for a team racing regatta. In team racing two teams of three boats sail
 * each race, and a team is ranked by the races it won, so these pages share little with fleet racing's:
 *
 *   /{regatta}/              who sailed for each team, with links to the sailors
 *   /{regatta}/full-scores/  the ranking (wins and losses) and the penalties
 *   /{regatta}/all/          every race: its round, the two teams, their places and who won
 *   /{regatta}/sailors/      a grid per round of who sailed each race, by name only
 *   /{regatta}/rotations/    the boats each team sails in each race
 *
 * Teams are told apart by techscore's id where a page has it (`team-86521`), or else by school and name.
 */
import { parse, type HTMLElement } from 'node-html-parser'
import { burgeeCode } from '../import/burgees'
import { cleanName, teamLinkFrom } from '../import/names'
import { sailorCell, type PageSailor } from '../import/sailorsPage'
import { sailColor } from './rotationsPage'

export const TEAM_SCORING = 'Team'

/** A team in a regatta, as every page names it. */
export interface TeamName {
  teamLink: string
  /** The school's short name ("Rhode Island"), as fleet racing pages show it. */
  school: string
  burgee: string | null
  /** "Terriers 1" */
  boatName: string
}

export interface RankedTeam extends TeamName {
  /** Techscore's id for the team in this regatta. */
  id: string
  place: number
  /** How a tie on wins was broken, as techscore says it. */
  tiebreak: string | null
  /** As published: a penalty can take off half a win, or leave a team with fewer than none. */
  wins: number
  losses: number
  ties: number
  /** 1 for the first group of the ranking, 2 for the next (the gold fleet, the silver fleet). */
  group: number
}

export interface PagePenalty {
  teamLink: string
  boatName: string
  /** The race it was in ("12"), or "All" for the regatta. */
  race: string
  type: string
  /** "8 points (Orig: 2)" for a boat in one race, "-1 wins" for a team's record. */
  amount: string
  comment: string | null
}

export interface PageRace {
  round: string
  number: number
  teams: [TeamName, TeamName]
  /** Null if it hasn't been sailed. */
  winner: 1 | 2 | 'tie' | null
  /** Where each team's boats finished: "1-2-5". Null for a race with no places. */
  places: [string | null, string | null]
  /** "DNS,DNS,DNS" */
  codes: [string | null, string | null]
}

/** Who sailed one race for one team: `team` against `opponent` in a round. Both are techscore's ids. */
export interface PageCrews {
  round: string
  team: string
  opponent: string
  /** Names as in "Porter Bell '26": the skipper, then the crew. */
  boats: { division: 'A' | 'B' | 'C'; names: string[] }[]
}

export interface IndexSailor extends PageSailor {
  key: string
  role: 'skipper' | 'crew'
  /** The cell's text ("Porter Bell '26"), which is how the sailors page names them. */
  shown: string
}

export interface PageBoat {
  sail: string | null
  /** The sail's color as #rgb or #rrggbb, if the host set one. */
  color: string | null
}

/** One race of the rotation. */
export interface PageRaceBoats {
  round: string
  number: number
  teams: [TeamName, TeamName]
  flight: number | null
  /** The boat class, where a regatta sails more than one. */
  boat: string | null
  boats: [PageBoat[], PageBoat[]]
}

const text = (el: HTMLElement | null | undefined) => cleanName(el?.text ?? '')
const cells = (row: HTMLElement) => row.childNodes.filter((n): n is HTMLElement => 'tagName' in n && /^t[dh]$/i.test((n as HTMLElement).tagName ?? ''))
const teamId = (row: HTMLElement) => /\bteam-(\d+)\b/.exec(row.getAttribute('class') ?? '')?.[1] ?? null
/** The section's heading: the h3 just before its table. */
const heading = (table: HTMLElement) => {
  let el = table.previousElementSibling
  while (el && el.tagName !== 'H3') el = el.previousElementSibling
  return text(el)
}

/** A team from its name cell (a link to the school, then the team's name) and burgee cell. */
function teamName(name: HTMLElement | undefined, burgee: HTMLElement | undefined): TeamName | null {
  const link = name?.querySelector('a')
  const teamLink = teamLinkFrom(link?.getAttribute('href'))
  if (!name || !teamLink) return null
  const img = burgee?.querySelector('img')
  return {
    teamLink,
    // The link has the school's full name here; the burgee has the short one used everywhere else.
    school: cleanName(img?.getAttribute('alt') ?? '') || text(link),
    burgee: burgeeCode(img?.getAttribute('src') ?? ''),
    boatName: text(name).slice(text(link).length).trim(),
  }
}

/** "17.50/4" or "3/2/1" -> wins, losses and ties. */
export function parseRecord(value: string): { wins: number; losses: number; ties: number } | null {
  const parts = value.split('/').map((p) => p.trim())
  if (parts.length < 2 || parts.length > 3 || !parts.every((p) => /^-?\d+(\.\d+)?$/.test(p))) return null
  return { wins: Number(parts[0]), losses: Number(parts[1]), ties: Number(parts[2] ?? 0) }
}

/** The full-scores page: the ranking, in order, and the penalties. Null before there's a ranking. */
export function parseTeamRanking(html: string): { teams: RankedTeam[]; penalties: PagePenalty[] } | null {
  const doc = parse(html)
  const teams: RankedTeam[] = []
  let group = 1
  for (const row of doc.querySelectorAll('#teamranking-summary tbody > tr')) {
    if (row.querySelector('.tr-rank-group')) {
      if (teams.length) group++
      continue
    }
    const id = teamId(row)
    const [tiebreak, place, burgee, school, name, record] = cells(row)
    const team = teamName(school, burgee)
    const score = parseRecord(text(record))
    if (!id || !team || !score) continue
    teams.push({
      ...team,
      boatName: text(name),
      id,
      place: Number(text(place)),
      tiebreak: cleanName(tiebreak?.getAttribute('title') ?? '') || null,
      ...score,
      group,
    })
  }
  if (!teams.length) return null
  const penalties: PagePenalty[] = []
  for (const row of doc.querySelectorAll('table.penalty-table tbody > tr')) {
    const [name, race, type, amount, comment] = cells(row)
    const team = teamName(name, undefined)
    if (!team) continue
    penalties.push({
      teamLink: team.teamLink,
      boatName: team.boatName,
      // "A" on some pages, "All" on others.
      race: /^a(ll)?$/i.test(text(race)) ? 'All' : text(race),
      type: text(type),
      amount: text(amount),
      comment: text(comment) || null,
    })
  }
  return { teams, penalties }
}

/** "1-2-5 DNF" or "1-2-5DNS,DNS" -> places and codes. */
function placesAndCodes(value: string): { places: string | null; codes: string | null } {
  const m = /^(\d+(?:-\d+)*)?\s*(.*)$/.exec(value)
  return { places: m?.[1] ?? null, codes: m?.[2] || null }
}

/** The all-races page. Techscore repeats a round's header where races of several rounds are mixed. */
export function parseTeamRaces(html: string): PageRace[] {
  const out: PageRace[] = []
  let round = ''
  for (const row of parse(html).querySelectorAll('table.teamscorelist tbody > tr')) {
    if (row.classList.contains('roundrow')) {
      round = text(row)
      continue
    }
    const [number, burgee1, name1, places1, , places2, name2, burgee2] = cells(row)
    const [one, two] = [teamName(name1, burgee1), teamName(name2, burgee2)]
    if (!one || !two || !/^\d+$/.test(text(number))) continue
    const [a, b] = [placesAndCodes(text(places1)), placesAndCodes(text(places2))]
    const won = (td: HTMLElement) => td.classList.contains('tr-win')
    const tied = name1!.classList.contains('tr-tie') || name2!.classList.contains('tr-tie')
    out.push({
      round,
      number: Number(text(number)),
      teams: [one, two],
      winner: tied ? 'tie' : won(name1!) ? 1 : won(name2!) ? 2 : null,
      places: [a.places, b.places],
      codes: [a.codes, b.codes],
    })
  }
  return out
}

/** The sailors page: for each round, a grid of who each team (row) sailed against each other team (column). */
export function parseTeamCrews(html: string): PageCrews[] {
  const out: PageCrews[] = []
  for (const table of parse(html).querySelectorAll('table.teamregistrations')) {
    const round = heading(table)
    const rows = table.querySelectorAll('tr.tr-row')
    // The columns are the same teams as the rows, in the same order.
    const ids = rows.map(teamId)
    rows.forEach((row, i) => {
      cells(row).slice(1).forEach((td, k) => {
        const [team, opponent] = [ids[i], ids[k]]
        if (!team || !opponent || team === opponent) return
        const boats = (['A', 'B', 'C'] as const).flatMap((division) => {
          const cell = td.querySelector(`tr.tr-boat-${division} > td`)
          // One name to a line. A boat that didn't show up has "No show" instead.
          const names = (cell?.innerHTML ?? '').split(/<br\s*\/?>/i).map((part) => text(parse(part))).filter((n) => n && !/^no show$/i.test(n))
          return names.length ? [{ division, names: [...new Set(names)] }] : []
        })
        if (boats.length) out.push({ round, team, opponent, boats })
      })
    })
  }
  return out
}

/** The main page's ranking: each team's skippers and crews, by techscore's team id. */
export function parseTeamSailors(html: string): Map<string, IndexSailor[]> {
  const out = new Map<string, IndexSailor[]>()
  let id: string | null = null
  let school = ''
  for (const row of parse(html).querySelectorAll('table.teamranking tbody > tr')) {
    let tds = cells(row)
    // A team's first row starts with six cells about the team; the rest are only a skipper and a crew.
    if (teamId(row)) {
      id = teamId(row)
      school = teamName(tds[3], tds[2])?.school ?? ''
      tds = tds.slice(6)
    }
    if (!id || tds.length > 2) continue
    tds.forEach((td, i) => {
      const s = sailorCell(td, school)
      if (s) out.set(id!, [...(out.get(id!) ?? []), { ...s, role: i ? 'crew' : 'skipper', shown: text(td) }])
    })
  }
  return out
}

/** The rotation: the boats in every race, posted before racing. */
export function parseTeamRotation(html: string): PageRaceBoats[] {
  const out: PageRaceBoats[] = []
  for (const table of parse(html).querySelectorAll('table.tr-rotation-table')) {
    const section = heading(table)
    let flight: number | null = null
    let round = section
    for (const row of table.querySelectorAll('tbody > tr')) {
      if (row.classList.contains('tr-flight')) {
        // "Flight 1 (Round 1)": where rounds are sailed together, the flight says which this one is of.
        const m = /^Flight (\d+)(?: \((.*)\))?$/.exec(text(row))
        flight = m ? Number(m[1]) : null
        round = m?.[2] || section
        continue
      }
      const all = cells(row)
      const number = text(all[0])
      const names = all.filter((td) => td.querySelector('a'))
      const burgees = all.filter((td) => td.querySelector('img'))
      const one = teamName(names[0], burgees.find((b) => b.classList.contains('team1')))
      const two = teamName(names[1], burgees.find((b) => b.classList.contains('team2')))
      if (!one || !two || !/^\d+$/.test(number)) continue
      const boats = (team: 'team1' | 'team2'): PageBoat[] =>
        all.filter((td) => td.classList.contains('sail') && td.classList.contains(team)).map((td) => ({
          sail: text(td).slice(0, 16) || null,
          color: sailColor(td),
        }))
      out.push({
        round,
        number: Number(number),
        teams: [one, two],
        flight,
        boat: text(all.find((td) => td.classList.contains('boat-cell'))) || null,
        boats: [boats('team1'), boats('team2')],
      })
    }
  }
  return out
}
