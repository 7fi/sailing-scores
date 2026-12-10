/**
 * Fill a migrated database with deterministic, fictional data:
 * conferences, venues, boat classes, teams, sailors, season rosters, three seasons of regattas
 * with finishes, penalties and RP, then run every regatta through the scoring engine.
 *
 * Every core table is emptied first. Auth tables are left alone.
 * Connects with DATABASE_URL if set, otherwise the NUXT_DB_* variables.
 */
import 'dotenv/config'
import { faker } from '@faker-js/faker'
import mysql from 'mysql2/promise'
import { DIVISIONS, type Division } from '../../shared/scoring'
import { academicYear } from '../../shared/utils/format'
import { uniqueSlugger } from '../../shared/utils/slug'
import { todayIn } from '../../shared/utils/weekend'
import { drawBurgee, type SeedPattern } from './burgeePng'
import { dbConfigFromEnv, describeDb, poolOptions } from './config'
import { fillRotations } from './fakeRotations'
import { recomputeRegatta } from './recompute'

faker.seed(2026)
const today = todayIn(process.env.NUXT_TIMEZONE || 'America/New_York')

// ---------------------------------------------------------------- helpers

type Row = (string | number | boolean | null | Buffer)[]
const tables: Record<string, { columns: string[]; rows: Row[] }> = {}
const ids: Record<string, number> = {}

