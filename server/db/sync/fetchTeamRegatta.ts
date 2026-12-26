/**
 * Fetch one team racing regatta from techscore. Its races, ranking, sailors and rotation
 * are on pages of their own (see teamPages.ts), and all of them are read again when any has changed.
 */
import { parseDetails } from '../import/fullScores'
import type { Change, Job } from './job'
import { TEAM_SCORING } from './teamPages'
import { buildTeamRegatta } from './teamRegatta'
import { getPage, regattaStatus, type Page, type Validators } from './techscore'
import { writeTeamRegatta } from './writeTeamRegatta'

/** The regatta's pages by the name their validators are saved under. */
const PAGES = { details: '', 'full-scores': 'full-scores/', all: 'all/', sailors: 'sailors/', rotations: 'rotations/' } as const
type PageName = keyof typeof PAGES

export async function fetchTeamRegatta(job: Job): Promise<Change> {
  const { key, prior } = job
  const [season, slug] = key.split('/') as [string, string]
  const saved = prior?.pages ?? {}
  // A regatta not stored yet, requested, or whose status changed is fetched in full, whatever the validators say.
  const old = !prior?.synced_at || job.why === 'requested' || job.why === 'status' ? {} : saved
  const names = Object.keys(PAGES) as PageName[]
  const fetchPage = (name: PageName, validators?: Validators) => getPage(`${key}/${PAGES[name]}`, validators)

  const found = {} as Record<PageName, Page>
  await Promise.all(names.map(async (name) => (found[name] = await fetchPage(name, old[name]))))
  if (found.details.status === 'missing') return { what: 'skipped', note: 'not on techscore', pages: saved }
  const same = (name: PageName) => found[name].status === 'unchanged' || (found[name].status === 'missing' && !saved[name])
  if (prior?.synced_at && old === saved && names.every(same)) return { what: 'unchanged', pages: { ...saved } }
  await Promise.all(names.map(async (name) => found[name].status === 'unchanged' && (found[name] = await fetchPage(name))))

  const pages: Record<string, Validators> = {}
  // The notice board is looked at after this.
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
  if (!details) return { what: 'skipped', note: 'no details on the page', pages }
  if (details.scoring !== TEAM_SCORING) return { what: 'skipped', note: `not team racing (${details.scoring})`, pages }
  const built = buildTeamRegatta({
    main: html('details'),
    fullScores: html('full-scores'),
    all: html('all'),
    sailors: html('sailors'),
    rotations: html('rotations'),
  })
  const sailed = built.races.filter((r) => r.result).length
  const end = details.end ?? details.start!
  if (!sailed && end < job.today) return { what: 'skipped', note: 'no scores', pages }
  const status = sailed ? regattaStatus(job.listed?.status ?? null, end, job.today) : 'scheduled'

  const notes = [
    built.recordsOff && `${built.recordsOff} records differ from the races listed`,
    built.rpUnmatched && `${built.rpUnmatched} names on the sailors page not found`,
  ].filter(Boolean)
  const summary =
    (sailed ? `${built.entries.length} teams, ${sailed} team races${sailed < built.races.length ? ` of ${built.races.length}` : ''}, ${built.rp.length} RP lines` : 'no scores yet') +
    (!sailed && built.races.length ? `, ${built.races.length} team races to sail` : '') +
    (notes.length ? ` (${notes.join('; ')})` : '')
  return { what: 'regatta', status, summary, write: (db) => writeTeamRegatta(db, { key, season, slug, details, status, built }), pages }
}
