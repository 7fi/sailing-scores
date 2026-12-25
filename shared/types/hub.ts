/** Shapes for the team hub (/api/hub): a team's private chat and events. */
import type { HUB_EVENT_KINDS } from '../validation/constants'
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
  going: boolean
}

export interface HubEventDetails extends HubEvent {
  notes: string | null
  /** Empty when it's everyone. */
  roster: HubPerson[]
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
  | { type: 'events' }
