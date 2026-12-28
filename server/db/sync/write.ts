/**
 * Store one techscore regatta in the database, inside the caller's transaction, changing only
 * what the regatta itself owns. Teams, sailors, venues, boat classes and seasons are found by
 * their techscore identity (or name) and added when new; existing ones keep any edits made on
 * this site (a venue's corrected position, a team's conference, a sailor's name). Entries and races
 * keep their ids when they're still on techscore, so a rotation saved on this site survives a re-sync.
 *
 * The database can be a quarter of a second away, so round trips are kept few: everything a regatta
 * refers to is looked up at once, new rows of a kind go in one INSERT, and writes whose result isn't
 * needed wait for the next round trip (`later`), or for the caller's last one. A regatta that adds
 * nothing new to the site takes one to read and one to write.
 */
import type mysql from 'mysql2/promise'
import { DIVISIONS } from '../../../shared/scoring'
import type { Division } from '../../../shared/scoring'
import type { Scoring } from '../../../shared/types/api'
import { seasonName } from '../../../shared/utils/format'
import { samePerson } from '../../../shared/utils/roster'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import { resultStatements } from '../recompute'
import { list, type Batch, type Statement } from '../statements'
import { NWICSA, SINGLEHANDED_SCORING, crewCount, hostLinks, regattaType, type BuiltRegatta } from '../import/build'
import { SCHOOL_CODES } from '../import/burgees'
import type { FullScores, RegattaDetails } from '../import/fullScores'
import { baseNickname, cleanName, splitName } from '../import/names'
import type { PageSailor, SailorsPage } from '../import/sailorsPage'
import { VENUE_LOCATIONS } from '../import/venueLocations'
import { nameRows, type RotationsPage } from './rotationsPage'
import { writeRotation, type RotationEntry } from './writeRotation'

type Id = { id: number }
type EntryRow = { id: number; team_id: number; name: string }
type RaceRow = { id: number; division: string; number: number }

export const insertId = (result: unknown) => (result as mysql.ResultSetHeader).insertId

/** Slugs for new rows of `table`, in the order of `texts`, that nothing has yet (nor, for sailors, merged sailors and account profiles). */
async function freeSlugs({ run }: Batch, table: 'teams' | 'venues' | 'boat_classes' | 'sailors', texts: string[], max = 88): Promise<string[]> {
  if (!texts.length) return []
  const bases = texts.map((text) => (slugify(text) || 'unnamed').slice(0, max).replace(/-+$/, ''))
  const distinct = [...new Set(bases)]
  const where = distinct.map(() => 'slug = ? OR slug LIKE ?').join(' OR ')
  const params = distinct.flatMap((base) => [base, `${base}-%`])
  const tables = table === 'sailors' ? ['sailors', 'sailor_merges', 'profiles'] : [table]
  const found = (await run(tables.map((t): Statement => [`SELECT slug FROM ?? WHERE ${where}`, [t, ...params]]))) as { slug: string }[][]
  const taken = found.flat().map((t) => t.slug.toLowerCase())
  return bases.map((base) => {
    const slug = nextSlug(base, taken)
    taken.push(slug)
    return slug
  })
}

export interface SyncedRegatta {
  key: string
  season: string
  slug: string
  details: RegattaDetails
  status: 'scheduled' | 'in_progress' | 'final'
  /** null for a regatta without scores yet: only its details are stored. */
  scores: { page: FullScores; built: BuiltRegatta; rp: SailorsPage } | null
  /** The posted rotation, or null if there is none. Left out when it hasn't changed. */
  rotation?: RotationsPage | null
}

export interface WriteResult {
  regattaId: number
  created: boolean
  /** Teams added by this write, with techscore's school code for their burgee if known. */
  newTeams: { id: number; code: string | null }[]
  newSailors: number
  /** Boats in the rotation, and rows of it that matched no entry; null if it wasn't written. */
  rotation: { boats: number; unmatched: number } | null
}

type SeasonRow = { id: number; start_date: string; end_date: string }

