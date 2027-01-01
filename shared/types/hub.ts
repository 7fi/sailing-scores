/** Shapes for the team hub (/api/hub): a team's private chat and events. */
import type { CarPeople, Rides } from '../utils/cars'
import type { Pair } from '../utils/pairs'
import type { ATTENDANCE_MARKS, CHANNEL_LEVELS, HUB_CAR_MODES, HUB_EVENT_KINDS, RSVP_ANSWERS } from '../validation/constants'
import type { ManagerRole, RegattaSummary, TeamRef } from './api'
import type { HubLineup, HubRp } from './lineup'
import type { TeamStanding } from './schedule'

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
  /** A regatta's second chat, without the coaches. */
  sailorsOnly: boolean
  /** Open to the whole team. */
  everyone: boolean
  archived: boolean
  /** False for a private channel a manager looks after but isn't in: they can edit it, not read it. */
  canRead: boolean
  unread: number
  /** How many of those ping this user. */
  pinged: number
  /** What this user's devices say about it. */
  level: ChannelLevel
  /** The latest message that hasn't been deleted, for the list. Long ones are cut off. */
  last: { id: number; author: HubMessage['author']; body: string; at: string } | null
}
export type ChannelLevel = (typeof CHANNEL_LEVELS)[number]

/** /api/hub/{team}: what every hub page needs. */
export interface Hub {
  team: TeamRef & {
    nickname: string
    city: string | null
    state: string | null
    conference: { abbreviation: string; name: string } | null
  }
  manager: boolean
  /** Today where the team is, so the server and the browser agree on it. */
  today: string
  /** Those with the latest messages first. Event chats are only here with messages, unread or from recent and coming events. */
  channels: HubChannel[]
  people: HubPerson[]
  /** Practices in the next week that this user hasn't answered. */
  toAnswer: number
  /** This user gets notifications on this device or another. */
  notified: boolean
  /** Sailors a manager has shut out. Only sent to managers. */
  removed: { sailorId: number; name: string; slug: string }[]
}

/** Who a message pings. `name` is what stands after the @ in its text. */
export interface HubPings {
  everyone: boolean
  people: { userId: string; name: string }[]
}

export interface HubMessage {
  id: number
  channelId: number
  /** Null when the account has been deleted. */
  author: { userId: string; name: string; slug: string | null } | null
  /** Empty when the message has been deleted. */
  body: string
  pings: HubPings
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
export type AttendanceMark = (typeof ATTENDANCE_MARKS)[number]
export type HubCarMode = (typeof HUB_CAR_MODES)[number]

/** A moment on the team's clock. */
export interface LocalTime {
  /** yyyy-mm-dd */
  date: string
  /** hh:mm */
  time: string
}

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
  /** The team's place on the season's schedule, for a regatta on it that isn't over. */
  standing: TeamStanding | null
  /** Only for managers: a regatta they haven't published yet, so nobody else sees its roster, lineup, cars, notes, chat or meeting place. */
  planning: boolean
  /** The whole team is on the roster. */
  everyone: boolean
  /** How many people are on the roster, when it isn't everyone. With those in the lineup, while it's being planned. */
  rosterCount: number
  /** The viewer is on the roster. */
  onRoster: boolean
  /** "A skipper": the viewer's place in the regatta's lineup, once it's published. */
  place: string | null
  /** Practices only: everyone on the roster has to say if they're going. */
  asksRsvp: boolean
  /** The viewer's answer, which for a coach is going until they say otherwise. Null: none yet. */
  answer: RsvpAnswer | null
  /** How many people have said so. */
  goingCount: number
  maybeCount: number
  /** Practices only: managers put people in skipper/crew pairs. */
  hasPairs: boolean
  /** Whether people sort out cars here, and who fills the seats. */
  cars: HubCarMode
  /** How the viewer gets there: `none` if they still need a seat, null if they don't go or there are no cars to sort out. */
  ride: 'driver' | 'rider' | 'own' | 'none' | null
  /** Practices only: what a manager put down for the viewer, once they have. */
  myMark: AttendanceMark | null
  /** Only for managers: how many came to a practice they've marked, of the people on that list. */
  attendance: { came: number; people: number } | null
  /** Only for managers: a practice that has started and that nobody has marked. */
  toMark: boolean
}

