/** Shapes for planning a team's season (/api/hub): lineups, who can come when, and what's left to do. */
import type { LineupShape, Placed } from '../utils/lineup'
import type { HubPerson, LocalTime } from './hub'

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
  /** Earlier regattas whose people can be copied, latest first. */
  earlier: { regattaId: number; title: string; startDate: string; endDate: string }[]
  /** The regatta is over, so its lineup stays as it was. */
  over: boolean
  /** Whether the site sends emails, so that publishing tells people. */
  emails: boolean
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