/** The season's id, adding it if it's new and widening it to cover the regatta. */
async function seasonId({ run, later }: Batch, season: SeasonRow | undefined, slug: string, start: string, end: string): Promise<number> {
  if (season) {
    if (start < season.start_date || end > season.end_date) {
      later(['UPDATE seasons SET start_date = LEAST(start_date, ?), end_date = GREATEST(end_date, ?) WHERE id = ?', [start, end, season.id]])
    }
    return season.id
  }
  // Fall is August–December, spring January–July, widened to cover every regatta in the season.
  const year = 2000 + Number(slug.slice(1))
  const from = slug[0] === 'f' ? `${year}-08-01` : `${year}-01-01`
  const to = slug[0] === 'f' ? `${year}-12-31` : `${year}-07-31`
  const [added] = await run([
    [
      'INSERT INTO seasons (slug, name, start_date, end_date) VALUES (?, ?, ?, ?)',
      [slug, seasonName(slug), start < from ? start : from, end > to ? end : to],
    ],
  ])
  return insertId(added)
}

async function addVenue(db: Batch, name: string): Promise<number> {
  const loc = VENUE_LOCATIONS[name]
  const [slug] = await freeSlugs(db, 'venues', [name])
  const [added] = await db.run([
    [
      'INSERT INTO venues (slug, name, address, city, state, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [slug, name, loc?.water ?? null, loc?.city ?? null, loc?.state ?? null, loc?.latitude ?? null, loc?.longitude ?? null],
    ],
  ])
  return insertId(added)
}

async function addBoatClass(db: Batch, name: string): Promise<number> {
  const [slug] = await freeSlugs(db, 'boat_classes', [name], 28)
  const [added] = await db.run([['INSERT INTO boat_classes (slug, name, crew_count) VALUES (?, ?, ?)', [slug, name, crewCount(name)]]])
  return insertId(added)
}

export type PageTeam = Pick<FullScores['entries'][number], 'teamLink' | 'school' | 'boatName' | 'burgee'>

type TeamRow = { id: number; source_key: string | null; slug: string }

/**
 * Team ids by techscore link for every team in the regatta, adding the ones this site doesn't have.
 * `found` are the teams with one of the links as their source_key, or as their slug and no source_key.
 */
export async function teamIds(db: Batch, found: TeamRow[], pageEntries: PageTeam[], newTeams: WriteResult['newTeams']): Promise<Map<string, number>> {
  const links = [...new Set(pageEntries.map((e) => e.teamLink))]
  const ids = new Map(found.flatMap((t) => (t.source_key ? [[t.source_key, t.id] as const] : [])))
  // Teams from an import made before teams had a source_key carry their link as their slug.
  const imported = found.filter((t) => !t.source_key && !ids.has(t.slug))
  db.later(...imported.map((t): Statement => ['UPDATE teams SET source_key = ? WHERE id = ?', [t.slug, t.id]]))
  for (const t of imported) ids.set(t.slug, t.id)
  const missing = links.filter((l) => !ids.has(l))
  if (!missing.length) return ids

  // A new team takes the conference its opponents here most often sail in.
  const [votes, nws] = (await db.run([
    [
      `SELECT conference_id FROM teams WHERE id IN (?) AND conference_id IS NOT NULL
        GROUP BY conference_id ORDER BY COUNT(*) DESC, conference_id LIMIT 1`,
      [list([...ids.values()])],
    ],
    ["SELECT id FROM conferences WHERE slug = 'nwicsa'"],
  ])) as [{ conference_id: number }[], Id[]]
  const slugs = await freeSlugs(db, 'teams', missing)
  const codes = new Map<string, string | null>()
  const values = missing.map((link, i) => {
    const entries = pageEntries.filter((e) => e.teamLink === link)
    const school = entries[0]!.school || link
    codes.set(link, entries.find((e) => e.burgee)?.burgee ?? SCHOOL_CODES[school] ?? null)
    return [
      slugs[i],
      link,
      school.slice(0, 128),
      (baseNickname(entries[0]!.boatName) || school).slice(0, 64),
      NWICSA.has(link) ? (nws[0]?.id ?? null) : (votes[0]?.conference_id ?? null),
    ]
  })
  const [, added] = (await db.run([
    ['INSERT INTO teams (slug, source_key, school_name, nickname, conference_id) VALUES ?', [values]],
    ['SELECT id, source_key FROM teams WHERE source_key IN (?) ORDER BY id', [missing]],
  ])) as [unknown, { id: number; source_key: string }[]]
  for (const t of added) {
    ids.set(t.source_key, t.id)
    newTeams.push({ id: t.id, code: codes.get(t.source_key) ?? null })
  }
  return ids
}

