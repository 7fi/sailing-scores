/**
 * Replace the database's regatta data with real fleet-racing results from techscore.
 *
 *   npm run db:import                      reads ../sailing-rating-calculation
 *   npm run db:import -- /path/to/folder   reads another folder
 *   npm run db:import -- --dry-run         builds and scores everything in memory, writes nothing
 *   npm run db:import -- --no-burgees      skips downloading burgees from techscore
 *
 * From that folder (the rating project's scrape):
 *   resultsfr.parquet                      which regattas to import (every fleet regatta scraped)
 *   pages/{season}/{regatta}-full-scores.html
 *                                          techscore's full scores, cached by the scraper: details,
 *                                          every boat's score in every race, codes, team penalties
 *   racesfr.parquet                        one row per sailor per race: the record of participation
 *   sailor_data2.parquet                   sailor names, graduation years and genders
 *   whr_sailors.parquet                    (optional) each team's conference
 *
 * Burgees are downloaded from techscore by school code (see burgees.ts).
 *
 * Every core table is emptied first, as with the seed. Accounts and site admins are kept;
 * team managers, scorers and sailor claims go with the old teams and sailors.
 */
import 'dotenv/config'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet'
import mysql from 'mysql2/promise'
import {
  DIVISIONS,
  isPenaltyCode,
  isRedressCode,
  scoreRegatta,
  type Division,
  type FinishCode,
  type ScoringInput,
} from '../../../shared/scoring'
import { seasonName } from '../../../shared/utils/format'
import { TEAM_PENALTY_TYPES } from '../../../shared/validation/constants'
import { dbConfigFromEnv, describeDb, poolOptions } from '../config'
import { fillRotations } from '../fakeRotations'
import { recomputeRegatta } from '../recompute'
import { SCHOOL_CODES, fetchBurgees } from './burgees'
import { parseFullScores, type FullScores } from './fullScores'
import { baseNickname, cleanName, slugRegistry, splitName } from './names'
import { VENUE_LOCATIONS } from './venueLocations'

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const NO_BURGEES = args.includes('--no-burgees')
const SOURCE = path.resolve(args.find((a) => !a.startsWith('--')) ?? '../sailing-rating-calculation')

// ---------------------------------------------------------------- source

interface RaceRow {
  Regatta: string
  Div: string
  raceNum: bigint | number
  key: string
  Link: string | null
  Sailor: string
  GradYear: string | null
  Position: string
  Teamlink: string
  TeamBoatName: string
}
interface SailorRow {
  key: string
  name: string | null
  first_name: string | null
  last_name: string | null
  gender: string | null
  year: string | null
}

async function read<T>(file: string, columns?: string[]): Promise<T[]> {
  const t = Date.now()
  const rows = (await parquetReadObjects({ file: await asyncBufferFromFile(path.join(SOURCE, file)), columns })) as T[]
  console.log(`Read ${file}: ${rows.length.toLocaleString()} rows (${Date.now() - t} ms)`)
  return rows
}

// ---------------------------------------------------------------- output tables

type Value = string | number | boolean | Buffer | null
const tables: Record<string, { columns: string[]; rows: Value[][] }> = {}
const nextId: Record<string, number> = {}
function add(table: string, columns: string[], values: Value[]): number {
  tables[table] ??= { columns, rows: [] }
  if (columns[0] !== 'id') {
    tables[table].rows.push(values)
    return 0
  }
  const id = (nextId[table] = (nextId[table] ?? 0) + 1)
  tables[table].rows.push([id, ...values])
  return id
}

/** team id -> techscore school code, for downloading burgees after the build. */
const burgeeCodes = new Map<number, string>()

const count = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1)
const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0]

// ---------------------------------------------------------------- mappings

