import { buildYear, type YearEntry } from '../../../shared/championships/build'
import { CHAMPIONSHIPS, type ChampionshipKey } from '../../../shared/championships/names'
import { partOf } from '../../../shared/championships/part'
import type { Championship, ChampionshipCorrection, ChampionshipYear, EntrySailor, TeamNationals, TeamRef } from '../../../shared/types/api'
import { academicYear, seasonSlugFor } from '../../../shared/utils/format'
import type { ChampionshipCorrectionInput } from '../../../shared/validation/schemas'
import { exec, query, queryOne } from '../../utils/db'
import { entrySailorJson, parseEntrySailor, parseTeamRef, teamRefJson } from './teamRef'
import { summariesByIds } from './regattas'

/** Everything that could be part of the championships, whatever type it's down as. shared/championships/part.ts tells which are. */
const CANDIDATE = `r.hidden_at IS NULL AND (r.type IN ('championship', 'conference_championship')
  OR r.name REGEXP 'champ|single ?hand|qual|kennedy|mc ?millan|america trophy')`

const termsOf = (year: number) => ({ f: `f${String(year % 100).padStart(2, '0')}`, s: `s${String((year + 1) % 100).padStart(2, '0')}` })

interface CorrectionRow {
  id: number
  championship: ChampionshipKey
  team: TeamRef | string
  conference: string | null
  sailor: EntrySailor | string | null
  is_in: 0 | 1
  note: string | null
}

/** What site admins have put right in a school year. */
export async function championshipCorrections(year: number): Promise<ChampionshipCorrection[]> {
  const rows = await query<CorrectionRow>(
    `SELECT x.id, x.championship, ${teamRefJson('t')} AS team, c.abbreviation AS conference, ${entrySailorJson('sa')} AS sailor, x.is_in, x.note
       FROM championship_corrections x
       JOIN teams t ON t.id = x.team_id
       LEFT JOIN conferences c ON c.id = t.conference_id
       LEFT JOIN sailors sa ON sa.id = x.sailor_id
      WHERE x.year = ?
      ORDER BY t.school_name, x.id`,
    [year],
  )
  return rows.map((r) => ({
    id: r.id,
    key: r.championship,
    team: parseTeamRef(r.team)!,
    conference: r.conference,
    sailor: parseEntrySailor(r.sailor),
    isIn: !!r.is_in,
    note: r.note,
  }))
}

/** A school year's championships, or one term's. */
async function championshipsOf(year: number, today: string, term?: 'f' | 's'): Promise<Championship[]> {
  const terms = termsOf(year)
  const [ids, corrections] = await Promise.all([
    query<{ id: number }>(`SELECT r.id FROM regattas r JOIN seasons s ON s.id = r.season_id WHERE s.slug IN (?) AND ${CANDIDATE}`, [
      term ? [terms[term]] : Object.values(terms),
    ]).then((rows) => rows.map((r) => r.id)),
    championshipCorrections(year),
  ])
  const [regattas, entries] = await Promise.all([summariesByIds(ids), championshipEntries(ids)])
  const all = buildYear(year, today, [...regattas.values()], entries, corrections)
  return term ? all.filter((c) => CHAMPIONSHIPS.find((x) => x.key === c.key)!.term === term) : all
}

async function championshipEntries(regattaIds: number[]): Promise<YearEntry[]> {
  if (!regattaIds.length) return []
  const rows = await query<{ regatta_id: number; team: TeamRef | string; conference: string | null; sailor: EntrySailor | string | null; position: number | null }>(
    `SELECT e.regatta_id, ${teamRefJson('t')} AS team, c.abbreviation AS conference, ${entrySailorJson('sa')} AS sailor, er.position
       FROM entries e
       JOIN teams t ON t.id = e.team_id
       LEFT JOIN conferences c ON c.id = t.conference_id
       LEFT JOIN sailors sa ON sa.id = e.sailor_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE e.regatta_id IN (?)`,
    [regattaIds],
  )
  return rows.map((r) => ({
    regattaId: r.regatta_id,
    team: parseTeamRef(r.team)!,
    conference: r.conference,
    sailor: parseEntrySailor(r.sailor),
    position: r.position,
  }))
}

/** School years with championships or what leads to them, newest first. */
async function championshipYears(): Promise<number[]> {
  const rows = await query<{ slug: string }>(
    `SELECT s.slug FROM seasons s
      WHERE EXISTS (SELECT 1 FROM regattas r WHERE r.season_id = s.id AND r.hidden_at IS NULL AND r.type IN ('championship', 'conference_championship'))`,
  )
  return [...new Set(rows.map((r) => academicYear(r.slug)))].sort((a, b) => b - a)
}

/** The championships of one school year, by default the one in progress or the latest here. Undefined when there are none. */
export async function championshipYear(today: string, asked?: number): Promise<ChampionshipYear | undefined> {
  const years = await championshipYears()
  const now = academicYear(seasonSlugFor(today))
  const year = asked ?? years.find((y) => y <= now) ?? years[0]
  if (year == null || !years.includes(year)) return undefined
  return { year, years, championships: await championshipsOf(year, today) }
}

/** The championships a team is in, in one season, and how it got there. */
export async function teamNationals(team: string, season: string, today: string): Promise<TeamNationals> {
  const year = academicYear(season)
  const all = await championshipsOf(year, today, season[0] as 'f' | 's')
  return {
    year,
    championships: all.flatMap(({ key, name, state, openEntry, rows }) => {
      const own = openEntry ? [] : rows.filter((r) => r.team.slug === team)
      return own.length ? [{ key, name, provisional: state === 'qualifying', who: own.map((r) => ({ sailor: r.sailor, how: r.how })) }] : []
    }),
  }
}

/** Says someone is in a championship, or isn't going. The last word replaces the one before. */
export async function saveCorrection(input: ChampionshipCorrectionInput & { teamId: number; sailorId: number | null }, by: string) {
  await exec(
    `INSERT INTO championship_corrections (year, championship, team_id, sailor_id, is_in, note, created_by) VALUES (?) AS new
     ON DUPLICATE KEY UPDATE is_in = new.is_in, note = new.note, created_by = new.created_by`,
    [[input.year, input.championship, input.teamId, input.sailorId, input.isIn, input.note, by]],
  )
}

export const removeCorrection = (id: number) => exec('DELETE FROM championship_corrections WHERE id = ?', [id])

/** The sailor a place is for, with the team they sail for. */
export const correctionSailor = (slug: string) => queryOne<{ id: number; team_id: number | null }>('SELECT id, team_id FROM sailors WHERE slug = ?', [slug])

export const teamExists = async (id: number) => !!(await queryOne('SELECT 1 FROM teams WHERE id = ?', [id]))