/** Host teams' links from the host text ("Brown/Salve Regina"), given the teams with those school names. */
function hostTeamLinks(host: string, named: { school_name: string; source_key: string | null; slug: string }[]): string[] {
  return hostLinks(host, (name) => {
    const t = named.find((n) => n.school_name.toLowerCase() === name)
    return t ? (t.source_key ?? t.slug) : undefined
  })
}

/** A sailor's key as stored. */
const sailorKey = (key: string) => key.slice(0, 191)

type SailorRow = { id: number; source_key: string }
type MergedRow = { sailor_id: number; into_id: number; source_key: string }

type HandMade = { id: number; team_id: number; first_name: string; last_name: string; grad_year: number | null }
type Newcomer = { key: string; name: string; gradYear: number | null; teamId: number | undefined }

/**
 * Which newcomers are sailors a team's manager added by hand before they had raced (a freshman on the roster), by
 * techscore key. The team, name and class year have to agree, and only one of each can fit.
 */
export function matchHandMade(newcomers: Newcomer[], handMade: HandMade[]): Map<string, number> {
  const fits = (n: Newcomer, s: HandMade) => s.team_id === n.teamId && samePerson(n, { name: `${s.first_name} ${s.last_name}`, gradYear: s.grad_year })
  const matches = new Map<string, number>()
  for (const n of newcomers) {
    const [one, other] = handMade.filter((s) => fits(n, s))
    if (one && !other && newcomers.filter((x) => fits(x, one)).length === 1) matches.set(n.key, one.id)
  }
  return matches
}

/** Give sailors added by hand their techscore key, so they don't get a second record at their first regatta. */
async function adoptHandMade(db: Batch, newcomers: Newcomer[]): Promise<Map<string, number>> {
  const teams = [...new Set(newcomers.flatMap((n) => n.teamId ?? []))]
  const [handMade] = (await db.run([
    ['SELECT id, team_id, first_name, last_name, grad_year FROM sailors WHERE source_key IS NULL AND team_id IN (?)', [list(teams)]],
  ])) as [HandMade[]]
  const matches = matchHandMade(newcomers, handMade)
  for (const n of newcomers) {
    const id = matches.get(n.key)
    // The rest is the team's, or their own if they've linked it to an account. Only a missing class year is filled in.
    if (id) db.later(['UPDATE sailors SET source_key = ?, grad_year = COALESCE(grad_year, ?) WHERE id = ?', [sailorKey(n.key), n.gradYear, id]])
  }
  return matches
}

/**
 * Sailor ids by stored key, adding sailors this site doesn't have yet. A record merged into another gives
 * that one's id, and is in `mergedAs` with its own (see mergeSailors.ts).
 */
