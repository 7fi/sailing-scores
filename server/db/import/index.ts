/**
 * Replace the database's regatta data with real fleet-racing results from techscore.
 *
 *   npm run db:import                      reads ../sailing-rating-calculation
 *   npm run db:import -- /path/to/folder   reads another folder
 *   npm run db:import -- --dry-run         builds and scores everything in memory, writes nothing
 *   npm run db:import -- --no-burgees      skips downloading burgees from techscore
 *   npm run db:import -- --force           runs even on a database that npm run db:sync keeps up to date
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
 * team managers, scorers and sailor claims go with the old teams and sailors. Sailors merged here
 * are merged again after the import. Once npm run db:sync
 * has run against a database (a live site), the import refuses to run there without --force.
 */
import 'dotenv/config'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet'
import mysql from 'mysql2/promise'
import { CONFERENCES } from '../../../shared/utils/conferences'
import { seasonName } from '../../../shared/utils/format'
import { dbConfigFromEnv, describeDb, poolOptions } from '../config'
import { mergeByKey } from '../mergeByKey'
import { recomputeRegatta } from '../recompute'
import { NWICSA, buildRegatta, nameSinglehanded, crewCount, hostLinks, type RpLine } from './build'
import { SCHOOL_CODES, fetchBurgees } from './burgees'
import { parseFullScores, type FullScores } from './fullScores'
import { baseNickname, cleanName, slugRegistry, splitName } from './names'
import { VENUE_LOCATIONS } from './venueLocations'

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const NO_BURGEES = args.includes('--no-burgees')
const FORCE = args.includes('--force')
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
  for (const row of races) row.Teamlink = row.Teamlink.toLowerCase() // as teamLinkFrom does for the pages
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
    t.id = add('teams', ['id', 'slug', 'source_key', 'school_name', 'nickname', 'conference_id'], [
      teamSlug(t.link),
      t.link.slice(0, 96),
      t.name.slice(0, 128),
      (top(t.nicknames) ?? t.name).slice(0, 64),
      t.conference ? conferenceIds.get(t.conference)! : null,
    ])
    teamByName.set(t.name.toLowerCase(), t)
    const code = top(t.burgees) ?? SCHOOL_CODES[t.name]
    if (code) burgeeCodes.set(t.id, code)
  }
  const hostsFor = (host: string): Team[] =>
    hostLinks(host, (name) => teamByName.get(name)?.link).flatMap((link) => teams.get(link) ?? [])

  // ---------------------------------------------------------- venues, boats, seasons
  const venueSlug = slugRegistry()
  const venueIds = new Map<string, number>()
  const unlocated: string[] = []
  for (const name of [...new Set([...pages.values()].map((p) => cleanName(p.location)))].sort()) {
    const loc = VENUE_LOCATIONS[name]
    if (!loc) unlocated.push(name)
    venueIds.set(
      name,
      add('venues', ['id', 'slug', 'name', 'address', 'city', 'state', 'latitude', 'longitude'], [
        venueSlug(name), name, loc?.water ?? null, loc?.city ?? null, loc?.state ?? null,
        loc?.latitude ?? null, loc?.longitude ?? null,
      ]),
    )
  }

  const boatIds = new Map<string, number>()
  const boatSlug = slugRegistry()
  for (const boat of [...new Set([...pages.values()].map((p) => cleanName(p.boat)))].sort()) {
    boatIds.set(boat, add('boat_classes', ['id', 'slug', 'name', 'crew_count'], [boatSlug(boat), boat.slice(0, 64), crewCount(boat)]))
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
    const rpRows = rpByRegatta.get(key) ?? []
    if (!rpRows.length) stats.noRp++
    const lines: RpLine[] = rpRows.map((row) => ({
      teamLink: row.Teamlink,
      teamName: row.TeamBoatName,
      division: row.Div,
      races: [Number(row.raceNum)],
      role: row.Position === 'Crew' ? 'crew' : 'skipper',
      sailorKey: row.key,
    }))
    const built = buildRegatta(nameSinglehanded(page, lines), slug, lines)

    const slugger = regattaSlugs.get(season) ?? slugRegistry()
    regattaSlugs.set(season, slugger)
    const regattaId = add(
      'regattas',
      ['id', 'season_id', 'slug', 'source_key', 'name', 'start_date', 'end_date', 'venue_id', 'boat_class_id', 'scoring',
        'division_count', 'singlehanded', 'count_all_races', 'participant', 'type', 'status', 'finalized_at'],
      [
        seasonIds.get(season)!, slugger(slug), key.slice(0, 96), built.name, page.start, page.end,
        venueIds.get(cleanName(page.location)) ?? null, boatIds.get(cleanName(page.boat)) ?? null,
        built.combined ? 'combined' : 'standard', built.divisionCount, built.singlehanded, built.countAllRaces, built.participant, built.type,
        'final', `${page.end} 23:00:00`,
      ],
    )
    regattaIds.push(regattaId)
    for (const t of hostsFor(page.host)) add('regatta_hosts', ['regatta_id', 'team_id'], [regattaId, t.id])

    const entryIds = built.entries.map((e) => 
      add('entries', ['id', 'regatta_id', 'team_id', 'name', 'sailor_id'], [
        regattaId, teams.get(e.teamLink)!.id, e.name, (e.sailorKey && sailors.get(e.sailorKey)?.id) || null,
      ]),
    )
    const raceIds = built.races.map((r) => add('races', ['id', 'regatta_id', 'division', 'number', 'status'], [regattaId, r.division, r.number, 'sailed']))
    for (const f of built.finishes) {
      add('finishes', ['id', 'race_id', 'entry_id', 'place', 'code', 'assigned_points'], [
        raceIds[f.race]!, entryIds[f.entry]!, f.place, f.code, f.assignedPoints,
      ])
    }
    for (const p of built.penalties) {
      add('team_penalties', ['id', 'entry_id', 'division', 'type', 'points', 'comment'], [entryIds[p.entry]!, p.division, p.type, p.points, p.comment])
    }
    for (const line of built.rp) {
      const sailor = sailors.get(line.sailorKey)
      if (!sailor) continue // On the scores, but not in the rating data.
      add('rp_entries', ['race_id', 'entry_id', 'sailor_id', 'role'], [raceIds[line.race]!, entryIds[line.entry]!, sailor.id, line.role])
      rosters.add(`${teams.get(built.entries[line.entry]!.teamLink)!.id}:${seasonIds.get(season)}:${sailor.id}`)
    }
    for (const c of built.unknownCodes) count(unknownCodes, c)

    const exact = built.comparison.every((r) => r.samePlace && r.sameTotal)
    for (const r of built.comparison) {
      stats.officialEntries++
      if (r.samePlace) stats.samePlace++
      if (r.sameTotal) stats.sameTotal++
    }
    if (exact) stats.exact++
    else mismatched.push(key)
    if (built.countAllRaces) stats.countAll++
    stats.regattas++
    stats.entries += entryIds.length
    stats.races += raceIds.length
    stats.finishes += built.finishes.length
    stats.penalties += built.penalties.length
    stats.rp += built.rp.length
    stats.rpUnmatched += built.rpUnmatched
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
  // Team hubs, rankings, notifications, the schedule and championship corrections point at teams, sailors and regattas by id, and the
  // ids are about to mean someone else.
  'championship_corrections', 'pair_rankings', 'sailor_rankings', 'team_rankings', 'ranking_runs', 'notifications', 'notification_news',
  'schedule_event_not', 'schedule_events', 'regatta_schedule_teams', 'regatta_schedules', 'schedule_tabs', 'schedule_runs', 'regatta_addresses',
  'hub_channel_mutes', 'hub_message_pings', 'hub_reads', 'hub_messages', 'hub_channel_members', 'hub_channels', 'hub_car_people', 'hub_cars', 'hub_attendance', 'hub_reminders', 'hub_pairs', 'hub_lineup_seats', 'hub_lineups', 'hub_availability', 'hub_rsvps', 'hub_event_roster', 'hub_events', 'hub_removed_sailors', 'team_hubs',
  'techscore_sync', 'regatta_notices', 'team_race_penalties', 'team_races', 'team_rounds', 'posted_sails', 'posted_rotations', 'rotation_sails', 'rotations', 'entry_division_results', 'entry_results', 'rp_entries', 'team_penalties', 'finishes', 'races', 'entries', 'regatta_scorers',
  'regatta_hosts', 'regattas', 'roster_entries', 'seasons', 'sailor_claims', 'team_requests', 'coach_notes', 'team_managers', 'distinct_sailors', 'sailor_merges', 'sailors', 'burgees', 'teams',
  'boat_classes', 'venues', 'conferences',
]
const INSERT_ORDER = [
  'conferences', 'boat_classes', 'venues', 'teams', 'sailors', 'seasons', 'roster_entries', 'regattas', 'regatta_hosts', 'entries',
  'races', 'finishes', 'team_penalties', 'rp_entries', 'burgees',
]

