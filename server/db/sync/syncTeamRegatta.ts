/**
 * Bring one team racing regatta up to date with techscore. Its races, ranking, sailors and rotation
 * are on pages of their own (see teamPages.ts), and all of them are read again when any has changed.
 */
import { parseDetails } from '../import/fullScores'
import { record, store, type Job, type Outcome } from './job'
import { TEAM_SCORING } from './teamPages'
import { buildTeamRegatta } from './teamRegatta'
import { getPage, regattaStatus, type Page, type Validators } from './techscore'
import { writeTeamRegatta } from './writeTeamRegatta'

/** The regatta's pages by the name their validators are saved under. */
const PAGES = { details: '', 'full-scores': 'full-scores/', all: 'all/', sailors: 'sailors/', rotations: 'rotations/' } as const
type PageName = keyof typeof PAGES

export async function syncTeamRegatta(job: Job): Promise<Outcome> {
  const { key, prior } = job
  const [season, slug] = key.split('/') as [string, string]
  const saved = prior?.pages ?? {}
  // A regatta not stored yet, requested, or whose status changed is fetched in full, whatever the validators say.
  const old = !prior?.synced_at || job.why === 'requested' || job.why === 'status' ? {} : saved
  const names = Object.keys(PAGES) as PageName[]
  const fetchPage = (name: PageName, validators?: Validators) => getPage(`${key}/${PAGES[name]}`, validators)

  const found = {} as Record<PageName, Page>
  for (const name of names) found[name] = await fetchPage(name, old[name])
  if (found.details.status === 'missing') return record(job, saved, 'skipped', 'not on techscore', false)
  const same = (name: PageName) => found[name].status === 'unchanged' || (found[name].status === 'missing' && !saved[name])
  if (prior?.synced_at && old === saved && names.every(same)) return record(job, saved, 'unchanged', null, false)
  for (const name of names) if (found[name].status === 'unchanged') found[name] = await fetchPage(name)

  const pages: Record<string, Validators> = {}
  // The notice board's are kept by syncNotices.
  if (saved.notices) pages.notices = saved.notices
  for (const name of names) {
    const page = found[name]
    if (page.status === 'changed') pages[name] = page.validators
  }
  const html = (name: PageName) => {
    const page = found[name]
    return page.status === 'changed' ? page.html : null
  }

  const details = parseDetails(html('details') ?? '')
  if (!details) return record(job, pages, 'skipped', 'no details on the page', false)
  if (details.scoring !== TEAM_SCORING) return record(job, pages, 'skipped', `not team racing (${details.scoring})`, false)
  const built = buildTeamRegatta({
    main: html('details'),
    fullScores: html('full-scores'),
    all: html('all'),
    sailors: html('sailors'),
    rotations: html('rotations'),
  })
  const sailed = built.races.filter((r) => r.result).length
  const end = details.end ?? details.start!
  if (!sailed && end < job.today) return record(job, pages, 'skipped', 'no scores', false)
  const status = sailed ? regattaStatus(job.listed?.status ?? null, end, job.today) : 'scheduled'

  const notes = [
    built.recordsOff && `${built.recordsOff} records differ from the races listed`,
    built.rpUnmatched && `${built.rpUnmatched} names on the sailors page not found`,
  ].filter(Boolean)
  const summary =
    (sailed ? `${built.entries.length} teams, ${sailed} team races${sailed < built.races.length ? ` of ${built.races.length}` : ''}, ${built.rp.length} RP lines` : 'no scores yet') +
    (!sailed && built.races.length ? `, ${built.races.length} team races to sail` : '') +
    (notes.length ? ` (${notes.join('; ')})` : '')
  return store(job, pages, status, summary, () => writeTeamRegatta(job.conn, { key, season, slug, details, status, built }))
}