async function sailorIds(db: Batch, found: SailorRow[], merged: MergedRow[], pageSailors: SailorsPage['sailors'], keys: string[], teamOf: Map<string, number>) {
  const ids = new Map(found.map((s) => [s.source_key, s.id]))
  const mergedAs = new Map<string, number>()
  for (const s of merged) {
    ids.set(s.source_key, s.into_id)
    mergedAs.set(s.source_key, s.sailor_id)
  }
  let missing = keys.filter((k) => !ids.has(sailorKey(k)))
  if (missing.length) {
    const adopted = await adoptHandMade(db, missing.map((key) => ({ key, name: pageSailors.get(key)?.name || key, gradYear: pageSailors.get(key)?.gradYear ?? null, teamId: teamOf.get(key) })))
    for (const [key, id] of adopted) ids.set(sailorKey(key), id)
    missing = missing.filter((k) => !adopted.has(k))
  }
  if (missing.length) {
    const slugs = await freeSlugs(db, 'sailors', missing.map((key) => pageSailors.get(key)?.link ?? pageSailors.get(key)?.name ?? key))
    const values = missing.map((key, i) => {
      const s = pageSailors.get(key)
      const name = splitName(s?.name || key)
      return [slugs[i], name.first.slice(0, 64), name.last.slice(0, 64), s?.gradYear ?? null, teamOf.get(key) ?? null, sailorKey(key)]
    })
    const [, added] = (await db.run([
      ['INSERT INTO sailors (slug, first_name, last_name, grad_year, team_id, source_key) VALUES ?', [values]],
      ['SELECT id, source_key FROM sailors WHERE source_key IN (?)', [missing.map(sailorKey)]],
    ])) as [unknown, SailorRow[]]
    for (const s of added) ids.set(s.source_key, s.id)
  }
  return { ids, mergedAs, added: missing.length }
}

/**
 * Make the regatta's entries and races the ones listed, keeping the ids of those it already has.
 * Gives their ids in the order listed. With no `races`, the regatta's races are left alone.
 */
export async function writeEntriesAndRaces(
  { run, later }: Batch,
  regattaId: number,
  stored: StoredRows,
  teams: Map<string, number>,
  entries: { teamLink: string; name: string }[],
  races: { division: Division; number: number }[] | null,
) {
  const entryKey = (teamId: number, name: string) => `${teamId}|${name.toLowerCase()}`
  const raceKey = (r: { division: string; number: number }) => `${r.division}${r.number}`
  let entryIds = new Map(stored.entries.map((e) => [entryKey(e.team_id, e.name), e.id]))
  let raceIds = new Map(stored.races.map((r) => [raceKey(r), r.id]))
  const wanted = entries.map((e) => ({ teamId: teams.get(e.teamLink)!, name: e.name }))
  const entryKeys = wanted.map((e) => entryKey(e.teamId, e.name))
  const raceKeys = (races ?? []).map(raceKey)

  const goneEntries = stored.entries.filter((e) => !entryKeys.includes(entryKey(e.team_id, e.name)))
  const goneRaces = races ? stored.races.filter((r) => !raceKeys.includes(raceKey(r))) : []
  const newEntries = wanted.filter((_, i) => !entryIds.has(entryKeys[i]!))
  const newRaces = (races ?? []).filter((_, i) => !raceIds.has(raceKeys[i]!))
  if (goneEntries.length) later(['DELETE FROM entries WHERE id IN (?)', [goneEntries.map((e) => e.id)]])
  if (goneRaces.length) later(['DELETE FROM races WHERE id IN (?)', [goneRaces.map((r) => r.id)]])
  if (newEntries.length) later(['INSERT INTO entries (regatta_id, team_id, name) VALUES ?', [newEntries.map((e) => [regattaId, e.teamId, e.name])]])
  if (newRaces.length) later(['INSERT INTO races (regatta_id, division, number, status) VALUES ?', [newRaces.map((r) => [regattaId, r.division, r.number, 'sailed'])]])
  if (newEntries.length || newRaces.length) {
    const [entryRows, raceRows] = (await run(entriesAndRaces(regattaId))) as [EntryRow[], RaceRow[]]
    entryIds = new Map(entryRows.map((e) => [entryKey(e.team_id, e.name), e.id]))
    raceIds = new Map(raceRows.map((r) => [raceKey(r), r.id]))
  }
  const idOf = (ids: Map<string, number>, key: string) => {
    const id = ids.get(key)
    if (!id) throw new Error(`${key} wasn't stored`)
    return id
  }
  return { entryIds: entryKeys.map((k) => idOf(entryIds, k)), raceIds: raceKeys.map((k) => idOf(raceIds, k)) }
}

const entriesAndRaces = (regattaId: number): Statement[] => [
  ['SELECT id, team_id, name FROM entries WHERE regatta_id = ?', [regattaId]],
  ['SELECT id, division, number FROM races WHERE regatta_id = ?', [regattaId]],
]