export interface HubEventDetails extends HubEvent {
  notes: string | null
  /** Empty when it's everyone. */
  roster: HubPerson[]
  /** The others in the lineup of a regatta that's being planned: publishing puts them on the roster, and they can have a seat in a car before. */
  drafted: HubPerson[]
  /** What people on the roster answered (or going, for a coach who hasn't), by HubPerson key. */
  answers: Record<string, RsvpAnswer>
  pairs: Pair<HubPerson>[]
  /** Without people who have left the roster or said they're not going, whose seats are free. */
  rides: HubRides
  /** Who sails, for a regatta whose lineup has been published. */
  lineup: HubLineup | null
  /** Only for managers, once races are scored at a regatta: who's missing from the team's RP. */
  rp: HubRp | null
  /** Only for managers, once a practice has started. */
  marking: HubMarking | null
  /** Only for managers, while a practice that asks who's coming is still ahead. */
  reminder: HubReminder | null
  channelId: number
  /** On the roster, or a manager. */
  canChat: boolean
  /** The regatta's chat without the coaches. Null for anyone it isn't for, and where there's no coach to leave out. */
  sailorsChannelId: number | null
}

export interface HubCar extends CarPeople<HubPerson> {
  /** Null for one that's nobody's, such as a rental. */
  owner: HubPerson | null
  /** What that one is called. */
  name: string | null
  /** A driver who isn't on the roster, such as a parent. */
  driverName: string | null
  /** Counted from the event's first day: -1 is the day before. */
  leavesDay: number
  leavesAt: string | null
  leavesFrom: string | null
  note: string | null
}
export type HubRides = Rides<HubPerson, HubCar>

/** An earlier event whose cars can be copied. */
export interface HubEarlierCars {
  id: number
  title: string
  startDate: string
  endDate: string
  cars: number
}

/** Who came to a practice, for the managers. */
export interface HubMarking {
  /** 0 until it's first saved, and again higher with every save. */
  version: number
  saved: (LocalTime & { by: string | null }) | null
  /** Everyone who has been marked, including people who have left the roster since. */
  marks: { person: HubPerson; mark: AttendanceMark }[]
}

/** Emailing the people who haven't answered a practice. */
export interface HubReminder {
  /** How many haven't answered. */
  waiting: number
  /** How many of them would be told now, on a phone or by email. */
  reachable: number
  /** The others, by name: no account, no way to tell them (turned off, or no phone and an address that isn't confirmed), told about it a moment ago. */
  noAccount: string[]
  noWay: string[]
  justTold: string[]
  last: (LocalTime & { by: string | null; people: number }) | null
  /** When a reminder asked for now would go out, and whether that's held up by the night. */
  goesOut: LocalTime & { morning: boolean }
  /** Why it can't be done now, if so: the site sends none, it starts before one would arrive, it has been done as often as it may, or too recently. */
  blocked: 'off' | 'late' | 'often' | 'recent' | null
  /** With `recent`: when it can be done again. */
  again: LocalTime | null
}

/** Who came to a team's practices over a period. A sailor gets only their own. */
export interface HubAttendance {
  from: string
  to: string
  /** The season asked for, unless it's a period of someone's own. */
  season: string | null
  /** Seasons with practices, and the one in progress. */
  seasons: { slug: string; name: string }[]
  /** The practices that have been marked, oldest first. */
  practices: { id: number; title: string; date: string; startTime: string | null }[]
  /** Only for managers: those that started and haven't been, latest first. */
  unmarked: { id: number; title: string; date: string }[]
  people: { person: HubPerson; onTeam: boolean; marks: { event: number; mark: AttendanceMark }[] }[]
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
  /** Answers, pairs or who came changed for one practice. */
  | { type: 'practice'; eventId: number }
  /** An event's cars or who is in them changed. */
  | { type: 'cars'; eventId: number }
  /** The draft of a regatta's lineup changed. Only sent to managers: nobody else may know there is one. */
  | { type: 'lineup'; eventId: number }
  /** Someone said which weekends they can't make. Only sent to managers and to that person. */
  | { type: 'weekends' }
