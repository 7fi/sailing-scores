/** Shapes for planning a team's season (/api/hub): lineups, who can come when, and what's left to do. */
import type { LineupShape, Placed } from '../utils/lineup'
import type { RpMissing } from '../utils/rpGaps'
import type { RegattaSummary } from './api'
import type { HubPerson, LocalTime } from './hub'
import type { TeamStanding } from './schedule'

/** A lineup as the whole team sees it: what was last published. */
export interface HubLineup {
  shape: LineupShape
  placed: Placed<HubPerson>[]
}

/** What a sailor said about the days of a regatta. `reason` only when they can't come. */
export interface LineupAnswer {
  free: boolean
  reason: string | null
}

/** What to know about someone before choosing them. */
export interface LineupNote {
  /** Null: they haven't said, which isn't the same as being free. */
  answer: LineupAnswer | null
  /** Their places in the team's lineups for other regattas on these days. */
  elsewhere: { eventId: number; title: string; place: string }[]
}

/** A regatta's draft, for the team's managers. */
export interface HubLineupDraft extends HubLineup {
  /** Goes up with every change, whoever makes it. */
  version: number
  /** What's in the shape that a manager can set, since nothing else says, with the most there can be. */
  adjustable: Partial<Record<LineupSize, number>>
  published: (LocalTime & { by: string | null; placed: Placed<HubPerson>[] }) | null
  /** By the key of each of the team's sailors. */
  notes: Record<string, LineupNote>
  /** What the team has to fill that weekend: whether that includes this regatta, and the others. */
  weekend: { saturday: string; going: boolean; others: { eventId: number; title: string; filled: number; seats: number }[] }
  /** Earlier regattas whose people can be copied, latest first. */
  earlier: { regattaId: number; title: string; startDate: string; endDate: string }[]
  /** The regatta is over, so its lineup stays as it was. */
  over: boolean
  /** Whether the site sends notifications, so that publishing tells people. */
  tells: boolean
}
export type LineupSize = 'teams' | 'divisions' | 'crews'

/** The coming weekends with a regatta the team may go to, and what one sailor said about them. */
export interface HubWeekends {
  person: { key: string; name: string }
  weekends: {
    saturday: string
    regattas: { eventId: number; title: string; startDate: string; endDate: string }[]
    answer: LineupAnswer | null
  }[]
}

/** What's missing from an entry's RP. */
export interface EntryRpMissing extends RpMissing {
  entryId: number
  /** "Huskies 2" */
  name: string
  schoolName: string
}

/** How a team's RP stands at a regatta that has started, for its managers. */
export interface HubRp {
  /** The team's entries that miss someone. */
  missing: EntryRpMissing[]
  divisions: number
  teamRacing: boolean
  /** Races scored so far. */
  races: number
  /** A notice about when protest time ends, if there's one: nothing else says it. */
  protestTime: { title: string; url: string } | null
  /** When techscore was last read, for a regatta scored there. Null for one scored on this site. */
  techscore: { readAt: string | null } | null
}

/** One of the team's regattas on the season planner. */
export interface PlannedRegatta {
  eventId: number
  regatta: RegattaSummary
  standing: TeamStanding | null
  /** Called off, dropped or gone from the schedule. Only listed when there were plans for it. */
  off: boolean
  /** The team has a berth, or somebody has started a lineup. A host may not sail, and an alternate may never get a berth. */
  going: boolean
  shape: LineupShape
  /** What the schedule calls the boats, until the regatta itself says. */
  boats: string | null
  /** The sheet of the schedule it's on. */
  scheduleUrl: string | null
  filled: number
  seats: number
  /** Who is where in the draft. */
  placed: Placed<{ key: string; name: string }>[]
  published: boolean
  /** The draft isn't what was published. */
  changed: boolean
  problems: { key: string; name: string; trouble: string }[]
}

export interface PlannedWeekend {
  saturday: string
  regattas: PlannedRegatta[]
  /** The most seats to fill on one day, and which day when the days differ. */
  needed: { seats: number; day: string | null }
  /** The team's sailors by what they said. */
  free: { key: string; name: string }[]
  cant: { key: string; name: string; reason: string | null }[]
  /** Haven't said. */
  unknown: { key: string; name: string }[]
}

/** A season's regattas by weekend, from this one on, for the team's managers. */
export interface HubSeason {
  season: string | null
  /** Those with regattas still to come. */
  seasons: { slug: string; name: string }[]
  weekends: PlannedWeekend[]
}

/**
 * Something left to do. Each is a line on the Events page that leads to where it's done. Claims on sailors and requests to
 * manage the team are there too, but come with the user (Me).
 */
export type HubTodo =
  /** This user hasn't said whether they can make these weekends. */
  | { kind: 'weekends'; count: number }
  // The rest is only for managers.
  | { kind: 'rp'; eventId: number; title: string; rp: HubRp; lastDay: 'today' | 'over' }
  /** Regattas in the coming week without a published lineup. */
  | { kind: 'lineup'; regattas: { eventId: number; title: string; startDate: string; endDate: string; filled: number; seats: number }[]; season: string; saturday: string }
  | { kind: 'practice'; eventId: number; title: string; date: string; waiting: number }
  | { kind: 'drop'; date: string; regattas: { eventId: number; title: string }[]; season: string; saturday: string }
