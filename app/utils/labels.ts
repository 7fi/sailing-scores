import type { EntrySailor, StandingRow, TeamRef } from '~~/shared/types/api'
import { seasonName } from '~~/shared/utils/format'

export const regattaTypeLabels: Record<string, string> = {
  championship: 'Championship',
  conference_championship: 'Conference Championship',
  intersectional: 'Intersectional',
  two_conference: 'Two Conference',
  conference: 'Conference',
  promotional: 'Promotional',
  personal: 'Personal',
  fundamental: 'Fundamental',
  regional: 'Regional',
  cross_regional: 'Cross Regional',
  showcase: 'Showcase',
  scrimmage: 'Scrimmage',
}

export const divisionColors: Record<string, string> = {
  A: 'bg-sky-100 text-sky-800',
  B: 'bg-amber-100 text-amber-800',
  C: 'bg-emerald-100 text-emerald-800',
  D: 'bg-violet-100 text-violet-800',
}

/**
 * Division colors for charts: the same hues as the tags, a step darker so they hold up as
 * marks on white. Defined in main.css, where dark mode adjusts them. Checked for colorblind separation; amber and emerald are close for
 * red-blind readers, so charts also label or separate divisions by position.
 */
export const divisionFills: Record<string, string> = {
  A: 'var(--division-a)',
  B: 'var(--division-b)',
  C: 'var(--division-c)',
  D: 'var(--division-d)',
}

export const rsvpAnswers: Record<string, string> = { going: 'Going', maybe: 'Maybe', not_going: 'Not going' }

/** Kinds of event in a team's hub. */
export const hubEventKinds: Record<string, string> = {
  regatta: 'Regatta',
  practice: 'Practice',
  workout: 'Workout',
  meeting: 'Meeting',
  travel: 'Travel',
  social: 'Social',
  other: 'Other',
}

/** The seasons a sailor raced in: "Fall 2023 – Spring 2026". */
export const careerSpan = (s: { firstSeason: string | null; lastSeason: string | null }) =>
  !s.firstSeason || !s.lastSeason
    ? 'No races'
    : s.firstSeason === s.lastSeason
      ? seasonName(s.firstSeason)
      : `${seasonName(s.firstSeason)} – ${seasonName(s.lastSeason)}`

/** An entry in plain text: "Brown Bears 2", or at a singlehanded regatta "Anna Lee (Brown)". */
export const entryText = (e: { name: string; team: TeamRef; sailor?: EntrySailor | null }) =>
  e.sailor ? `${e.sailor.name} (${e.team.schoolName})` : `${e.team.schoolName} ${e.name}`

/** The same without what doesn't tell it apart: "Brown", "Brown 2" where the school has several boats, or "Anna Lee". */
export function shortEntryName(e: Pick<StandingRow, 'team' | 'entryName' | 'sailor'>, all: Pick<StandingRow, 'team'>[]): string {
  if (e.sailor) return e.sailor.name
  if (all.filter((s) => s.team.slug === e.team.slug).length < 2) return e.team.schoolName
  return `${e.team.schoolName} ${e.entryName.match(/\d+$/)?.[0] ?? e.entryName}`
}

/** "2" from "Bruins 2", for a school with several boats entered. A lone entry is just the school. */
export const entryNumber = (entryName: string) => entryName.match(/\s(\d+)$/)?.[1]