/** Refuse to wipe a database that the sync keeps up to date (a live site), unless --force. */
async function checkNotSynced() {
  const db = dbConfigFromEnv()
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    const [syncTable] = await conn.query<mysql.RowDataPacket[]>("SHOW TABLES LIKE 'techscore_sync'")
    const [syncCount] = syncTable.length ? await conn.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM techscore_sync') : [[]]
    const syncRows = Number(syncCount[0]?.n ?? 0)
    if (syncRows && !FORCE) {
      throw new Error(
        `${describeDb(db)} is kept up to date by npm run db:sync (${syncRows} regattas synced). The import would delete every ` +
          'regatta, team and sailor, with the claims, follows, team managers, scorers and team hubs (chat and events) attached to them. Pass --force to do it anyway.',
      )
    }
  } finally {
    await conn.end()
  }
}

async function main() {
  if (!DRY_RUN) await checkNotSynced()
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
    // Merged sailors are separate records on techscore, so they come back with the import. Merge them again after it.
    const [merges] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT m.source_key AS \`from\`, s.source_key AS \`into\`, m.merged_by FROM sailor_merges m JOIN sailors s ON s.id = m.into_id
        WHERE m.source_key IS NOT NULL AND s.source_key IS NOT NULL ORDER BY m.merged_at, m.sailor_id`,
    )
    const [distinct] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT a.source_key AS a, b.source_key AS b, d.marked_by FROM distinct_sailors d
         JOIN sailors a ON a.id = d.sailor_a JOIN sailors b ON b.id = d.sailor_b
        WHERE a.source_key IS NOT NULL AND b.source_key IS NOT NULL`,
    )

    await conn.query('SET FOREIGN_KEY_CHECKS = 0')
    // Follows go with the old sailors.
    await conn.query('DELETE FROM follows')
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

    for (const d of distinct) {
      await conn.query(
        `INSERT INTO distinct_sailors (sailor_a, sailor_b, marked_by)
         SELECT LEAST(a.id, b.id), GREATEST(a.id, b.id), ? FROM sailors a JOIN sailors b ON b.source_key = ? WHERE a.source_key = ?`,
        [d.marked_by, d.b, d.a],
      )
    }
    if (merges.length) {
      const outcome = await mergeByKey(conn, merges.map((m) => ({ from: m.from, into: m.into, by: m.merged_by })), { log: console.log })
      console.log(`Merged ${outcome.merged} of ${merges.length} sailors again`)
    }
    console.log('Rotations are not in the source files. To fetch them from techscore: npm run db:sync -- --rotations')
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