type StoredRows = { entries: EntryRow[]; races: RaceRow[] }
type Existing = { id: number; finalized_at: Date | null }

/** What this site has already of what a regatta refers to. */
export interface Found {
  season: SeasonRow | undefined
  venue: Id | undefined
  boatClass: Id | undefined
  regatta: Existing | undefined
  /** The regatta's own, or null for one to adopt from an import, whose id wasn't known yet. */
  stored: StoredRows | null
  /** Slugs in the season that are the regatta's, or its with a number. */
  slugs: string[]
  hosts: Parameters<typeof hostTeamLinks>[1]
  teams: TeamRow[]
  sailors: SailorRow[]
  mergedSailors: MergedRow[]
}

const venueName = (d: RegattaDetails) => cleanName(d.location).slice(0, 128)
const boatName = (d: RegattaDetails) => cleanName(d.boat).slice(0, 64)

/** Look up everything a regatta refers to by name or techscore key, in one round trip. */
export async function lookUp(
  { run }: Batch,
  r: Pick<SyncedRegatta, 'key' | 'season' | 'slug' | 'details'>,
  pageTeams: PageTeam[],
  sailorKeys: Iterable<string>,
): Promise<Found> {
  const links = list([...new Set(pageTeams.map((e) => e.teamLink))])
  const keys = list([...new Set(sailorKeys)].map(sailorKey))
  const [seasons, venues, boatClasses, synced, imported, slugs, hosts, teams, sailors, mergedSailors, entries, races] = (await run([
    ['SELECT id, start_date, end_date FROM seasons WHERE slug = ?', [r.season]],
    ['SELECT id FROM venues WHERE name = ? ORDER BY id LIMIT 1', [venueName(r.details)]],
    ['SELECT id FROM boat_classes WHERE name = ? ORDER BY id LIMIT 1', [boatName(r.details)]],
    ['SELECT id, finalized_at FROM regattas WHERE source_key = ?', [r.key]],
    // One from an import made before regattas had a source_key, to adopt. (Not one from the schedule: see takeOver.ts.)
    [
      `SELECT r.id, r.finalized_at FROM regattas r JOIN seasons s ON s.id = r.season_id
        WHERE s.slug = ? AND r.slug = ? AND r.source_key IS NULL AND r.created_by IS NULL
          AND NOT EXISTS(SELECT 1 FROM regatta_schedules x WHERE x.regatta_id = r.id)`,
      [r.season, r.slug],
    ],
    [
      'SELECT r.slug FROM regattas r JOIN seasons s ON s.id = r.season_id WHERE s.slug = ? AND (r.slug = ? OR r.slug LIKE ?)',
      [r.season, r.slug, `${r.slug}-%`],
    ],
    ['SELECT school_name, source_key, slug FROM teams WHERE school_name IN (?)', [list(r.details.host.split('/').map((p) => p.trim()).filter(Boolean))]],
    ['SELECT id, source_key, slug FROM teams WHERE source_key IN (?) OR (source_key IS NULL AND slug IN (?))', [links, links]],
    ['SELECT id, source_key FROM sailors WHERE source_key IN (?)', [keys]],
    ['SELECT sailor_id, into_id, source_key FROM sailor_merges WHERE source_key IN (?)', [keys]],
    ['SELECT e.id, e.team_id, e.name FROM entries e JOIN regattas r ON r.id = e.regatta_id WHERE r.source_key = ?', [r.key]],
    ['SELECT x.id, x.division, x.number FROM races x JOIN regattas r ON r.id = x.regatta_id WHERE r.source_key = ?', [r.key]],
  ])) as [SeasonRow[], Id[], Id[], Existing[], Existing[], { slug: string }[], Found['hosts'], TeamRow[], SailorRow[], MergedRow[], EntryRow[], RaceRow[]]
  return {
    season: seasons[0],
    venue: venues[0],
    boatClass: boatClasses[0],
    regatta: synced[0] ?? imported[0],
    stored: !synced[0] && imported[0] ? null : { entries, races },
    slugs: slugs.map((s) => s.slug.toLowerCase()),
    hosts,
    teams,
    sailors,
    mergedSailors,
  }
}

