/** Shapes for the team hub (/api/hub): a team's private chat and events. */
import type { PairResult } from '../utils/pairAnalysis'
import type { Pair } from '../utils/pairs'
import type { HUB_EVENT_KINDS, RSVP_ANSWERS } from '../validation/constants'
import type { ManagerRole, RegattaSummary, TeamRef } from './api'

/** Someone on the team: a sailor, with or without an account, or a manager who isn't one of its sailors. */
export interface HubPerson {
  /** 's' + sailor id, or 'u' + user id for a manager without a sailor record on the team. */
  key: string
  sailorId: number | null
  /** Their account; null until they've linked one to their sailor record. */
  userId: string | null
  name: string
  /** Their profile page. */
  slug: string | null
  gradYear: number | null
  role: ManagerRole | null
}

export interface HubChannel {
  id: number
  /** The channel's name, or its event's. */
  name: string
  /** Set for an event's chat. */
  event: { id: number; startDate: string; endDate: string } | null
  /** Open to the whole team. */
  everyone: boolean
  archived: boolean
  /** False for a private channel a manager looks after but isn't in: they can edit it, not read it. */
  canRead: boolean
  unread: number
}

/** /api/hub/{team}: what every hub page needs. */
export interface Hub {
  team: TeamRef & {
    nickname: string
    city: string | null
    state: string | null
    conference: { abbreviation: string; name: string } | null
  }
  manager: boolean
  /** Today where the app runs (NUXT_TIMEZONE), so the server and the browser agree on it. */
  today: string
  /** Channels by name, then event chats by date: those with messages, unread or from recent and coming events. */
  channels: HubChannel[]
  people: HubPerson[]
  /** Practices in the next week that this user hasn't answered. */
  toAnswer: number
  /** Sailors a manager has shut out. Only sent to managers. */
  removed: { sailorId: number; name: string; slug: string }[]
}

export interface HubMessage {
  id: number
  channelId: number
  /** Null when the account has been deleted. */
  author: { userId: string; name: string; slug: string | null } | null
  /** Empty when the message has been deleted. */
  body: string
  createdAt: string
  editedAt: string | null
  deleted: boolean
}

/** A run of messages, oldest first. `more`: there are older ones. */
export interface HubMessagePage {
  messages: HubMessage[]
  more: boolean
}

export type HubEventKind = 'regatta' | (typeof HUB_EVENT_KINDS)[number]
export type RsvpAnswer = (typeof RSVP_ANSWERS)[number]

export interface HubEvent {
  id: number
  kind: HubEventKind
  title: string
  startDate: string
  endDate: string
  /** "15:30", in the team's local time. Null: all day. For a regatta it's when to meet. */
  startTime: string | null
  endTime: string | null
  /** For a regatta, where to meet. */
  location: string | null
  regatta: RegattaSummary | null
  /** The whole team is on the roster. */
  everyone: boolean
  /** How many people are on the roster, when it isn't everyone. */
  rosterCount: number
  /** The viewer is on the roster. */
  onRoster: boolean
  /** Practices only: everyone on the roster has to say if they're going. */
  asksRsvp: boolean
  /** The viewer's answer, which for a coach is going until they say otherwise. Null: none yet. */
  answer: RsvpAnswer | null
  /** How many people have said so. */
  goingCount: number
  maybeCount: number
  /** Practices only: managers put people in skipper/crew pairs. */
  hasPairs: boolean
}

export interface HubEventDetails extends HubEvent {
  notes: string | null
  /** Empty when it's everyone. */
  roster: HubPerson[]
  /** What people on the roster answered (or going, for a coach who hasn't), by HubPerson key. */
  answers: Record<string, RsvpAnswer>
  pairs: Pair<HubPerson>[]
  channelId: number
  /** On the roster, or a manager. */
  canChat: boolean
}

/** A regatta a manager can put on the team's calendar. */
export interface HubRegattaOption {
  id: number
  name: string
  startDate: string
  endDate: string
}

/**
 * What /api/hub/{team}/stream sends. Only `message` carries content, and only to people who can
 * read the channel; the others say what to fetch again.
 */
export type HubStreamEvent =
  /** Connected: catch up on anything missed. */
  | { type: 'ready' }
  /** Keeps the connection open. */
  | { type: 'ping' }
  | { type: 'message'; change: 'new' | 'edited' | 'deleted'; message: HubMessage }
  /** Channels, who's in them, or the team's people changed. */
  | { type: 'channels' }
  /** Events or their rosters changed, and with them who can read an event's chat. */
  | { type: 'events' }
  /** Answers or pairs changed for one practice. */
  | { type: 'practice'; eventId: number }

/** Someone in a pair, on the team now or not any more. */
export interface HubPairSailor {
  slug: string
  name: string
  gradYear: number | null
  onTeam: boolean
}

/** A skipper and crew: how they race together, against how each does with others (shared/utils/pairAnalysis.ts). */
export interface HubPair extends Omit<PairResult, 'skipper' | 'crew'> {
  skipper: HubPairSailor
  crew: HubPairSailor
  /** Their place in the pair ranking, if they're in it. */
  position: number | null
  /** Practices they were paired in so far, and the last one's date. */
  practices: number
  lastPractice: string | null
}

/** /api/hub/{team}/pairs, for the team's managers. */
export interface HubPairs {
  /** Every pair with someone who's on the team now, strongest first. */
  pairs: HubPair[]
}