function add(table: string, columns: string[], values: Row): number {
  tables[table] ??= { columns, rows: [] }
  const id = (ids[table] = (ids[table] ?? 0) + 1)
  tables[table].rows.push(columns[0] === 'id' ? [id, ...values] : values)
  return id
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const pick = <T>(xs: readonly T[]) => faker.helpers.arrayElement(xs)
const chance = (p: number) => faker.number.float({ min: 0, max: 1 }) < p
const normal = () => {
  const u = faker.number.float({ min: 1e-9, max: 1 })
  const v = faker.number.float({ min: 0, max: 1 })
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

// ---------------------------------------------------------------- reference data

const conferences = [
  { abbreviation: 'NEIC', name: 'Northeast Intercollegiate Conference' },
  { abbreviation: 'MAIC', name: 'Mid-Atlantic Intercollegiate Conference' },
  { abbreviation: 'SAIC', name: 'South Atlantic Intercollegiate Conference' },
  { abbreviation: 'GLIC', name: 'Great Lakes Intercollegiate Conference' },
].map((c) => ({ ...c, id: add('conferences', ['id', 'slug', 'abbreviation', 'name'], [c.abbreviation.toLowerCase(), c.abbreviation, c.name]) }))

const boatClasses = [
  { slug: 'fj', name: 'FJ', crew: 1 },
  { slug: 'z420', name: 'Z420', crew: 1 },
  { slug: 'c420', name: 'C420', crew: 1 },
  { slug: 'ilca', name: 'ILCA 7', crew: 0 },
].map((b) => ({ ...b, id: add('boat_classes', ['id', 'slug', 'name', 'crew_count'], [b.slug, b.name, b.crew]) }))

// Real sailing waters in each of the seed's conference regions. Coordinates are on the water;
// placeId is the Open-Meteo (GeoNames) id of the town, which links the venue to its /details page.
const VENUES = [
  { region: 'NEIC', name: 'Charles River Basin', city: 'Boston', state: 'MA', lat: 42.3567, lon: -71.084, placeId: 4930956 },
  { region: 'NEIC', name: 'Upper Mystic Lake', city: 'Medford', state: 'MA', lat: 42.4385, lon: -71.1475, placeId: 4943629 },
  { region: 'NEIC', name: 'Newport Harbor', city: 'Newport', state: 'RI', lat: 41.487, lon: -71.327, placeId: 5223593 },
  { region: 'NEIC', name: 'Thames River', city: 'New London', state: 'CT', lat: 41.3555, lon: -72.088, placeId: 4839416 },
  { region: 'NEIC', name: 'Casco Bay', city: 'Portland', state: 'ME', lat: 43.652, lon: -70.242, placeId: 4975802 },
  { region: 'MAIC', name: 'Severn River', city: 'Annapolis', state: 'MD', lat: 38.981, lon: -76.478, placeId: 4347242 },
  { region: 'MAIC', name: 'Manhasset Bay', city: 'Port Washington', state: 'NY', lat: 40.838, lon: -73.706, placeId: 5132029 },
  { region: 'MAIC', name: 'Barnegat Bay', city: 'Toms River', state: 'NJ', lat: 39.942, lon: -74.115, placeId: 4504476 },
  { region: 'SAIC', name: 'Charleston Harbor', city: 'Charleston', state: 'SC', lat: 32.77, lon: -79.915, placeId: 4574324 },
  { region: 'SAIC', name: 'Biscayne Bay', city: 'Miami', state: 'FL', lat: 25.724, lon: -80.229, placeId: 4164138 },
  { region: 'SAIC', name: 'Tampa Bay', city: 'St. Petersburg', state: 'FL', lat: 27.77, lon: -82.62, placeId: 4171563 },
  { region: 'GLIC', name: 'Lake Mendota', city: 'Madison', state: 'WI', lat: 43.105, lon: -89.415, placeId: 5261457 },
  { region: 'GLIC', name: 'Monroe Harbor', city: 'Chicago', state: 'IL', lat: 41.88, lon: -87.612, placeId: 4887398 },
  { region: 'GLIC', name: 'Lake St. Clair', city: 'St. Clair Shores', state: 'MI', lat: 42.49, lon: -82.865, placeId: 5010978 },
] as const

const venueSlug = uniqueSlugger()
const venues = VENUES.map((v) => {
  // The generated venues these replaced drew four random values each. Drawing them still keeps
  // every later name in the seed (teams, sailors, regattas) the same as before.
  faker.location.city()
  pick(['Sailing Center', 'Yacht Club', 'Boathouse', 'Sailing Pavilion', 'Harbor'])
  faker.location.streetAddress()
  faker.location.state({ abbreviated: true })
  return {
    ...v,
    id: add('venues', ['id', 'slug', 'name', 'address', 'city', 'state', 'latitude', 'longitude', 'place_id'], [
      venueSlug(v.name),
      v.name,
      null,
      v.city,
      v.state,
      v.lat,
      v.lon,
      v.placeId,
    ]),
  }
})

const nicknames = [
  'Huskies', 'Seahawks', 'Mariners', 'Pilots', 'Gulls', 'Tritons', 'Herons', 'Ospreys', 'Pelicans', 'Clippers',
  'Anchors', 'Admirals', 'Navigators', 'Dolphins', 'Otters', 'Squalls', 'Tide', 'Gales', 'Breakers', 'Captains',
  'Corsairs', 'Monarchs', 'Falcons', 'Lions', 'Bears', 'Wolves', 'Foxes', 'Hawks', 'Ravens', 'Owls', 'Stags',
  'Comets', 'Knights', 'Lancers', 'Spartans', 'Trojans',
] as const
// School color pairs for the seed's generated burgee PNGs: [primary, secondary].
const colorPairs = [
  ['#0c2340', '#f2a900'], ['#9d2235', '#ffffff'], ['#154734', '#ffffff'], ['#5d1725', '#ffb81c'],
  ['#003087', '#ffffff'], ['#e35205', '#0c2340'], ['#4b2e83', '#e8d3a2'], ['#111111', '#ff6a13'],
  ['#ba0c2f', '#a2aaad'], ['#007a78', '#ffffff'], ['#8c1d40', '#ffc627'], ['#006a4e', '#ffd100'],
  ['#4b9cd3', '#13294b'], ['#ffffff', '#003da5'], ['#c8102e', '#002855'], ['#fdb927', '#1d1d1b'],
  ['#2d68c4', '#f7d117'], ['#73000a', '#000000'], ['#00539b', '#ffcb05'], ['#ffffff', '#990000'],
] as const
const seedPatterns: SeedPattern[] = ['hoist', 'stripe', 'split', 'border', 'disc']
const teamSlug = uniqueSlugger()
const usedSchools = new Set<string>()
const teams = nicknames.map((nickname, i) => {
  let school: string
  do {
    const place = faker.location.city()
    school = pick([`${place} University`, `${place} College`, `University of ${place}`, `${place} Institute of Technology`])
  } while (usedSchools.has(school))
  usedSchools.add(school)
  const conference = conferences[i % conferences.length]!
  const [primary, secondary] = colorPairs[i % colorPairs.length]!
  const id = add('teams', ['id', 'slug', 'school_name', 'nickname', 'conference_id', 'city', 'state'], [
    teamSlug(school),
    school,
    nickname,
    conference.id,
    faker.location.city(),
    faker.location.state({ abbreviated: true }),
  ])
  add('burgees', ['team_id', 'image'], [id, drawBurgee(primary, secondary, seedPatterns[(i * 3 + 1) % seedPatterns.length]!)])
  return { id, school, nickname, conferenceId: conference.id, skill: normal() }
})

const sailorSlug = uniqueSlugger()
interface SeedSailor {
  id: number
  gender: 'M' | 'F'
  gradYear: number
}
const sailorsByTeam = new Map<number, SeedSailor[]>()
for (const team of teams) {
  const roster: SeedSailor[] = []
  for (let i = 0; i < 24; i++) {
    const gender = i % 2 === 0 ? 'F' : 'M'
    const first = faker.person.firstName(gender === 'F' ? 'female' : 'male')
    const last = faker.person.lastName()
    const gradYear = 2026 + (i % 5) // about five sailors per class year
    const id = add('sailors', ['id', 'slug', 'first_name', 'last_name', 'grad_year', 'gender', 'team_id', 'user_id'], [
      sailorSlug(`${first} ${last}`),
      first,
      last,
      gradYear,
      gender,
      team.id,
      null,
    ])
    roster.push({ id, gender, gradYear })
  }
  sailorsByTeam.set(team.id, roster)
}

// ---------------------------------------------------------------- regattas

const seasons = [
  { slug: 'f25', name: 'Fall 2025', start: '2025-08-23', end: '2025-12-14' },
  { slug: 's26', name: 'Spring 2026', start: '2026-01-24', end: '2026-06-07' },
  { slug: 'f26', name: 'Fall 2026', start: '2026-08-22', end: '2026-12-13' },
].map((s) => ({ ...s, id: add('seasons', ['id', 'slug', 'name', 'start_date', 'end_date'], [s.slug, s.name, s.start, s.end]) }))

// Season rosters: a sailor is on the team for the four academic years before they graduate.
const seasonRosters = new Map<string, SeedSailor[]>()
for (const season of seasons) {
  const year = academicYear(season.slug)
  for (const team of teams) {
    const roster = sailorsByTeam.get(team.id)!.filter((s) => s.gradYear > year && s.gradYear <= year + 4)
    seasonRosters.set(`${season.id}:${team.id}`, roster)
    for (const s of roster) add('roster_entries', ['team_id', 'season_id', 'sailor_id'], [team.id, season.id, s.id])
  }
}

const trophyWords = ['Trophy', 'Invitational', 'Open', 'Bowl', 'Cup', 'Classic', 'Regatta', 'Memorial']
const regattaIds: number[] = []

const regattaColumns = [
  'id', 'season_id', 'slug', 'name', 'start_date', 'end_date', 'venue_id', 'boat_class_id', 'scoring',
  'division_count', 'participant', 'type', 'status', 'finalized_at',
]

interface Plan {
  status: 'scheduled' | 'in_progress' | 'final'
  racesPerDivision: number[]
}

function createRegatta(season: (typeof seasons)[number], slugger: (s: string) => string, start: string, plan?: Plan) {
  const end = addDays(start, 1)
  const championship = chance(0.12)
  const women = chance(0.25)
  const boat = chance(0.12) ? boatClasses[3]! : pick(boatClasses.slice(0, 3))
  const singlehanded = boat.crew === 0
  const conference = pick(conferences)
  const intersectional = !championship && chance(0.45)
  const name = championship
    ? `${conference.abbreviation} ${women ? "Women's " : ''}${singlehanded ? 'Singlehanded ' : ''}Championship`
    : `${faker.person.lastName()} ${women ? "Women's " : ''}${singlehanded ? 'Singlehanded ' : ''}${pick(trophyWords)}`
  const divisionCount = singlehanded ? 1 : championship ? 3 : chance(0.2) ? 3 : 2

  const pool = intersectional || championship ? teams : teams.filter((t) => t.conferenceId === conference.id)
  const teamCount = Math.min(pool.length, faker.number.int({ min: 6, max: singlehanded ? 12 : 16 }))
  const chosen = faker.helpers.arrayElements(pool, teamCount)
  const scoring = !singlehanded && !championship && chosen.length <= 8 && chance(0.35) ? 'combined' : 'standard'

  const status: Plan['status'] = plan?.status ?? (end < today ? 'final' : start <= today ? 'in_progress' : 'scheduled')
  const type = championship ? 'conference_championship' : intersectional ? 'intersectional' : 'conference'
  // One draw either way, so choosing within the conference's region leaves the rest of the seed unchanged.
  const venue = pick(venues.filter((v) => v.region === conference.abbreviation))
  const regattaId = add('regattas', regattaColumns, [
    season.id,
    slugger(name),
    name,
    start,
    end,
    venue.id,
    boat.id,
    scoring,
    divisionCount,
    women ? 'women' : 'coed',
    type,
    status,
    status === 'final' ? `${end} 18:00:00` : null,
  ])
  regattaIds.push(regattaId)
  for (const host of faker.helpers.arrayElements(chosen, chance(0.3) ? 2 : 1)) {
    add('regatta_hosts', ['regatta_id', 'team_id'], [regattaId, host.id])
  }

  // Entries: some conference regattas let a team send a second boat set.
  const entries: { id: number; teamId: number; skill: number[] }[] = []
  for (const team of chosen) {
    const count = !championship && !intersectional && !women && chance(0.15) ? 2 : 1
    for (let n = 1; n <= count; n++) {
      const entryName = n === 1 ? team.nickname : `${team.nickname} ${n}`
      const id = add('entries', ['id', 'regatta_id', 'team_id', 'name'], [regattaId, team.id, entryName])
      entries.push({ id, teamId: team.id, skill: DIVISIONS.map(() => team.skill + normal() * 0.6 - (n - 1) * 0.8) })
    }
  }
  if (status === 'scheduled') return

  const divisions = DIVISIONS.slice(0, divisionCount) as Division[]
  const base = faker.number.int({ min: 3, max: 7 }) * 2
  const counts =
    plan?.racesPerDivision ??
    divisions.map((_, i) => (i === divisions.length - 1 && chance(0.15) ? base - 1 : base)) // sometimes a division is short a race

  // RP: pick each boat's skipper and crew up front; some crews swap halfway.
  const used = new Map<number, Set<number>>()
  const crewFor = (teamId: number, n: number, boatSailors: number[] = []) => {
    const taken = used.get(teamId) ?? new Set<number>()
    used.set(teamId, taken)
    const roster = seasonRosters.get(`${season.id}:${teamId}`)!.filter((s) => !women || s.gender === 'F')
    const free = roster.filter((s) => !taken.has(s.id))
    // Rosters are big enough in practice; fall back to reusing sailors from other boats rather than leaving one empty.
    const eligible = free.length >= n ? free : roster.filter((s) => !boatSailors.includes(s.id))
    const chosenSailors = faker.helpers.arrayElements(eligible, Math.min(n, eligible.length))
    for (const s of chosenSailors) taken.add(s.id)
    return chosenSailors.map((s) => s.id)
  }
  const boats = new Map<string, { skipper: number; crews: number[][] }>()
  for (const entry of entries) {
    for (const division of divisions) {
      const [skipper] = crewFor(entry.teamId, 1)
      const crewA = crewFor(entry.teamId, boat.crew, [skipper!])
      const crewB = boat.crew > 0 && chance(0.3) ? crewFor(entry.teamId, boat.crew, [skipper!, ...crewA]) : crewA
      boats.set(`${entry.id}:${division}`, { skipper: skipper!, crews: [crewA, crewB.length ? crewB : crewA] })
    }
  }

  const maxRaces = Math.max(...counts)
  for (let number = 1; number <= maxRaces; number++) {
    const raceIds = new Map<Division, number>()
    divisions.forEach((division, i) => {
      if (number <= counts[i]!) {
        raceIds.set(division, add('races', ['id', 'regatta_id', 'division', 'number', 'status', 'counted'], [
          regattaId, division, number, 'sailed', false,
        ]))
      }
    })
    // Boats per start: one division (standard) or all divisions together (combined).
    const starts: Division[][] = scoring === 'combined' ? [divisions.filter((d) => raceIds.has(d))] : divisions.filter((d) => raceIds.has(d)).map((d) => [d])
    for (const start of starts) {
      const boatsOnLine = start.flatMap((division) =>
        entries.map((e) => ({ entry: e, division, perf: e.skill[DIVISIONS.indexOf(division)]! + normal() * 1.1 })),
      )
      boatsOnLine.sort((a, b) => b.perf - a.perf)
      boatsOnLine.forEach((b, i) => {
        const raceId = raceIds.get(b.division)!
        let place: number | null = i + 1
        let code: string | null = null
        if (chance(0.015)) {
          code = pick(['DNF', 'OCS', 'DSQ', 'DNS', 'BFD'])
          place = null
        } else if (chance(0.006)) {
          code = pick(['BKD', 'RDG'])
        }
        add('finishes', ['race_id', 'entry_id', 'place', 'code', 'assigned_points'], [raceId, b.entry.id, place, code, null])
        const crew = boats.get(`${b.entry.id}:${b.division}`)!
        add('rp_entries', ['race_id', 'entry_id', 'sailor_id', 'role'], [raceId, b.entry.id, crew.skipper, 'skipper'])
        for (const c of crew.crews[number <= maxRaces / 2 ? 0 : 1]!) {
          add('rp_entries', ['race_id', 'entry_id', 'sailor_id', 'role'], [raceId, b.entry.id, c, 'crew'])
        }
      })
    }
  }

  for (const entry of entries) {
    if (chance(0.05)) {
      add('team_penalties', ['entry_id', 'division', 'type', 'points', 'comment'], [
        entry.id, pick(divisions), pick(['MRP', 'PFD', 'LOP']), 20, 'Seeded penalty',
      ])
    }
  }
}

for (const season of seasons) {
  const slugger = uniqueSlugger()
  // Every weekend of the season, a few regattas each weekend.
  for (let saturday = season.start; saturday <= season.end; saturday = addDays(saturday, 7)) {
    const count = faker.number.int({ min: 2, max: 4 })
    for (let i = 0; i < count; i++) createRegatta(season, slugger, saturday)
  }
  // Make sure there is something live: a regatta that started yesterday, divisions mid-way.
  if (season.start <= today && today <= season.end) {
    createRegatta(season, slugger, addDays(today, -1), { status: 'in_progress', racesPerDivision: [7, 6, 6] })
  }
}

// ---------------------------------------------------------------- write

const CORE_TABLES = [
  'rotation_sails', 'rotations', 'entry_division_results', 'entry_results', 'rp_entries', 'team_penalties', 'finishes', 'races', 'entries',
  'regatta_scorers', 'regatta_hosts', 'regattas', 'roster_entries', 'seasons', 'sailor_claims', 'team_managers', 'sailors', 'burgees', 'teams',
  'boat_classes', 'venues', 'conferences',
]
const INSERT_ORDER = [
  'conferences', 'boat_classes', 'venues', 'teams', 'burgees', 'sailors', 'seasons', 'roster_entries', 'regattas', 'regatta_hosts', 'entries',
  'races', 'finishes', 'team_penalties', 'rp_entries',
]

async function main() {
  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0')
    // Follows of the old sailors go with them; follows between accounts stay.
    await conn.query('DELETE FROM follows WHERE sailor_id IS NOT NULL')
    for (const t of CORE_TABLES) await conn.query('TRUNCATE TABLE ??', [t])
    await conn.query('SET FOREIGN_KEY_CHECKS = 1')

    await conn.beginTransaction()
    for (const name of INSERT_ORDER) {
      const t = tables[name]
      if (!t) continue
      for (let i = 0; i < t.rows.length; i += 2000) {
        await conn.query('INSERT INTO ?? (??) VALUES ?', [name, t.columns, t.rows.slice(i, i + 2000)])
      }
      console.log(`${name.padEnd(16)} ${t.rows.length}`)
    }
    // Account and sailor profiles share one slug namespace: move any account a new sailor now clashes with.
    await conn.query(`UPDATE profiles p JOIN sailors s ON s.slug = p.slug
      SET p.slug = LEFT(CONCAT(p.slug, '-', LEFT(REPLACE(p.user_id, '-', ''), 6)), 96)`)
    await conn.commit()

    for (const [i, id] of regattaIds.entries()) {
      await conn.beginTransaction()
      await recomputeRegatta(conn, id)
      await conn.commit()
      if ((i + 1) % 20 === 0) console.log(`Scored ${i + 1}/${regattaIds.length} regattas`)
    }
    console.log(`Scored ${regattaIds.length} regattas`)
    console.log(`Made up rotations for ${await fillRotations(conn)} regattas`)
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