/** A regatta's row and hosts: the details every kind of regatta has. Adds its season, venue and boat class if they're new. */
export async function writeDetails(
  db: Batch,
  r: Pick<SyncedRegatta, 'key' | 'season' | 'slug' | 'details' | 'status'>,
  found: Found,
  format: { scoring: Scoring; division_count?: number; count_all_races?: boolean; singlehanded: boolean },
): Promise<{ regattaId: number; created: boolean; season: number; stored: StoredRows }> {
  const d = r.details
  const start = d.start!
  const end = d.end ?? start
  const [venue, boat] = [venueName(d), boatName(d)]
  const season = await seasonId(db, found.season, r.season, start, end)
  const fields = {
    name: (cleanName(d.name) || r.slug).slice(0, 160),
    start_date: start,
    end_date: end,
    venue_id: venue ? (found.venue?.id ?? (await addVenue(db, venue))) : null,
    boat_class_id: boat ? (found.boatClass?.id ?? (await addBoatClass(db, boat))) : null,
    participant: /\bwomen/i.test(d.name) ? 'women' : 'coed',
    type: regattaType(d.type),
    status: r.status,
    ...format,
  }

  const existing = found.regatta
  const finalizedAt = r.status === 'final' ? (existing?.finalized_at ?? `${end} 23:00:00`) : null
  let regattaId: number
  if (existing) {
    regattaId = existing.id
    db.later(['UPDATE regattas SET ?, season_id = ?, source_key = ?, finalized_at = ? WHERE id = ?', [fields, season, r.key, finalizedAt, regattaId]])
  } else {
    const [added] = await db.run([
      [
        'INSERT INTO regattas SET ?, season_id = ?, slug = ?, source_key = ?, finalized_at = ?',
        [fields, season, nextSlug(r.slug.slice(0, 90), found.slugs), r.key, finalizedAt],
      ],
    ])
    regattaId = insertId(added)
  }

  const hosts = list(hostTeamLinks(d.host, found.hosts))
  db.later(
    ['DELETE FROM regatta_hosts WHERE regatta_id = ?', [regattaId]],
    [
      `INSERT IGNORE INTO regatta_hosts (regatta_id, team_id)
       SELECT ?, id FROM teams WHERE source_key IN (?) OR (source_key IS NULL AND slug IN (?))`,
      [regattaId, hosts, hosts],
    ],
  )
  let stored = found.stored
  if (!stored) {
    const [entries, races] = (await db.run(entriesAndRaces(regattaId))) as [EntryRow[], RaceRow[]]
    stored = { entries, races }
  }
  return { regattaId, created: !existing, season, stored }
}

/** One sailor in one race. */
export interface CrewLine {
  raceId: number
  entryId: number
  teamId: number
  sailorKey: string
  role: 'skipper' | 'crew'
}

/**
 * Replace the record of participation, adding sailors this site doesn't have, and bring their season's
 * rosters and current teams up to date. Returns how many sailors were added, and their ids by stored key.
 */