const CONFERENCES = [
  ['NEISA', 'New England Intercollegiate Sailing Association'],
  ['MAISA', 'Middle Atlantic Intercollegiate Sailing Association'],
  ['SAISA', 'South Atlantic Intercollegiate Sailing Association'],
  ['SEISA', 'Southeastern Intercollegiate Sailing Association'],
  ['MCSA', 'Midwest Collegiate Sailing Association'],
  ['PCCSC', 'Pacific Coast Collegiate Sailing Conference'],
  ['NWICSA', 'Northwest Intercollegiate Sailing Association'],
] as const
/** The rating data folds the Northwest into PCCSC; these teams sail in NWICSA. */
const NWICSA = new Set([
  'washington-nwicsa', 'western-washington', 'puget-sound', 'gonzaga', 'oregon', 'oregon-state', 'portland-state', 'lewis-clark',
  'british-columbia', 'victoria',
])
/** Host names that don't match their team's school name. */
const HOST_ALIASES: Record<string, string> = {
  'cal maritime': 'cal-maritime',
  'hobart & william sm': 'hobart-william-sm',
  washington: 'washington-nwicsa',
}

/** Techscore's regatta type ("NOT ALLOWED  In-Conference Regatta") -> regattas.type. */
function regattaType(text: string): string {
  const t = text.replace(/^NOT ALLOWED\s*/i, '').replace(/\s*Regatta$/i, '').trim().toLowerCase()
  if (t.startsWith('national championship')) return 'championship'
  const types: Record<string, string> = {
    'conference championship': 'conference_championship',
    interconference: 'intersectional',
    'two-conference': 'two_conference',
    'in-conference': 'conference',
    promotional: 'promotional',
    personal: 'personal',
    fundamental: 'fundamental',
    regional: 'regional',
    'cross regional': 'cross_regional',
    showcase: 'showcase',
    scrimmage: 'scrimmage',
  }
  return types[t] ?? 'conference'
}

const SINGLEHANDED = /laser|radial|ilca|sunfish|\(single\)/i

// ---------------------------------------------------------------- build

