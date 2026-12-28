/** Regattas the schedule had first, when techscore posts them: found by name, host and dates, and made techscore's own. */
import { hostLinks } from '../import/build'
import { nextSlug } from '../../../shared/utils/slug'
import { addDays } from '../../../shared/utils/weekend'
import type { Batch } from '../statements'
import { namesOf } from './hosts'
import { compare, inWomensName, pairUp, racingOfRegatta, type Subject } from './match'
import { forgetAddresses, rememberAddress } from './join'
import { SCHEDULE_ONLY, loadRegattas, type StoredTeam } from './store'

/** A regatta as techscore lists it (ListedRegatta in the sync). */
export interface Posted {
  /** "f26/oberg" */
  key: string
  name: string
  host: string
  scoring: string
  start: string
}

/**
 * The regattas here that techscore has now posted, by techscore's key. `posted` is everything it lists, so that one it has
 * under another name isn't taken for this one; `isNew` are those not stored yet.
 */
export async function findPosted(db: Batch, posted: Posted[], isNew: (key: string) => boolean): Promise<Map<string, { id: number; name: string }>> {
  const fresh = posted.filter((p) => isNew(p.key))
  if (!fresh.length) return new Map()
  const since = addDays(fresh.map((p) => p.start).sort()[0]!, -8)
  const { regattas, teams } = await loadRegattas(db, since)
  const waiting = regattas.filter((r) => r.scheduleOnly)
  if (!waiting.length) return new Map()
  const { sure } = pairUp(waiting, posted.filter((p) => p.start >= since), (r, p) => compare(r, subjectOf(p, teams)))
  return new Map(sure.filter(({ b }) => isNew(b.key)).map(({ a, b }) => [b.key, { id: a.id, name: a.name }]))
}

function subjectOf(p: Posted, teams: StoredTeam[]): Subject {
  const links = hostLinks(p.host, (name) => {
    const t = teams.find((x) => x.schoolName.toLowerCase() === name)
    return t && (t.sourceKey ?? t.slug)
  })
  const hosts = teams.filter((t) => links.includes(t.sourceKey ?? t.slug))
  return {
    name: p.name,
    start: p.start,
    // The list only has the first day.
    end: addDays(p.start, 1),
    racing: racingOfRegatta(p.name, p.scoring === 'Team', p.scoring === 'Singlehanded'),
    women: inWomensName(p.name),
    hosts: hosts.map((t) => ({ slug: t.slug, names: namesOf(t) })),
  }
}

/**
 * Give a regatta techscore's key and address, before the rest of it is stored as for any other. It keeps its id, so everything
 * that refers to it does too, and its old address redirects. False if it's no longer the schedule's to give.
 */
export async function takeOver(db: Batch, regattaId: number, key: string): Promise<boolean> {
  const [seasonSlug, slug] = key.split('/') as [string, string]
  const [regattas, seasons, taken] = (await db.run([
    [`SELECT r.id, r.season_id, r.slug FROM regattas r WHERE r.id = ? AND ${SCHEDULE_ONLY} FOR UPDATE`, [regattaId]],
    ['SELECT id FROM seasons WHERE slug = ?', [seasonSlug]],
    [
      `SELECT r.slug FROM regattas r JOIN seasons s ON s.id = r.season_id
        WHERE s.slug = ? AND r.id <> ? AND (r.slug = ? OR r.slug LIKE ?)`,
      [seasonSlug, regattaId, slug, `${slug}-%`],
    ],
  ])) as [{ id: number; season_id: number; slug: string }[], { id: number }[], { slug: string }[]]
  const regatta = regattas[0]
  if (!regatta) return false
  const season = seasons[0]?.id ?? regatta.season_id
  const address = nextSlug(slug.slice(0, 90), taken.map((t) => t.slug.toLowerCase()))
  if (season !== regatta.season_id || address !== regatta.slug) db.later(rememberAddress(regattaId, regattaId))
  db.later(
    ['UPDATE regattas SET source_key = ?, season_id = ?, slug = ?, hidden_at = NULL WHERE id = ?', [key, season, address, regattaId]],
    ['UPDATE regatta_schedules SET owned = FALSE WHERE regatta_id = ?', [regattaId]],
    forgetAddresses([regattaId]),
  )
  return true
}
