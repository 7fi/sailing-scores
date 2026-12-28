/**
 * The reading half of the sync: fetch and score one regatta's pages, without touching the database,
 * so many regattas can be fetched at once while they're stored one at a time.
 */
import { FLEET_SCORINGS, buildRegatta, nameSinglehanded } from '../import/build'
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
  const noticeBoard = () =>
    fetchNotices(job.key, job.stored?.notices ?? [], {
      validators: job.why === 'requested' ? undefined : job.prior?.pages?.notices,
      recheck: job.why === 'requested' || job.why === 'all',
    }).catch((error: unknown) => ({ error }))
  // One not stored yet may turn out not to be worth storing, so its notice board waits for that.
  const early = job.stored && noticeBoard()
  const scoring = job.listed?.scoring ?? (await postedScoring(job.key))
  const change = await (scoring === TEAM_SCORING ? fetchTeamRegatta(job) : fetchFleetRegatta(job))
  if (change.what === 'skipped' || (change.what !== 'regatta' && !job.stored)) return { ...change, notices: null }
  const notices = await (early ?? noticeBoard())
  if ('error' in notices) return { ...change, notices: null, noticesError: notices.error }
  const { pages } = change
  if (notices.validators) pages.notices = notices.validators
  else if (notices.missing) delete pages.notices
  return { ...change, notices: notices.changed ? notices : null }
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

  const get = (name: string, validators?: Validators) => getPage(`${key}/${name && `${name}/`}`, validators)
  /** What a look at the rotation found: the rotation, null if it was taken down, undefined if it's as it was last time. */
  const readRotation = (page: Page): RotationsPage | null | undefined => {
    if (page.status === 'unchanged') return undefined
    if (page.status === 'missing') {
      const had = !!pages.rotations
      delete pages.rotations
      return had ? null : undefined
    }
    keep('rotations', page)
    return parseRotationsPage(page.html)
  }

  // ---------------------------------------------------------- scores and RP
  // The pages it had last time are fetched together. Without scores then, there's unlikely to be a sailors page now.
  let [scores, sailors, main, posted] = await Promise.all([
    get('full-scores', old['full-scores']),
    old['full-scores'] ? get('sailors', old.sailors) : null,
    old.details && !old['full-scores'] ? get('', old.details) : null,
    get('rotations', old.rotations),
  ])
  if (scores.status === 'unchanged') {
    if (sailors?.status === 'unchanged') {
      const rotation = readRotation(posted)
      return rotation === undefined || !stored ? unchanged : { what: 'rotation', rotation, pages }
    }
    scores = await get('full-scores')
  }
  const page = scores.status === 'changed' ? parseFullScores(scores.html) : null

  if (!page || !page.entries.length || !page.start) {
    // No scores yet: store the details of a regatta still to come, so it shows on the schedule.
    main ??= await get('', old.details)
    if (main.status === 'missing') return skipped('not on techscore')
    const rotation = readRotation(posted)
    if (main.status === 'unchanged') {
      if (rotation === undefined) return unchanged
      main = await get('')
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
  // Entries can change with the scores, and the rotation is matched to them, so it's stored again too.
  ;[sailors, posted] = await Promise.all([
    sailors?.status === 'changed' ? sailors : get('sailors'),
    posted.status === 'unchanged' ? get('rotations') : posted,
  ])
  keep('sailors', sailors)
  const schools = new Map(page.entries.map((e) => [e.teamLink, e.school]))
  const rp = parseSailorsPage(sailors.status === 'changed' ? sailors.html : '', (link) => schools.get(link))
  const named = nameSinglehanded(page, rp.lines)
  const built = buildRegatta(named, slug, rp.lines)
  const status = regattaStatus(listed?.status ?? null, page.end ?? page.start, today)
  return toStore({ key, season, slug, details: page, status, scores: { page: named, built, rp }, rotation: readRotation(posted) ?? null }, pages)
}

function toStore(r: SyncedRegatta, pages: Record<string, Validators>): Change {
  const b = r.scores?.built
  const scores = b
    ? `${b.entries.length} entries, ${b.races.length} races, ${b.rp.length} RP lines` +
      (b.comparison.every((c) => c.samePlace && c.sameTotal) ? '' : ' (standings differ from techscore)') +
      (b.unknownCodes.length ? ` (scored as DSQ: ${[...new Set(b.unknownCodes)].join(', ')})` : '')
    : 'no scores yet'
  const boats = r.rotation ? `, rotation for ${r.rotation.rows.length} boats` : ''
  return { what: 'regatta', status: r.status, summary: scores + boats, write: (db) => writeRegatta(db, r), pages }
}