export async function writeCrews(
  db: Batch,
  regattaId: number,
  season: number,
  found: Found,
  lines: CrewLine[],
  pageSailors: SailorsPage['sailors'],
): Promise<{ added: number; ids: Map<string, number> }> {
  db.later(['DELETE rp FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id WHERE e.regatta_id = ?', [regattaId]])
  if (!lines.length) return { added: 0, ids: new Map() }
  const keys = [...new Set(lines.map((x) => x.sailorKey))]
  const teamOf = new Map(lines.map((x) => [x.sailorKey, x.teamId]))
  const sailors = await sailorIds(db, found.sailors, found.mergedSailors, pageSailors, keys, teamOf)
  // One boat per race: two records of a merged sailor could both be down for the same one.
  const boats = new Map<string, unknown[]>()
  const roster = new Map<string, unknown[]>()
  for (const x of lines) {
    const key = sailorKey(x.sailorKey)
    const sailor = sailors.ids.get(key)
    const k = `${x.raceId}:${sailor}`
    if (!boats.has(k)) boats.set(k, [x.raceId, x.entryId, sailor, x.role, sailors.mergedAs.get(key) ?? null])
    roster.set(`${x.teamId}:${sailor}`, [x.teamId, season, sailor])
  }
  db.later(
    ['INSERT INTO rp_entries (race_id, entry_id, sailor_id, role, recorded_as) VALUES ?', [[...boats.values()]]],
    ['INSERT IGNORE INTO roster_entries (team_id, season_id, sailor_id) VALUES ?', [[...roster.values()]]],
    // A sailor's team is the one they sailed for most recently.
    [
      `UPDATE sailors s JOIN (
         SELECT sailor_id, team_id FROM (
           SELECT rp.sailor_id, e.team_id,
                  ROW_NUMBER() OVER (PARTITION BY rp.sailor_id ORDER BY g.start_date DESC, g.id DESC) AS n
             FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas g ON g.id = e.regatta_id
            WHERE rp.sailor_id IN (?)
         ) ranked WHERE n = 1
       ) latest ON latest.sailor_id = s.id
       SET s.team_id = latest.team_id`,
      [[...new Set(keys.map((k) => sailors.ids.get(sailorKey(k))))]],
    ],
  )
  return sailors
}

/** Say whose each boat is, in a singlehanded regatta. */
function writeEntrySailors({ later }: Batch, boats: { entryId: number; sailorKey: string | null }[], ids: Map<string, number>) {
  if (!boats.length) return
  const values = boats.flatMap((b) => [b.entryId, b.sailorKey ? (ids.get(sailorKey(b.sailorKey)) ?? null) : null])
  later([
    `UPDATE entries SET sailor_id = CASE id ${boats.map(() => 'WHEN ? THEN ?').join(' ')} END WHERE id IN (?)`,
    [...values, boats.map((b) => b.entryId)],
  ])
}

