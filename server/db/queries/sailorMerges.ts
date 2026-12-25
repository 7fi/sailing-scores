/**
 * /admin/sailors: records that look like one person, merging them (../mergeSailors.ts) and undoing it.
 */
import type { DuplicateGroup, MergedSailor, MergeOutcome, MergePreview, SailorRecord, TeamRef } from '../../../shared/types/api'
import { atOnce, findDuplicates, type Candidate } from '../../../shared/utils/duplicates'
import { MergeError, SHARED_RACE_SQL, mergedDetails, mergeSailors, sharedRaceMessage, undoMerge, type SharedRace } from '../mergeSailors'
import { exec, query, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { booleanQuery } from './search'
import { parseTeamRef, teamRefJson } from './teamRef'

interface LoadedSailor extends Candidate {
  row: { first_name: string; last_name: string; grad_year: number | null; gender: 'M' | 'F' | 'X' | null; user_id: string | null; last_raced: string | null }
  record: SailorRecord
}

/** These sailors with every regatta they raced. */
async function loadSailors(ids: number[]): Promise<LoadedSailor[]> {
  if (!ids.length) return []
  const [sailors, raced] = await Promise.all([
    query<{
      id: number
      slug: string
      first_name: string
      last_name: string
      grad_year: number | null
      gender: 'M' | 'F' | 'X' | null
      user_id: string | null
      team_id: number | null
      team: TeamRef | string | null
    }>(
      `SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, s.gender, s.user_id, s.team_id,
              IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
         FROM sailors s LEFT JOIN teams t ON t.id = s.team_id WHERE s.id IN (?)`,
      [ids],
    ),
    query<{ sailor_id: number; regatta_id: number; team_id: number; season: string; start_date: string; end_date: string }>(
      `SELECT x.sailor_id, r.id AS regatta_id, e.team_id, se.slug AS season, r.start_date, r.end_date
         FROM (SELECT DISTINCT sailor_id, entry_id FROM rp_entries WHERE sailor_id IN (?)) x
         JOIN entries e ON e.id = x.entry_id JOIN regattas r ON r.id = e.regatta_id JOIN seasons se ON se.id = r.season_id
        ORDER BY r.start_date`,
      [ids],
    ),
  ])
  const racedBy = Map.groupBy(raced, (r) => r.sailor_id)
  return sailors.map((s) => {
    const theirs = racedBy.get(s.id) ?? []
    const facts = { id: s.id, slug: s.slug, name: `${s.first_name} ${s.last_name}`.trim(), gradYear: s.grad_year, gender: s.gender, claimed: !!s.user_id }
    return {
      ...facts,
      teamId: s.team_id,
      raced: theirs.map((r) => ({ regattaId: r.regatta_id, teamId: r.team_id, start: r.start_date, end: r.end_date })),
      row: { ...s, last_raced: theirs.at(-1)?.start_date ?? null },
      record: {
        ...facts,
        team: parseTeamRef(s.team),
        regattaCount: new Set(theirs.map((r) => r.regatta_id)).size,
        firstSeason: theirs[0]?.season ?? null,
        lastSeason: theirs.at(-1)?.season ?? null,
      },
    }
  })
}

/** Every group of records that looks like one person. */
export async function duplicateSailors(): Promise<DuplicateGroup[]> {
  const NAME = "REGEXP_REPLACE(CONCAT(first_name, last_name), '[^[:alnum:]]', '')"
  const [sameName, distinct] = await Promise.all([
    query<{ id: number }>(
      `SELECT s.id FROM (SELECT id, ${NAME} AS name FROM sailors) s
         JOIN (SELECT ${NAME} AS name FROM sailors GROUP BY name HAVING COUNT(*) > 1) d ON d.name = s.name`,
    ),
    query<{ pair: string }>("SELECT CONCAT(sailor_a, ':', sailor_b) AS pair FROM distinct_sailors"),
  ])
  const sailors = await loadSailors(sameName.map((s) => s.id))
  return findDuplicates(sailors, new Set(distinct.map((d) => d.pair))).map((g) => ({ kind: g.kind, records: g.records.map((r) => r.record) }))
}

/** Sailors matching a name, or the one with exactly this slug, for picking one to merge. */
export async function findSailorRecords(q: string, limit = 20): Promise<SailorRecord[]> {
  const words = booleanQuery(q)
  if (!words) return []
  const bySlug = await query<{ id: number }>('SELECT id FROM sailors WHERE slug = ?', [q.trim()])
  const ids = bySlug.length
    ? bySlug
    : await query<{ id: number }>(
        'SELECT id FROM sailors WHERE MATCH (first_name, last_name) AGAINST (? IN BOOLEAN MODE) ORDER BY last_name, first_name, grad_year DESC LIMIT ?',
        [words, limit],
      )
  const found = new Map((await loadSailors(ids.map((s) => s.id))).map((s) => [s.id, s.record]))
  return ids.map((s) => found.get(s.id)!)
}

/** What merging two sailors would give, and what speaks against it. */
export async function previewMerge(keepSlug: string, mergeSlug: string): Promise<MergePreview> {
  const ids = await query<{ id: number; slug: string }>('SELECT id, slug FROM sailors WHERE slug IN (?)', [[keepSlug, mergeSlug]])
  const loaded = await loadSailors(ids.map((s) => s.id))
  const keep = loaded.find((s) => s.slug === keepSlug)
  const merge = loaded.find((s) => s.slug === mergeSlug)
  if (!keep || !merge) notFound('Sailor')

  const problems: string[] = []
  const warnings: string[] = []
  if (keep === merge) problems.push('Choose two different sailors.')
  if (keep !== merge) {
    if (keep.claimed && merge.claimed) problems.push('Both are linked to accounts, and a sailor can only have one.')
    const [race] = await query<SharedRace>(SHARED_RACE_SQL, [keep.id, merge.id])
    const both = atOnce(keep, merge)
    if (race) {
      problems.push(sharedRaceMessage(race))
    } else if (both) {
      const names = await query<{ id: number; name: string }>('SELECT id, name FROM regattas WHERE id IN (?)', [both.map((r) => r.regattaId)])
      const name = (i: 0 | 1) => names.find((n) => n.id === both[i].regattaId)!.name
      warnings.push(
        both[0].regattaId === both[1].regattaId
          ? `They raced for different teams at ${name(0)}.`
          : `They were at different regattas at the same time: ${name(0)} and ${name(1)}.`,
      )
    }
    if (keep.gender && merge.gender && keep.gender !== merge.gender) warnings.push('Techscore has them as different genders.')
    if (keep.gradYear && merge.gradYear && Math.abs(keep.gradYear - merge.gradYear) > 1) warnings.push('Their class years are more than a year apart.')
  }
  const after = mergedDetails(keep.row, merge.row)
  return {
    keep: keep.record,
    merge: merge.record,
    result: { name: `${after.first_name} ${after.last_name}`.trim(), gradYear: after.grad_year },
    problems,
    warnings,
  }
}

/** Merge pairs one at a time: one that can't be merged doesn't stop the rest. */
export async function mergePairs(adminId: string, merges: { keep: number; merge: number }[]): Promise<MergeOutcome> {
  const outcome: MergeOutcome = { merged: [], failed: [] }
  for (const { keep, merge } of merges) {
    try {
      await withTransaction((conn) => mergeSailors(conn, { keep, merge, by: adminId }))
      outcome.merged.push(merge)
    } catch (err) {
      if (!(err instanceof MergeError)) console.error(`Could not merge sailor ${merge} into ${keep}:`, err)
      outcome.failed.push({ id: merge, error: err instanceof MergeError ? err.message : 'Something went wrong. Try again.' })
    }
  }
  return outcome
}

export async function undoSailorMerge(mergedId: number) {
  try {
    return await withTransaction((conn) => undoMerge(conn, mergedId))
  } catch (err) {
    if (err instanceof MergeError) fail(409, err.message)
    throw err
  }
}

/** Merges made here, latest first. */
export async function listMerges(limit = 500): Promise<MergedSailor[]> {
  const rows = await query<{
    id: number
    slug: string
    name: string
    grad_year: number | null
    team: TeamRef | string | null
    into_slug: string
    into_name: string
    into_year: number | null
    into_team: TeamRef | string | null
    merged_by: string | null
    merged_at: Date
  }>(
    `SELECT m.sailor_id AS id, m.slug, CONCAT(m.first_name, ' ', m.last_name) AS name, m.grad_year,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
            s.slug AS into_slug, CONCAT(s.first_name, ' ', s.last_name) AS into_name, s.grad_year AS into_year,
            IF(st.id IS NULL, NULL, ${teamRefJson('st')}) AS into_team, u.name AS merged_by, m.merged_at
       FROM sailor_merges m
       JOIN sailors s ON s.id = m.into_id
       LEFT JOIN teams t ON t.id = m.team_id
       LEFT JOIN teams st ON st.id = s.team_id
       LEFT JOIN \`user\` u ON u.id = m.merged_by
      ORDER BY m.merged_at DESC, m.sailor_id DESC LIMIT ?`,
    [limit],
  )
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    gradYear: r.grad_year,
    team: parseTeamRef(r.team),
    into: { slug: r.into_slug, name: r.into_name, gradYear: r.into_year, team: parseTeamRef(r.into_team) },
    mergedBy: r.merged_by,
    mergedAt: new Date(r.merged_at).toISOString(),
  }))
}

/** Say that sailors are all different people, so they aren't suggested again, or take that back. */
export async function setDistinct(adminId: string, sailorIds: number[], distinct: boolean) {
  const ids = [...new Set(sailorIds)].sort((a, b) => a - b)
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b]))
  if (!pairs.length) return
  // IGNORE also skips sailors merged since the page loaded.
  if (distinct) await exec('INSERT IGNORE INTO distinct_sailors (sailor_a, sailor_b, marked_by) VALUES ?', [pairs.map((p) => [...p, adminId])])
  else await exec('DELETE FROM distinct_sailors WHERE (sailor_a, sailor_b) IN (?)', [pairs])
}
