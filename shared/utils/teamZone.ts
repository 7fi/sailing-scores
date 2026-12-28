/**
 * The time zone a team is in. Its hub says times as people there do, without a zone, and techscore has no address for
 * teams, so this goes by conference, with the schools it's wrong for listed.
 */
const EASTERN = 'America/New_York'
const CENTRAL = 'America/Chicago'
const PACIFIC = 'America/Los_Angeles'

/** By the conference's abbreviation. */
const CONFERENCES: Record<string, string> = { NEISA: EASTERN, MAISA: EASTERN, SAISA: EASTERN, SEISA: CENTRAL, MCSA: CENTRAL, PCCSC: PACIFIC, NWICSA: PACIFIC }

/** By team slug. MCSA is about half in Michigan, Ohio and Indiana, which are on Eastern time. */
const ELSEWHERE: Record<string, string> = {
  ...Object.fromEntries(
    [
      'akron', 'baldwin-wallace-university', 'bowling-green', 'case-western', 'cincinnati', 'cleveland-state-university', 'denison', 'grand-valley-state',
      'great-lakes', 'hillsdale-college', 'hope', 'indiana', 'john-carroll', 'kenyon', 'miami-university', 'michigan', 'michigan-state', 'michigan-tech',
      'northern-michigan', 'notre-dame', 'ohio', 'ohio-state', 'purdue', 'saginaw-valley', 'st-marys-college', 'toledo', 'western-michigan', 'wittenberg',
    ].map((slug) => [slug, EASTERN]),
  ),
  ...Object.fromEntries(['alabama', 'auburn', 'sewanee', 'vanderbilt'].map((slug) => [slug, CENTRAL])),
  'arizona-state': 'America/Phoenix',
  colorado: 'America/Denver',
  dalhousie: 'America/Halifax',
  hawaii: 'Pacific/Honolulu',
}

export const teamZone = (team: { slug: string; conference: string | null }, otherwise: string) =>
  ELSEWHERE[team.slug] ?? CONFERENCES[team.conference ?? ''] ?? otherwise

/** How far ahead of UTC a zone's clocks are at a moment, in ms. */
function offset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at)
  const part = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second')) - at
}

/**
 * The moment a zone's clocks show a date and time ("2027-03-14", "15:30"). A time that's skipped when the clocks go
 * forward is an hour later, and of one that comes twice when they go back it's the first.
 */
export function momentIn(date: string, time: string, timeZone: string): Date {
  const wall = Date.parse(`${date}T${time.slice(0, 5)}:00Z`)
  // The clocks change by an hour at most, so one of the offsets a day either side is the right one.
  const [before, after] = [offset(wall - 86_400_000, timeZone), offset(wall + 86_400_000, timeZone)]
  const fits = [wall - before, wall - after].find((at) => at + offset(at, timeZone) === wall)
  return new Date(fits ?? wall - before)
}