/** Store a fleet racing regatta. Team racing has writeTeamRegatta. Leaves its last writes waiting in `db`. */
export async function writeRegatta(db: Batch, r: SyncedRegatta): Promise<WriteResult> {
  const newTeams: WriteResult['newTeams'] = []
  const built = r.scores?.built
  // Without scores, the rotation is the first list of who's sailing: it goes up before racing starts.
  const boats = r.scores || !r.rotation ? [] : [...new Map(nameRows(r.rotation).map((e) => [`${e.teamLink}|${e.name.toLowerCase()}`, e])).values()]
  const pageTeams: PageTeam[] = r.scores?.page.entries ?? boats
  const singlehanded = r.details.scoring === SINGLEHANDED_SCORING
  const format = (built ? built.combined : r.details.scoring === 'Combined') ? 'combined' : 'standard'
  // Without scores, the division count comes from the scoring ("3 Divisions"); for combined ones, from the rotation if it's up.
  const divisionCount = singlehanded ? 1 : Math.min(4, built?.divisionCount ?? (Number(/^(\d)/.exec(r.details.scoring)?.[1]) || r.rotation?.divisions.length || 0))

  const entered: (PageSailor & { key: string })[] = singlehanded && !built ? boats.flatMap((b) => b.sailor ?? []) : []
  const found = await lookUp(db, r, pageTeams, [...(built?.rp ?? []).map((x) => x.sailorKey), ...entered.map((s) => s.key)])
  const { regattaId, created, season, stored } = await writeDetails(db, r, found, {
    scoring: format,
    singlehanded,
    ...(divisionCount ? { division_count: divisionCount } : {}),
    ...(built ? { count_all_races: built.countAllRaces } : {}),
  })
  // Left from when techscore had it as team racing.
  db.later(['DELETE FROM team_rounds WHERE regatta_id = ?', [regattaId]])

  const divisions = DIVISIONS.slice(0, divisionCount)
  const postRotation = async (entries?: RotationEntry[]) => (r.rotation === undefined ? null : writeRotation(db, regattaId, r.rotation, entries))
  if (!r.scores || !built) {
    let entries: RotationEntry[] | undefined
    if (r.rotation && !stored.races.length) {
      const teams = await teamIds(db, found.teams, boats, newTeams)
      const { entryIds } = await writeEntriesAndRaces(db, regattaId, stored, teams, boats, null)
      entries = boats.map((b, i) => ({ id: entryIds[i]!, name: b.name, link: b.teamLink, sailorKey: b.sailor?.key }))
      if (entered.length) {
        const keys = [...new Set(entered.map((s) => s.key))]
        const teamOf = new Map(boats.flatMap((b) => (b.sailor ? [[b.sailor.key, teams.get(b.teamLink)!] as const] : [])))
        const sailors = await sailorIds(db, found.sailors, found.mergedSailors, new Map(entered.map((s) => [s.key, s])), keys, teamOf)
        writeEntrySailors(db, boats.map((b, i) => ({ entryId: entryIds[i]!, sailorKey: b.sailor?.key ?? null })), sailors.ids)
      }
      db.later(...resultStatements(regattaId, { format, divisions, entryIds: entryIds.toSorted((a, b) => a - b), races: [], finishes: [], penalties: [] }))
    }
    return { regattaId, created, newTeams, newSailors: 0, rotation: await postRotation(entries) }
  }

  // ---------------------------------------------------------- entries and races, keeping ids
  const teams = await teamIds(db, found.teams, pageTeams, newTeams)
  const { entryIds, raceIds } = await writeEntriesAndRaces(db, regattaId, stored, teams, built.entries, built.races)

  // ---------------------------------------------------------- finishes, penalties, RP: replaced
  db.later(
    ["UPDATE races SET status = 'sailed' WHERE regatta_id = ? AND status <> 'sailed'", [regattaId]],
    ['DELETE f FROM finishes f JOIN races x ON x.id = f.race_id WHERE x.regatta_id = ?', [regattaId]],
    ['DELETE p FROM team_penalties p JOIN entries e ON e.id = p.entry_id WHERE e.regatta_id = ?', [regattaId]],
  )
  if (built.finishes.length) {
    db.later([
      'INSERT INTO finishes (race_id, entry_id, place, code, assigned_points) VALUES ?',
      [built.finishes.map((f) => [raceIds[f.race], entryIds[f.entry], f.place, f.code, f.assignedPoints])],
    ])
  }
  if (built.penalties.length) {
    db.later([
      'INSERT INTO team_penalties (entry_id, division, type, points, comment) VALUES ?',
      [built.penalties.map((p) => [entryIds[p.entry], p.division, p.type, p.points, p.comment])],
    ])
  }
  const { added: newSailors, ids: sailorIdOf } = await writeCrews(
    db,
    regattaId,
    season,
    found,
    built.rp.map((x) => ({
      raceId: raceIds[x.race]!,
      entryId: entryIds[x.entry]!,
      teamId: teams.get(built.entries[x.entry]!.teamLink)!,
      sailorKey: x.sailorKey,
      role: x.role,
    })),
    new Map([...r.scores.page.entries.flatMap((e) => (e.sailor ? [[e.sailor.key, e.sailor] as const] : [])), ...r.scores.rp.sailors]),
  )
  if (singlehanded) writeEntrySailors(db, built.entries.map((e, i) => ({ entryId: entryIds[i]!, sailorKey: e.sailorKey })), sailorIdOf)
  // Scored from what was just stored, rather than reading it back.
  db.later(
    ...resultStatements(regattaId, {
      format,
      divisions,
      entryIds: entryIds.toSorted((a, b) => a - b),
      races: built.races.map((x, i) => ({ id: raceIds[i]!, division: x.division, number: x.number, status: 'sailed' })),
      finishes: built.finishes.map((f) => ({ raceId: raceIds[f.race]!, entryId: entryIds[f.entry]!, place: f.place, code: f.code, assignedPoints: f.assignedPoints })),
      penalties: built.penalties.map((p) => ({ entryId: entryIds[p.entry]!, division: p.division, points: p.points })),
      countAllRaces: built.countAllRaces,
    }),
  )
  const rotation = await postRotation(built.entries.map((e, i) => ({ id: entryIds[i]!, name: e.name, link: e.teamLink, sailorKey: e.sailorKey })))
  return { regattaId, created, newTeams, newSailors, rotation }
}
