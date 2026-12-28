/** Which teams host an event, from how a sheet writes it: "USF/ECK", "Connecticut College", "UW - Madison", "C of C". */
import { matchTeams, otherNames } from '../../../shared/utils/teamNames'
import { normalizeForMatch } from '../../../shared/utils/match'
import { codesOf, teamOf } from './codes'
import type { Conference } from './event'

export interface Team {
  id: number
  slug: string
  schoolName: string
  nickname: string
  conference: string | null
}

/** Hosts neither a code nor a name in the app finds. */
const ALSO: Record<string, string> = {
  'c of c': 'charleston',
  'tosu': 'ohio-state',
  'uw madison': 'wisconsin',
  'wisco': 'wisconsin',
  'the citadel': 'citadel',
  'uo': 'oregon',
  'u victoria': 'victoria',
  'utexas': 'texas',
  'corpus': 'texas-am-christ',
  'tualne': 'tulane',
  'cal maritime': 'cal-maritime',
  'u s naval academy': 'navy',
  'old dominon': 'old-dominion',
  'hobart': 'hobart-william-sm',
  'st thomas': 'saint-thomas',
  'uc berkley': 'berkeley',
  'tam corpus christi': 'texas-am-christ',
  'texas a m cc': 'texas-am-christ',
}

/** Left out to compare names: "Indiana University" is Indiana, not Indiana University of Pennsylvania. */
const plain = (name: string) => normalizeForMatch(name).replace(/\b(?:university|college|of|the)\b/g, ' ').replace(/\s+/g, ' ').trim()

/** The team with this code or name, exactly or without "University of". */
function teamCalled(text: string, conference: Conference | null, teams: Team[]): Team | undefined {
  const words = normalizeForMatch(text)
  const slug = ALSO[words] ?? (/^[A-Z&]{1,6}$/i.test(text) ? teamOf(text, conference)?.slug : undefined)
  if (slug) return teams.find((t) => t.slug === slug)
  if (words.length < 3) return undefined
  const called = (same: (name: string) => boolean) => teams.filter((t) => [t.schoolName, t.slug, ...otherNames(t.slug)].some(same))
  const exact = called((n) => normalizeForMatch(n) === words)
  const found = exact.length ? exact : called((n) => plain(n) !== '' && plain(n) === plain(text))
  return found.length === 1 ? found[0] : undefined
}

/** The hosts, by team, in the order written. Yacht clubs and conferences aren't teams and are left out. */
export function hostTeams(text: string | null, conference: Conference | null, teams: Team[]): Team[] {
  if (!text) return []
  const one = (part: string) => {
    const words = normalizeForMatch(part)
    if (!words || /\b(?:yc|yacht club|bay|lake|park|center|maisa|mcsa|neisa|pccsc|saisa|seisa)\b|^(?:north|south)$/.test(words)) return undefined
    const called = teamCalled(part, conference, teams)
    if (called || words.length < 3) return called
    // By the words in its name. More than one with them ("Texas A&M") is a guess.
    const found = matchTeams(teams, part)
    return found.length === 1 ? found[0] : undefined
  }
  const whole = one(text)
  const found = whole ? [whole] : text.split(/\s*(?:\/|&|\+|,|\band\b|\bat\b| - |- )\s*/i).map(one)
  return [...new Set(found.filter((t) => t != null))]
}

/** The team a regatta is named after, when its name starts with one: "ODU Spring Women's Team Race". */
export function hostInName(name: string, conference: Conference | null, teams: Team[]): Team[] {
  const words = name.split(/\s+/)
  for (let n = Math.min(4, words.length); n; n--) {
    const start = words.slice(0, n).join(' ').replace(/'s$/, '')
    for (const text of [words.slice(0, n).join(' '), start]) {
      const slug = teamCalled(text, conference, teams)
      if (slug) return [slug]
    }
  }
  return []
}

/** Every way a team is written in a regatta's name, longest first: "connecticut college", "conn", "cc". */
export function namesOf(team: Team): string[] {
  const names = [team.schoolName, ...otherNames(team.slug), ...codesOf(team.slug), ...Object.keys(ALSO).filter((k) => ALSO[k] === team.slug)]
  // Single letters are only codes in lists of teams.
  return [...new Set(names.map(normalizeForMatch))].filter((n) => n.length > 1).sort((a, b) => b.length - a.length)
}