async function build() {
  for (const f of ['resultsfr.parquet', 'racesfr.parquet', 'sailor_data2.parquet', 'pages']) {
    if (!existsSync(path.join(SOURCE, f))) throw new Error(`${f} not found in ${SOURCE}`)
  }
  const regattaKeys = [...new Set((await read<{ Regatta: string }>('resultsfr.parquet', ['Regatta'])).map((r) => r.Regatta))]

  // ---------------------------------------------------------- pages
  const started = Date.now()
  const pages = new Map<string, FullScores>()
  const unreadable: string[] = []
  for (const key of regattaKeys) {
    const [season, slug] = key.split('/') as [string, string]
    const file = path.join(SOURCE, 'pages', season, `${slug}-full-scores.html`)
    const page = existsSync(file) ? parseFullScores(readFileSync(file, 'utf8')) : null
    if (page?.start && page.entries.length) pages.set(key, page)
    else unreadable.push(key)
  }
  console.log(`Read ${pages.size.toLocaleString()} full-scores pages (${Date.now() - started} ms)`)

  const races = await read<RaceRow>('racesfr.parquet', [
    'Regatta', 'Div', 'raceNum', 'key', 'Link', 'Sailor', 'GradYear', 'Position', 'Teamlink', 'TeamBoatName',
  ])
  const sailorInfo = new Map(
    (await read<SailorRow>('sailor_data2.parquet', ['key', 'name', 'first_name', 'last_name', 'gender', 'year'])).map((s) => [s.key, s]),
  )
  const whr = existsSync(path.join(SOURCE, 'whr_sailors.parquet'))
    ? await read<{ team: string; region: string | null }>('whr_sailors.parquet', ['team', 'region'])
    : []

  // ---------------------------------------------------------- teams and conferences
  interface Team {
    link: string
    name: string
    nicknames: Map<string, number>
    burgees: Map<string, number>
    conference: string | null
    id: number
  }
  const teams = new Map<string, Team>()
  for (const page of pages.values()) {
    for (const e of page.entries) {
      let t = teams.get(e.teamLink)
      if (!t) teams.set(e.teamLink, (t = { link: e.teamLink, name: e.school, nicknames: new Map(), burgees: new Map(), conference: null, id: 0 }))
      const nick = baseNickname(e.boatName)
      if (nick) count(t.nicknames, nick)
      if (e.burgee) count(t.burgees, e.burgee)
    }
  }
  const regionVotes = new Map<string, Map<string, number>>()
  for (const w of whr) {
    if (!w.region) continue
    if (!regionVotes.has(w.team)) regionVotes.set(w.team, new Map())
    count(regionVotes.get(w.team)!, w.region)
  }
  for (const t of teams.values()) {
    const votes = regionVotes.get(t.name)
    if (votes) t.conference = top(votes) ?? null
  }
  // Teams the rating data doesn't cover take the conference of the teams they race most.
  const known = [...teams.values()].filter((t) => t.conference).length
  let inferredConferences = 0
  for (const t of teams.values()) {
    if (t.conference) continue
    const votes = new Map<string, number>()
    for (const page of pages.values()) {
      if (!page.entries.some((e) => e.teamLink === t.link)) continue
      for (const e of page.entries) {
        const c = teams.get(e.teamLink)?.conference
        if (e.teamLink !== t.link && c) count(votes, c)
      }
    }
    t.conference = top(votes) ?? null
    inferredConferences++
  }
  for (const t of teams.values()) if (NWICSA.has(t.link)) t.conference = 'NWICSA'

  const conferenceIds = new Map<string, number>()
  for (const [abbr, name] of CONFERENCES) {
    conferenceIds.set(abbr, add('conferences', ['id', 'slug', 'abbreviation', 'name'], [abbr.toLowerCase(), abbr, name]))
  }
  const teamSlug = slugRegistry()
  const teamByName = new Map<string, Team>()
  for (const t of [...teams.values()].sort((a, b) => a.link.localeCompare(b.link))) {
    t.id = add('teams', ['id', 'slug', 'school_name', 'nickname', 'conference_id'], [
      teamSlug(t.link),
      t.name.slice(0, 128),
      (top(t.nicknames) ?? t.name).slice(0, 64),
      t.conference ? conferenceIds.get(t.conference)! : null,
    ])
    teamByName.set(t.name.toLowerCase(), t)
    const code = top(t.burgees) ?? SCHOOL_CODES[t.name]
    if (code) burgeeCodes.set(t.id, code)
  }
  const hostsFor = (host: string): Team[] => {
    const out: Team[] = []
    for (const part of host.split('/').map((p) => p.trim().toLowerCase())) {
      const alias = HOST_ALIASES[part]
      const t = alias ? teams.get(alias) : teamByName.get(part)
      if (t && !out.includes(t)) out.push(t)
    }
    return out
  }

  // ---------------------------------------------------------- venues, boats, seasons
  const venueSlug = slugRegistry()
  const venueIds = new Map<string, number>()
  const unlocated: string[] = []
  for (const name of [...new Set([...pages.values()].map((p) => cleanName(p.location)))].sort()) {
    const loc = VENUE_LOCATIONS[name]
    if (!loc) unlocated.push(name)
    venueIds.set(
      name,
      add('venues', ['id', 'slug', 'name', 'address', 'city', 'state', 'latitude', 'longitude', 'place_id'], [
        venueSlug(name), name, loc?.water ?? null, loc?.city ?? null, loc?.state ?? null,
        loc?.latitude ?? null, loc?.longitude ?? null, loc?.placeId ?? null,
      ]),
    )
  }

  const boatIds = new Map<string, number>()
  const boatSlug = slugRegistry()
  for (const boat of [...new Set([...pages.values()].map((p) => cleanName(p.boat)))].sort()) {
    const crew = boat.split('/').every((b) => SINGLEHANDED.test(b)) ? 0 : 1
    boatIds.set(boat, add('boat_classes', ['id', 'slug', 'name', 'crew_count'], [boatSlug(boat), boat.slice(0, 64), crew]))
  }

  // Fall is August–December, spring January–July, widened to cover every regatta in the season.
  const seasonIds = new Map<string, number>()
  const seasonOf = (key: string) => key.split('/')[0]!
  const seasonSlugs = [...new Set([...pages.keys()].map(seasonOf))].sort(
    (a, b) => Number(a.slice(1)) - Number(b.slice(1)) || (a[0] === 's' ? -1 : 1),
  )
  for (const slug of seasonSlugs) {
    const year = 2000 + Number(slug.slice(1))
    let start = slug[0] === 'f' ? `${year}-08-01` : `${year}-01-01`
    let end = slug[0] === 'f' ? `${year}-12-31` : `${year}-07-31`
    for (const [key, p] of pages) {
      if (seasonOf(key) !== slug) continue
      if (p.start! < start) start = p.start!
      if (p.end! > end) end = p.end!
    }
    seasonIds.set(slug, add('seasons', ['id', 'slug', 'name', 'start_date', 'end_date'], [slug, seasonName(slug), start, end]))
  }

  // ---------------------------------------------------------- sailors
  interface Sailor {
    key: string
    link: string | null
    name: string
    gradYear: string | null
    last: string
    teamLink: string
    id: number
  }
  const sailors = new Map<string, Sailor>()
  const rpByRegatta = new Map<string, RaceRow[]>()
  for (const row of races) {
    const page = pages.get(row.Regatta)
    if (!page) continue
    if (!rpByRegatta.has(row.Regatta)) rpByRegatta.set(row.Regatta, [])
    rpByRegatta.get(row.Regatta)!.push(row)
    const s = sailors.get(row.key)
    if (!s) {
      sailors.set(row.key, {
        key: row.key,
        link: row.Link && row.Link !== 'Unknown' ? row.Link : null,
        name: cleanName(row.Sailor),
        gradYear: row.GradYear,
        last: page.start!,
        teamLink: row.Teamlink,
        id: 0,
      })
    } else if (page.start! >= s.last) {
      s.last = page.start!
      s.teamLink = row.Teamlink
    }
  }
  const sailorSlug = slugRegistry()
  // Sailors with a techscore link keep it as their slug; the rest get one from their name.
  for (const s of [...sailors.values()].sort((a, b) => Number(!a.link) - Number(!b.link) || a.key.localeCompare(b.key))) {
    const info = sailorInfo.get(s.key)
    const fullName = cleanName(info?.name || s.name)
    const name =
      info?.first_name && info?.last_name ? { first: cleanName(info.first_name), last: cleanName(info.last_name) } : splitName(fullName)
    const year = (info?.year ?? s.gradYear ?? '').replace(/\D/g, '')
    const gradYear = year.length === 4 ? Number(year) : year.length === 2 ? 2000 + Number(year) : null
    const gender = info?.gender === 'M' || info?.gender === 'F' ? info.gender : null
    s.id = add('sailors', ['id', 'slug', 'first_name', 'last_name', 'grad_year', 'gender', 'team_id', 'source_key'], [
      sailorSlug(s.link ?? fullName),
      name.first.slice(0, 64),
      name.last.slice(0, 64),
      gradYear,
      gender,
      teams.get(s.teamLink)?.id ?? null,
      s.key.slice(0, 191),
    ])
  }

  // ---------------------------------------------------------- regattas
  const stats = {
    regattas: 0, entries: 0, races: 0, finishes: 0, penalties: 0, rp: 0, rpUnmatched: 0, noRp: 0,
    officialEntries: 0, samePlace: 0, sameTotal: 0, exact: 0, countAll: 0,
  }
  const unknownCodes = new Map<string, number>()
  const mismatched: string[] = []
  const regattaIds: number[] = []
  const rosters = new Set<string>()
  const regattaSlugs = new Map<string, ReturnType<typeof slugRegistry>>()
  const ordered = [...pages].sort(([ak, a], [bk, b]) => a.start!.localeCompare(b.start!) || ak.localeCompare(bk))

  for (const [key, page] of ordered) {
    const [season, slug] = key.split('/') as [string, string]
    const combined = page.scoring === 'Combined'
    const divisionCount = Math.min(4, Math.max(1, ...page.divisions.map((d) => DIVISIONS.indexOf(d as Division) + 1)))
    const divisions = DIVISIONS.slice(0, divisionCount)

    const slugger = regattaSlugs.get(season) ?? slugRegistry()
    regattaSlugs.set(season, slugger)
    const regattaId = add(
      'regattas',
      ['id', 'season_id', 'slug', 'name', 'start_date', 'end_date', 'venue_id', 'boat_class_id', 'scoring', 'division_count',
        'count_all_races', 'participant', 'type', 'status', 'finalized_at'],
      [
        seasonIds.get(season)!, slugger(slug), (cleanName(page.name) || slug).slice(0, 160), page.start, page.end,
        venueIds.get(cleanName(page.location)) ?? null, boatIds.get(cleanName(page.boat)) ?? null, combined ? 'combined' : 'standard',
        divisionCount, false, /\bwomen/i.test(page.name) ? 'women' : 'coed', regattaType(page.type), 'final', `${page.end} 23:00:00`,
      ],
    )
    regattaIds.push(regattaId)
    for (const t of hostsFor(page.host)) add('regatta_hosts', ['regatta_id', 'team_id'], [regattaId, t.id])

    // Entry names are unique per team in a regatta; techscore occasionally repeats one.
    const usedNames = new Set<string>()
    const entryIds = page.entries.map((e) => {
      let name = e.boatName.slice(0, 90)
      for (let n = 2; usedNames.has(`${e.teamLink}|${name.toLowerCase()}`); n++) name = `${e.boatName.slice(0, 90)} ${n}`
      usedNames.add(`${e.teamLink}|${name.toLowerCase()}`)
      return add('entries', ['id', 'regatta_id', 'team_id', 'name'], [regattaId, teams.get(e.teamLink)!.id, name])
    })

    // A division race exists once any boat has a score in it; in combined scoring divisions start together.
    const raceIds = new Map<string, number>()
    for (const d of divisions) {
      const sailed = page.raceNumbers.filter((n) =>
        page.entries.some((e) => (combined ? [...e.races.values()].some((r) => r.has(n)) : e.races.get(d)?.has(n))),
      )
      for (const n of sailed) {
        raceIds.set(`${d}${n}`, add('races', ['id', 'regatta_id', 'division', 'number', 'status'], [regattaId, d, n, 'sailed']))
      }
    }

    const input: ScoringInput = {
      format: combined ? 'combined' : 'standard',
      divisions: [...divisions],
      entryIds,
      races: [...raceIds].map(([k, id]) => ({ id, division: k[0] as Division, number: Number(k.slice(1)), status: 'sailed' as const })),
      finishes: [],
      penalties: [],
    }
    page.entries.forEach((e, i) => {
      for (const [d, scores] of e.races) {
        for (const [n, c] of scores) {
          const raceId = raceIds.get(`${d}${n}`)
          if (!raceId) continue
          let place: number | null = null
          let code: FinishCode | null = null
          let assigned: number | null = null
          if (c.kind === 'place') place = c.place
          else {
            if (isPenaltyCode(c.code) || isRedressCode(c.code)) code = c.code
            else {
              count(unknownCodes, c.code)
              code = 'DSQ'
            }
            // Averages and hand-set points are taken as techscore scored them.
            if (c.how !== 'fleet' && c.points != null) assigned = c.points
          }
          add('finishes', ['id', 'race_id', 'entry_id', 'place', 'code', 'assigned_points'], [raceId, entryIds[i]!, place, code, assigned])
          input.finishes.push({ raceId, entryId: entryIds[i]!, place, code, assignedPoints: assigned })
          stats.finishes++
        }
      }
      // PR 33(a) team penalties: 20 points each, per division.
      const each = e.penalties.length ? e.penaltyPoints / e.penalties.length || 20 : 0
      for (const p of e.penalties) {
        const type = (TEAM_PENALTY_TYPES as readonly string[]).includes(p.type) ? p.type : 'OTHER'
        const comment = type === 'OTHER' && p.type !== 'OTHER' ? [p.type, p.comment].filter(Boolean).join(': ') : p.comment
        add('team_penalties', ['id', 'entry_id', 'division', 'type', 'points', 'comment'], [
          entryIds[i]!, p.division, type, each, comment?.slice(0, 255) ?? null,
        ])
        input.penalties.push({ entryId: entryIds[i]!, division: p.division as Division, points: each })
        stats.penalties++
      }
    })

    // Record of participation from the race rows, matched to entries by team and boat name.
    const byName = new Map(page.entries.map((e, i) => [`${e.teamLink}|${e.boatName}`, i]))
    const byTeam = new Map<string, number | null>()
    page.entries.forEach((e, i) => byTeam.set(e.teamLink, byTeam.has(e.teamLink) ? null : i))
    const seen = new Set<string>()
    const rpRows = rpByRegatta.get(key) ?? []
    if (!rpRows.length) stats.noRp++
    for (const row of rpRows) {
      const i = byName.get(`${row.Teamlink}|${cleanName(row.TeamBoatName)}`) ?? byTeam.get(row.Teamlink)
      const raceId = raceIds.get(`${row.Div}${Number(row.raceNum)}`)
      if (i == null || !raceId) {
        stats.rpUnmatched++
        continue
      }
      const sailor = sailors.get(row.key)!
      const k = `${raceId}:${i}:${sailor.id}`
      if (seen.has(k)) continue
      seen.add(k)
      add('rp_entries', ['race_id', 'entry_id', 'sailor_id', 'role'], [
        raceId, entryIds[i]!, sailor.id, row.Position === 'Crew' ? 'crew' : 'skipper',
      ])
      rosters.add(`${teams.get(page.entries[i]!.teamLink)!.id}:${seasonIds.get(season)}:${sailor.id}`)
      stats.rp++
    }

    // Check the engine against techscore's own standings.
    const compare = (out: ReturnType<typeof scoreRegatta>) =>
      out.entryResults.map((r) => {
        const e = page.entries[entryIds.indexOf(r.entryId)]!
        return { samePlace: r.rank === e.place, sameTotal: Math.abs(r.points - e.total) < 0.01 }
      })
    const matches = (c: ReturnType<typeof compare>) => c.filter((x) => x.samePlace && x.sameTotal).length
    let result = compare(scoreRegatta(input))
    // Older regattas counted every race even when divisions sailed different numbers (now PR 22(c)).
    const perDivision = new Set(divisions.map((d) => input.races.filter((r) => r.division === d).length))
    if (perDivision.size > 1 && matches(result) < result.length) {
      const all = compare(scoreRegatta({ ...input, countAllRaces: true }))
      if (matches(all) > matches(result)) {
        result = all
        tables.regattas!.rows[regattaId - 1]![10] = true
        stats.countAll++
      }
    }
    const exact = matches(result) === result.length
    for (const r of result) {
      stats.officialEntries++
      if (r.samePlace) stats.samePlace++
      if (r.sameTotal) stats.sameTotal++
    }
    if (exact) stats.exact++
    else mismatched.push(key)
    stats.regattas++
    stats.entries += entryIds.length
    stats.races += raceIds.size
  }
  for (const r of rosters) {
    const [teamId, seasonId, sailorId] = r.split(':').map(Number)
    add('roster_entries', ['team_id', 'season_id', 'sailor_id'], [teamId!, seasonId!, sailorId!])
  }

  const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`
  console.log(`
Regattas ${stats.regattas.toLocaleString()}${unreadable.length ? ` (${unreadable.length} without a readable page: ${unreadable.slice(0, 5).join(', ')})` : ''}
Teams ${teams.size} (conferences: ${known} from the rating data, ${inferredConferences} from their opponents)
Venues ${venueIds.size} (without a location: ${unlocated.join(', ') || 'none'}) · seasons ${seasonIds.size} · boat classes ${boatIds.size}
Sailors ${sailors.size.toLocaleString()} · RP lines ${stats.rp.toLocaleString()} (${stats.rpUnmatched.toLocaleString()} rows skipped: no such entry or race; ${stats.noRp} regattas with no RP)
Entries ${stats.entries.toLocaleString()} · races ${stats.races.toLocaleString()} · finishes ${stats.finishes.toLocaleString()} · team penalties ${stats.penalties.toLocaleString()}
${unknownCodes.size ? `Codes this site doesn't have, scored as DSQ: ${[...unknownCodes].map(([c, n]) => `${c} ×${n}`).join(', ')}\n` : ''}
Scored here vs techscore's standings:
  regattas with every place and total the same: ${stats.exact.toLocaleString()} (${pct(stats.exact, stats.regattas)}); ${stats.countAll} of them count every race, as techscore did
  entries in the same place: ${pct(stats.samePlace, stats.officialEntries)} · same total: ${pct(stats.sameTotal, stats.officialEntries)}${
    mismatched.length ? `\n  different: ${mismatched.slice(0, 12).join(', ')}${mismatched.length > 12 ? ', …' : ''}` : ''
  }`)
  return regattaIds
}

// ---------------------------------------------------------------- write

const PROFILE_CLASH_SQL = `UPDATE profiles p JOIN sailors s ON s.slug = p.slug
  SET p.slug = LEFT(CONCAT(p.slug, '-', LEFT(REPLACE(p.user_id, '-', ''), 6)), 96)`

const CORE_TABLES = [
  'rotation_sails', 'rotations', 'entry_division_results', 'entry_results', 'rp_entries', 'team_penalties', 'finishes', 'races', 'entries', 'regatta_scorers',
  'regatta_hosts', 'regattas', 'roster_entries', 'seasons', 'sailor_claims', 'team_managers', 'sailors', 'burgees', 'teams',
  'boat_classes', 'venues', 'conferences',
]
const INSERT_ORDER = [
  'conferences', 'boat_classes', 'venues', 'teams', 'sailors', 'seasons', 'roster_entries', 'regattas', 'regatta_hosts', 'entries',
  'races', 'finishes', 'team_penalties', 'rp_entries', 'burgees',
]

async function main() {
  console.log(`Source: ${SOURCE}`)
  const regattaIds = await build()
  console.log(`Burgee codes for ${burgeeCodes.size} of ${nextId.teams ?? 0} teams`)
  if (DRY_RUN) return

  // Download before opening the connection, so the write doesn't wait on the network.
  if (!NO_BURGEES) {
    const started = Date.now()
    const images = await fetchBurgees([...burgeeCodes.values()])
    for (const [teamId, code] of burgeeCodes) {
      const image = images.get(code)
      if (image) add('burgees', ['team_id', 'image'], [teamId, image])
    }
    console.log(`Downloaded ${tables.burgees?.rows.length ?? 0} burgees (${((Date.now() - started) / 1000).toFixed(0)} s)`)
  }

  const db = dbConfigFromEnv()
  console.log(`\nDatabase: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0')
    // Follows of the old sailors go with them; follows between accounts stay.
    await conn.query('DELETE FROM follows WHERE sailor_id IS NOT NULL')
    for (const t of CORE_TABLES) await conn.query('TRUNCATE TABLE ??', [t])
    for (const name of INSERT_ORDER) {
      const t = tables[name]
      if (!t) continue
      const started = Date.now()
      for (let i = 0; i < t.rows.length; i += 5000) {
        await conn.query('INSERT INTO ?? (??) VALUES ?', [name, t.columns, t.rows.slice(i, i + 5000)])
      }
      console.log(`${name.padEnd(16)} ${t.rows.length.toLocaleString().padStart(10)}  (${((Date.now() - started) / 1000).toFixed(1)} s)`)
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1')
    // Account and sailor profiles share one slug namespace: move any account a new sailor now clashes with.
    await conn.query(PROFILE_CLASH_SQL)

    const started = Date.now()
    for (let i = 0; i < regattaIds.length; i += 50) {
      await conn.beginTransaction()
      for (const id of regattaIds.slice(i, i + 50)) await recomputeRegatta(conn, id)
      await conn.commit()
      if ((i + 50) % 500 === 0) console.log(`Scored ${Math.min(i + 50, regattaIds.length)}/${regattaIds.length} regattas`)
    }
    console.log(`Scored ${regattaIds.length} regattas (${((Date.now() - started) / 1000).toFixed(0)} s)`)
    // Techscore's rotations aren't in the source: make some up, so every regatta has sail numbers.
    console.log(`Made up rotations for ${await fillRotations(conn)} regattas`)
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  // mysql2 errors carry the whole statement, which for a 5,000-row insert is enormous.
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
