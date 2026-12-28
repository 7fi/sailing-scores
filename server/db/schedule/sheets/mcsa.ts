/**
 * MCSA's schedule: nine rows for each event, under a row of column names. The names and phone numbers of hosts are in there
 * too, in a column that isn't read.
 */
import type { ListedEvent } from '../event'
import { numberBoats, readTeams, toEvent } from '../interpret'
import { parseDates, squash, type TabYear } from '../text'

export function readMcsa(rows: string[][], tab: string, year: TabYear): ListedEvent[] {
  const starts = rows.flatMap((r, i) => (squash(r[0]) === 'Weekend' && /^event/i.test(squash(r[1])) ? [i] : []))
  if (!starts.length) throw new Error('no blocks of events')
  return starts.flatMap((start, n) => {
    const head = rows[start]!.map(squash)
    const block = rows.slice(start + 1, starts[n + 1] ?? rows.length)
    const col = (pattern: RegExp) => head.findIndex((c) => pattern.test(c))
    const first = block[0] ?? []
    // The second row of column names, for the date, level and format.
    const under = block.findIndex((r) => r.some((c) => squash(c) === 'DATE'))
    if (under < 0) return []
    const detail = (name: string) => block[under + 1]?.[block[under]!.map(squash).indexOf(name)] ?? ''
    const dates = parseDates(detail('DATE'), year)
    if (!dates) return []

    const berths = col(/^berths$/i)
    const pairs = [berths, berths + 2].flatMap((c) => block.map((r) => ({ berth: squash(r[c]), team: squash(r[c + 1]) }))).filter((p) => /^berth/i.test(p.berth))
    // The singlehanded championships have a second list, for women, where the others have who's waiting.
    const waiting = col(/^waitlist/i)
    const lists = block.some((r) => /^berth|^ilca/i.test(squash(r[waiting])))
    const under9 = (c: number) => (c < 0 || lists ? '' : block.slice(0, 9).map((r) => r[c] ?? '').join(','))
    return toEvent({
      source: 'mcsa',
      tab,
      year,
      // "Open Team Race Qualifier" is only clear on MCSA's own sheet.
      name: (first[col(/^event/i)] ?? '').replace(/^(?=(?:open|women'?s) (?:team|fleet) race qualifier)/i, 'MCSA '),
      dates: detail('DATE'),
      type: first[col(/^type/i)],
      format: detail('FORMAT').replace(/\bopen fleet\b(?! rac)/i, 'Open Fleet Race').replace(/\bteam\b(?! rac)/i, 'Team Race').replace(/\bwomens\b/i, "Women's"),
      grade: detail('RANKING'),
      deadline: first[col(/^drop deadline/i)],
      host: undefined,
      notes: [(first[col(/^location/i)] ?? '').replace(/\s*\|\s*/g, ', ')],
      teams: numberBoats([
        ...readTeams(pairs.map((p) => p.team).join(','), 'scheduled', 'MCSA', dates.end),
        ...readTeams(under9(waiting), 'alternate', 'MCSA', dates.end),
        ...[/^late drop/i, /^no show/i].flatMap((c) => readTeams(under9(col(c)), 'dropped', 'MCSA', dates.end)),
      ]),
      berths: pairs.length ? [{ conference: 'MCSA', berths: pairs.length }] : [],
    }) ?? []
  })
}
