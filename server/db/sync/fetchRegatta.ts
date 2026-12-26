/**
 * The reading half of the sync: fetch and score one regatta's pages, without touching the database,
 * so many regattas can be fetched at once while they're stored one at a time.
 */
import { FLEET_SCORINGS, buildRegatta } from '../import/build'
import { parseDetails, parseFullScores } from '../import/fullScores'
import { parseSailorsPage } from '../import/sailorsPage'
import { fetchTeamRegatta } from './fetchTeamRegatta'
import type { Change, Fetched, Job } from './job'
import { fetchNotices } from './notices'
import { parseRotationsPage, type RotationsPage } from './rotationsPage'
import { TEAM_SCORING } from './teamPages'
import { getPage, regattaStatus, type Page, type Validators } from './techscore'
import { writeRegatta, type SyncedRegatta } from './write'

export async function fetchRegatta(job: Job): Promise<Fetched> {
  const scoring = job.listed?.scoring ?? (await postedScoring(job.key))
  const change = await (scoring === TEAM_SCORING ? fetchTeamRegatta(job) : fetchFleetRegatta(job))
  if (change.what === 'skipped' || (change.what !== 'regatta' && !job.stored)) return { ...change, notices: null }
  const { pages } = change
  try {
    const notices = await fetchNotices(job.key, job.stored?.notices ?? [], {
      validators: job.why === 'requested' ? undefined : job.prior?.pages?.notices,
      recheck: job.why === 'requested' || job.why === 'all',
    })
    if (notices.validators) pages.notices = notices.validators
    else if (notices.missing) delete pages.notices
    return { ...change, notices: notices.changed ? notices : null }
  } catch (err) {
    return { ...change, notices: null, noticesError: err }
  }
}

/** A regatta's scoring by its own page, for one asked for that isn't in a list read on this run. */
async function postedScoring(key: string): Promise<string | null> {
  const page = await getPage(`${key}/`)
  return page.status === 'changed' ? (parseDetails(page.html)?.scoring ?? null) : null
}

/** Fetch what changed of a fleet racing regatta's scores, RP and rotation. */
async function fetchFleetRegatta({ key, listed, why, prior, stored, today }: Job): Promise<Change> {
  const pages: Record<string, Validators> = { ...(prior?.pages ?? {}) }
  const unchanged: Change = { what: 'unchanged', pages }
  const skipped = (note: string): Change => ({ what: 'skipped', note, pages })
  const [season, slug] = key.split('/') as [string, string]
  // A requested regatta or a changed status is fetched in full, whatever the validators say.
  const old = why === 'requested' || why === 'status' ? {} : (prior?.pages ?? {})
  const keep = (name: string, page: Page) => {
    if (page.status === 'changed') pages[name] = page.validators
  }

  /** The posted rotation, or null if there's none; undefined if it's as it was last time. */
  const rotationPage = async (validators?: Validators): Promise<RotationsPage | null | undefined> => {
    const page = await getPage(`${key}/rotations/`, validators)
    if (page.status === 'unchanged') return undefined
    if (page.status === 'missing') {
      const had = !!pages.rotations
      delete pages.rotations
      return had || !validators ? null : undefined
    }
    keep('rotations', page)
    return parseRotationsPage(page.html)
  }

  // ---------------------------------------------------------- scores and RP
  let scores = await getPage(`${key}/full-scores/`, old['full-scores'])
  let sailors: Page | null = null
  if (scores.status === 'unchanged') {
    sailors = await getPage(`${key}/sailors/`, old.sailors)
    if (sailors.status === 'unchanged') {
      const rotation = await rotationPage(old.rotations ?? {})
      return rotation === undefined || !stored ? unchanged : { what: 'rotation', rotation, pages }
    }
    scores = await getPage(`${key}/full-scores/`)
  }
  const page = scores.status === 'changed' ? parseFullScores(scores.html) : null

  if (!page || !page.entries.length || !page.start) {
    // No scores yet: store the details of a regatta still to come, so it shows on the schedule.
    let main = await getPage(`${key}/`, old.details)
    if (main.status === 'missing') return skipped('not on techscore')
    const rotation = await rotationPage(old.rotations ?? {})
    if (main.status === 'unchanged') {
      if (rotation === undefined) return unchanged
      main = await getPage(`${key}/`)
      if (main.status !== 'changed') return skipped('not on techscore')
    }
    keep('details', main)
    const details = parseDetails(main.html)
    if (!details) return skipped('no details on the page')
    if ((details.end ?? details.start!) < today) return skipped('no scores')
    if (!FLEET_SCORINGS.has(details.scoring)) return skipped(`not fleet racing (${details.scoring})`)
    return toStore({ key, season, slug, details, status: 'scheduled', scores: null, rotation }, pages)
  }

  keep('full-scores', scores)
  if (!FLEET_SCORINGS.has(page.scoring)) return skipped(`not fleet racing (${page.scoring})`)
  if (!sailors || sailors.status !== 'changed') sailors = await getPage(`${key}/sailors/`)
  keep('sailors', sailors)
  const schools = new Map(page.entries.map((e) => [e.teamLink, e.school]))
  const rp = parseSailorsPage(sailors.status === 'changed' ? sailors.html : '', (link) => schools.get(link))
  const built = buildRegatta(page, slug, rp.lines)
  const status = regattaStatus(listed?.status ?? null, page.end ?? page.start, today)
  return toStore({ key, season, slug, details: page, status, scores: { page, built, rp }, rotation: await rotationPage() }, pages)
}

function toStore(r: SyncedRegatta, pages: Record<string, Validators>): Change {
  const b = r.scores?.built
  const scores = b
    ? `${b.entries.length} entries, ${b.races.length} races, ${b.rp.length} RP lines` +
      (b.comparison.every((c) => c.samePlace && c.sameTotal) ? '' : ' (standings differ from techscore)') +
      (b.unknownCodes.length ? ` (scored as DSQ: ${[...new Set(b.unknownCodes)].join(', ')})` : '')
    : 'no scores yet'
  const boats = r.rotation ? `, rotation for ${r.rotation.rows.length} boats` : ''
  return { what: 'regatta', status: r.status, summary: scores + boats, write: (conn) => writeRegatta(conn, r), pages }
}
