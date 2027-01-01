/**
 * Request bodies for /api/me, /api/manage and /api/following. The server validates with these;
 * pages import only the inferred types.
 */
import { z } from 'zod'
import { CHAMPIONSHIP_KEYS } from '../championships/names'
import { ROTATION_STYLES } from '../scoring/rotation'
import { TEAM_RACE_BOATS, TEAM_RACE_CODES } from '../scoring/teamRace'
import { DIVISIONS, PENALTY_CODES, REDRESS_CODES } from '../scoring/types'
import { isIsoDate, weekday } from '../utils/calendar'
import { PAGE_MAX, PAGE_PATTERN } from '../utils/feedback'
import { MAX_CREWS, MAX_TEAMS, PLACE_PATTERN } from '../utils/lineup'
import { DIVISION_GROUPS, RACING_KINDS, WIND_GROUPS } from '../utils/sailorStats'
import {
  ATTENDANCE_MARKS, CHANNEL_LEVELS, FEEDBACK_KINDS, FEEDBACK_MAX, HUB_CAR_MODES, HUB_EVENT_KINDS, KEPT_FOLLOWS_MAX, MANAGER_ROLES, MAX_CAR_SEATS, MAX_DAYS_EARLY, MESSAGE_MAX, NOTIFICATION_KINDS, PAIR_SEATS, PUSH_KINDS, REGATTA_TYPES,
  REQUEST_NOTE_MAX, ROSTER_MAX, RSVP_ANSWERS, STARTED_AS, TEAM_PENALTY_TYPES, TEAM_RECORD_PENALTY_TYPES, TEAM_ROUND_KINDS,
} from './constants'

const id = z.number().int().positive()
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
const division = z.enum(DIVISIONS)

export const regattaInput = z
  .object({
    name: z.string().trim().min(3, 'Name is too short').max(160),
    startDate: isoDate,
    endDate: isoDate,
    venueId: id.nullable(),
    boatClassId: id.nullable(),
    scoring: z.enum(['standard', 'combined', 'team']),
    divisionCount: z.number().int().min(1).max(4),
    singlehanded: z.boolean().default(false),
    participant: z.enum(['coed', 'women']),
    type: z.enum(REGATTA_TYPES),
    hostTeamIds: z.array(id).min(1, 'Choose at least one host').max(8),
  })
  .refine((r) => r.endDate >= r.startDate, { message: 'The end date is before the start date', path: ['endDate'] })
  .refine((r) => !r.singlehanded || (r.divisionCount === 1 && r.scoring === 'standard'), {
    message: 'A singlehanded regatta has one division',
    path: ['divisionCount'],
  })
  // Team racing has no divisions. It's stored with 3, for the boats a team sails in a race.
  .transform((r) => (r.scoring === 'team' ? { ...r, divisionCount: TEAM_RACE_BOATS / 2 } : r))
export type RegattaInput = z.infer<typeof regattaInput>

/** Who a boat at a singlehanded regatta is entered for. */
export const entrySailorInput = z.object({ sailorId: id.nullable() })

export const finishInput = z.object({
  entryId: id,
  division,
  place: z.number().int().positive().nullable(),
  code: z.enum([...PENALTY_CODES, ...REDRESS_CODES]).nullable(),
  assignedPoints: z.number().positive().max(999).nullable(),
})

export const raceInput = z.object({
  number: z.number().int().min(1).max(99),
  /** The division to save in standard scoring; null in combined, where every division is saved. */
  division: division.nullable(),
  finishes: z.array(finishInput).max(200),
})
export type RaceInput = z.infer<typeof raceInput>

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a color')
const fleetNameInput = z.string().trim().min(1, 'Name both fleets').max(16, 'Fleet names are at most 16 characters')

export const rotationInput = z.object({
  style: z.enum(ROTATION_STYLES),
  racesPerSet: z.number().int().min(1, 'Rotate at least every race').max(20, 'Rotate at least every 20 races'),
  /** Two fleets of boats that the divisions switch between. Null when every division sails the same ones. */
  twoFleets: z
    .object({
      names: z.tuple([fleetNameInput, fleetNameInput]),
      every: z.number().int().min(1, 'Switch every race at most').max(20, 'Switch at least every 20 races').nullable(),
      after: z.array(z.number().int().min(1).max(98)).max(20),
    })
    .nullish(),
  /** Each team's sail in the first race, per division. */
  sails: z
    .array(
      z.object({
        entryId: id,
        division,
        sail: z
          .string()
          .trim()
          .min(1, 'Give every team a sail')
          .max(8, 'Sails are at most 8 characters')
          .regex(/^[A-Za-z0-9-]+$/, 'Sails are letters, numbers and dashes')
          .transform((s) => s.toUpperCase()),
      }),
    )
    .max(800),
  /** The sails' colors, with two fleets one list for each. */
  colors: z
    .array(
      z
        .record(z.string().regex(/^[A-Z0-9-]{1,8}$/, 'Sails are up to 8 letters, numbers and dashes'), hexColor)
        .refine((c) => Object.keys(c).length <= 200, 'That is a lot of sails'),
    )
    .min(1)
    .max(2)
    .nullish(),
})
export type RotationInput = z.infer<typeof rotationInput>

export const penaltyInput = z.object({
  entryId: id,
  division,
  type: z.enum(TEAM_PENALTY_TYPES),
  points: z.number().positive().max(999),
  comment: z.string().trim().max(255).nullable(),
})
export type PenaltyInput = z.infer<typeof penaltyInput>

// ---------------------------------------------------------------- following

/** Slugs of the sailors someone follows without an account: to say what they're doing, or to add to the account they log in to. */
export const keptFollowsInput = z.object({ sailors: z.array(z.string().min(1).max(96)).max(KEPT_FOLLOWS_MAX) })

// ---------------------------------------------------------------- team racing

/** Three boats a team sails together: their sails, and a color to tell them from the others. */
const boatSet = z.object({
  sails: z.array(z.string().trim().max(8, 'Sails are at most 8 characters')).length(TEAM_RACE_BOATS / 2),
  color: hexColor.nullable(),
})

export const teamRoundInput = z
  .object({
    name: z.string().trim().min(1, 'Give the round a name').max(128),
    kind: z.enum(TEAM_ROUND_KINDS),
    /** Who sails it. In a round robin the first is the one the others go round. */
    entryIds: z.array(id).max(48),
    placesFrom: z.number().int().min(1).max(200).nullable(),
    /** Each race takes two sets. Null if the races aren't split into flights. */
    boatSets: z.array(boatSet).min(2).max(24).nullable(),
  })
  .refine((r) => r.kind === 'races' || new Set(r.entryIds).size >= 2, { message: 'Choose at least two teams', path: ['entryIds'] })
  .refine((r) => !r.boatSets || r.boatSets.length % 2 === 0, { message: 'Give an even number of boat sets: each race takes two', path: ['boatSets'] })
export type TeamRoundInput = z.infer<typeof teamRoundInput>

export const teamRoundChanges = z.object({
  name: z.string().trim().min(1, 'Give the round a name').max(128),
  placesFrom: z.number().int().min(1).max(200).nullable(),
  /** Over before every race was sailed. */
  ended: z.boolean(),
})
export type TeamRoundChanges = z.infer<typeof teamRoundChanges>

export const teamPairingInput = z.object({ entryIds: z.tuple([id, id]) })
export const teamRoundMove = z.object({ by: z.union([z.literal(1), z.literal(-1)]) })
/** A round's races that haven't been sailed, in the order to sail them. */
export const teamRaceOrderInput = z.object({ raceIds: z.array(id).max(1000) })

const teamRaceBoat = z.object({
  place: z.number().int().min(1).max(TEAM_RACE_BOATS),
  code: z.enum(TEAM_RACE_CODES).nullable(),
  points: z.number().min(-99).max(99).nullable(),
})
const teamRaceSide = z.object({ boats: z.array(teamRaceBoat).length(TEAM_RACE_BOATS / 2), added: z.number().min(-99).max(99).nullable() })
export const teamRaceInput = z.object({
  sides: z.tuple([teamRaceSide, teamRaceSide]),
  decided: z.enum(['team1', 'team2', 'tie']).nullable(),
  note: z.string().trim().max(255, 'The note is at most 255 characters').nullable(),
})

export const teamPenaltyInput = z
  .object({
    entryId: id,
    type: z.enum(TEAM_RECORD_PENALTY_TYPES),
    winsOff: z.number().min(0).max(99).multipleOf(0.5, 'Take off whole or half wins'),
    lossesAdded: z.number().min(0).max(99).multipleOf(0.5, 'Add whole or half losses'),
    /** The race it's for; null for the whole regatta. */
    race: z.number().int().positive().nullable(),
    comment: z.string().trim().max(500).nullable(),
  })
  .refine((p) => p.winsOff || p.lossesAdded, { message: 'Take off a win or add a loss', path: ['winsOff'] })
export type TeamPenaltyInput = z.infer<typeof teamPenaltyInput>

export const qualifyingInput = z.object({ places: z.number().int().min(1).max(200).nullable() })
/** The order of some tied teams, set by hand, or `remove` to go back to what the rules say. */
export const tieOrderInput = z.object({
  entryIds: z.array(id).min(2).max(48),
  note: z.string().trim().max(120).nullable(),
  remove: z.boolean(),
})
export type TieOrderInput = z.infer<typeof tieOrderInput>
/** Every place set by hand; none goes back to what the rules say. */
export const setPlacesInput = z.object({
  places: z.array(z.object({ entryId: id, place: z.number().int().min(1).max(200), note: z.string().trim().max(120).nullable() })).max(200),
})
export type SetPlacesInput = z.infer<typeof setPlacesInput>

// ---------------------------------------------------------------- RP

const rpLine = z.object({
  sailorId: id,
  role: z.enum(['skipper', 'crew']),
  races: z.array(z.number().int().positive()).max(99),
})
export const rpInput = z.object({
  divisions: z.partialRecord(division, z.array(rpLine).max(40)),
  /** Save a lineup that breaks PR 14(b), because it's who sailed. Without it such a lineup is refused. */
  confirmed: z.boolean().default(false),
})
export type RpInput = z.input<typeof rpInput>

const email = z.string().trim().toLowerCase().pipe(z.email('Enter an email address'))
export const emailInput = z.object({ email })

export const managerInput = z.object({ email, role: z.enum(MANAGER_ROLES) })
export type ManagerInput = z.infer<typeof managerInput>

/** Asking to manage a team. The note is for whoever decides. */
export const teamRequestInput = z.object({
  team: z.string().min(1),
  role: z.enum(MANAGER_ROLES),
  note: z.string().trim().max(REQUEST_NOTE_MAX, `Keep the note under ${REQUEST_NOTE_MAX} characters`),
})
export type TeamRequestInput = z.infer<typeof teamRequestInput>

/** A message from the contact page. `website` is a field that people don't see, and only programs fill in. */
export const feedbackInput = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(1, 'Write a message first').max(FEEDBACK_MAX, `Keep the message under ${FEEDBACK_MAX.toLocaleString('en-US')} characters`),
  email: z
    .string()
    .trim()
    .max(254)
    .transform((e) => e || null)
    .pipe(z.email('Check the email address, or leave it empty').nullable()),
  page: z.string().max(PAGE_MAX).regex(PAGE_PATTERN).nullable(),
  website: z.string().max(500).default(''),
})
export type FeedbackInput = z.infer<typeof feedbackInput>
export const feedbackDoneInput = z.object({ done: z.boolean() })

const typedPerson = {
  firstName: z.string().trim().min(1, 'Give everyone a first name').max(64),
  lastName: z.string().trim().min(1, 'Give everyone a last name').max(64),
  gradYear: z.number().int().min(1950, 'Class year is 1950–2100').max(2100, 'Class year is 1950–2100').nullable(),
}
/** Names to look up before adding them to a season's roster. */
export const rosterReviewInput = z.object({
  season: z.string(),
  people: z.array(z.object(typedPerson)).min(1, 'Give at least one name').max(ROSTER_MAX, `Add at most ${ROSTER_MAX} at a time`),
  /** First and last names may be the wrong way round. */
  eitherOrder: z.boolean(),
})
export type RosterReviewInput = z.infer<typeof rosterReviewInput>

/** Sailors to put on a season's roster, and people who don't have a record yet. */
export const rosterAddInput = z
  .object({
    season: z.string(),
    sailorIds: z.array(id).max(500),
    newSailors: z
      .array(
        z.object({
          ...typedPerson,
          gender: z.enum(['M', 'F', 'X']).nullable(),
          /** Sailors they could have been, and aren't. */
          not: z.array(id).max(50),
        }),
      )
      .max(ROSTER_MAX),
  })
  .refine((r) => r.sailorIds.length + r.newSailors.length > 0, { message: 'Choose someone to add' })
export type RosterAddInput = z.infer<typeof rosterAddInput>

export const seasonInput = z
  .object({ name: z.string().trim().min(3).max(64), startDate: isoDate, endDate: isoDate })
  .refine((s) => s.endDate > s.startDate, { message: 'The end date is before the start date', path: ['endDate'] })
export type SeasonInput = z.infer<typeof seasonInput>

/** A venue's position, in decimal degrees. Both empty clears it (no map or weather). */
export const venueLocationInput = z
  .object({
    latitude: z.number().min(-90, 'Latitude is between -90 and 90').max(90, 'Latitude is between -90 and 90').nullable(),
    longitude: z.number().min(-180, 'Longitude is between -180 and 180').max(180, 'Longitude is between -180 and 180').nullable(),
  })
  .refine((v) => (v.latitude == null) === (v.longitude == null), { message: 'Give both latitude and longitude, or neither' })
export type VenueLocationInput = z.infer<typeof venueLocationInput>

/** Sailors to merge, by id. A page sends long lists in parts. */
export const mergeInput = z.object({ merges: z.array(z.object({ keep: id, merge: id })).min(1).max(20) })
export type MergeInput = z.infer<typeof mergeInput>

/** Sailors who are all different people, or no longer known to be. */
export const distinctInput = z.object({ sailorIds: z.array(id).min(2).max(20), distinct: z.boolean() })
export type DistinctInput = z.infer<typeof distinctInput>

// ---------------------------------------------------------------- the season's schedule

/** Make one regatta of two: `gone`, only here because of the schedule, goes into `keep`. */
export const scheduleJoinInput = z.object({ keep: id, gone: id }).refine((v) => v.keep !== v.gone, 'Choose two different regattas')
export type ScheduleJoinInput = z.infer<typeof scheduleJoinInput>

export const scheduleApartInput = z.object({ regattaIds: z.tuple([id, id]) })

/** Which regatta an event on a sheet is; null for one of its own. */
export const schedulePlaceInput = z.object({ regattaId: id.nullable() })

// ---------------------------------------------------------------- people

/** The signed-in user's own details. A claimed sailor is renamed with the account. */
export const myProfileInput = z.object({
  firstName: z.string().trim().min(1, 'Enter a first name').max(64),
  lastName: z.string().trim().max(64),
  gradYear: z.number().int().min(1950, 'Class year is 1950–2100').max(2100, 'Class year is 1950–2100').nullable(),
})
export type MyProfileInput = z.infer<typeof myProfileInput>

/** Deleting your account takes your password once more. */
export const deleteAccountInput = z.object({ password: z.string().min(1, 'Enter your password').max(200) })

/** What someone is here for, asked after registering (pages/welcome.vue). */
export const startInput = z.object({ as: z.enum(STARTED_AS) })
export type StartInput = z.infer<typeof startInput>

/** Ask for the address of your calendar, or for another one in its place. */
export const calendarInput = z.object({ replace: z.boolean() })

/** Turn one kind of notification on or off, or all of them. */
export const notificationInput = z.discriminatedUnion('via', [
  z.object({ via: z.literal('email'), kind: z.enum([...NOTIFICATION_KINDS, 'all']), on: z.boolean() }),
  z.object({ via: z.literal('push'), kind: z.enum([...PUSH_KINDS, 'all']), on: z.boolean() }),
])
export type NotificationInput = z.infer<typeof notificationInput>

/** So many bytes in base64url, as browsers write a push subscription's keys. */
const keyOf = (bytes: number) => z.string().regex(new RegExp(`^[\\w-]{${Math.ceil((bytes * 4) / 3)}}=*$`), 'Bad key').max(100)
/** A browser to send notifications to: what PushSubscription.toJSON() gives. `first`: they were just turned on. */
export const pushDeviceInput = z.object({
  endpoint: z.string().max(1024).regex(/^[\x21-\x7e]+$/, 'Bad address'),
  keys: z.object({ p256dh: keyOf(65), auth: keyOf(16) }),
  first: z.boolean(),
})
export type PushDeviceInput = z.infer<typeof pushDeviceInput>

// ---------------------------------------------------------------- team hub (/api/hub)

/** A HubPerson's key. */
const personKey = z.string().regex(/^(s\d+|u[\w-]+)$/, 'Unknown person')
/** Who a channel or an event is for: the whole team, or the chosen people. */
const audience = {
  everyone: z.boolean(),
  people: z.array(personKey).max(500),
}
export type AudienceInput = { everyone: boolean; people: string[] }

export const hubSwitchInput = z.object({ enabled: z.boolean() })

export const hubChannelInput = z.object({
  name: z.string().trim().min(1, 'Give the channel a name').max(80, 'Names are at most 80 characters'),
  ...audience,
})
export type HubChannelInput = z.infer<typeof hubChannelInput>

export const hubArchiveInput = z.object({ archived: z.boolean() })
export const hubMessageInput = z.object({
  body: z.string().trim().min(1, 'Write a message first').max(MESSAGE_MAX, `Messages are at most ${MESSAGE_MAX} characters`),
})
export const hubReadInput = z.object({ messageId: id })
export const hubLevelInput = z.object({ level: z.enum(CHANNEL_LEVELS) })
export const hubRemovedInput = z.object({ removed: z.boolean() })
export const hubRegattaInput = z.object({ regattaId: id })

const realDate = z.string().refine(isIsoDate, 'Enter a date')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM')
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((s) => s || null)

/** The parts of an event a regatta has too: the rest of a regatta comes from the public site. */
const eventDetails = {
  startTime: time.nullable(),
  endTime: time.nullable(),
  location: optionalText(255),
  notes: optionalText(5000),
  cars: z.enum(HUB_CAR_MODES),
  ...audience,
}
const needsStart = (e: { startTime: string | null; endTime: string | null }) => !e.endTime || !!e.startTime
const START_FIRST = { message: 'Give a start time too', path: ['startTime'] }

export const hubRegattaEventInput = z.object(eventDetails).refine(needsStart, START_FIRST)
export type HubRegattaEventInput = z.infer<typeof hubRegattaEventInput>

const ownEvent = z.object({
  kind: z.enum(HUB_EVENT_KINDS),
  title: z.string().trim().min(1, 'Give the event a name').max(160),
  startDate: realDate,
  endDate: realDate,
  /** For practices only; ignored for other kinds. */
  asksRsvp: z.boolean(),
  hasPairs: z.boolean(),
  ...eventDetails,
})
type EventTimes = { startDate: string; endDate: string; startTime: string | null; endTime: string | null }
const endsAfterStart = (e: EventTimes) =>
  e.endDate > e.startDate || (e.endDate === e.startDate && (!e.startTime || !e.endTime || e.endTime > e.startTime))
const ENDS_FIRST = { message: 'The event ends before it starts', path: ['endDate'] }

export const hubEventInput = ownEvent.refine(needsStart, START_FIRST).refine(endsAfterStart, ENDS_FIRST)
export type HubEventInput = z.infer<typeof hubEventInput>

/** A new event, optionally repeated on some weekdays (0 = Sunday). Each copy is its own event. */
export const hubNewEventInput = ownEvent
  .extend({
    repeat: z.object({ weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Choose the days it repeats on').max(7), until: realDate }).nullable(),
  })
  .refine(needsStart, START_FIRST)
  .refine(endsAfterStart, ENDS_FIRST)
  .refine((e) => !e.repeat || e.repeat.until >= e.startDate, { message: 'It repeats until a date before it starts', path: ['repeat'] })
export type HubNewEventInput = z.infer<typeof hubNewEventInput>

export const hubRsvpInput = z.object({ answer: z.enum(RSVP_ANSWERS) })
/** Put someone in a pair's seat (in a new pair when `pair` is null), or take them out of theirs. */
export const hubPairMoveInput = z.object({
  person: personKey,
  to: z.object({ pair: id.nullable(), seat: z.enum(PAIR_SEATS) }).nullable(),
})
export type HubPairMoveInput = z.infer<typeof hubPairMoveInput>

const lineupPlace = z.string().regex(PLACE_PATTERN, 'Choose a seat')
/** The draft as the manager saw it. */
const version = z.number().int().min(0)
/**
 * Put someone in a seat of a regatta's lineup or among its reserves, or take them out. `from` is where they were and `instead`
 * who was in the seat, as far as this manager knew: if another has changed that meanwhile, nothing happens.
 */
export const hubLineupMoveInput = z.object({
  person: personKey,
  to: lineupPlace.nullable(),
  from: lineupPlace.nullable(),
  instead: personKey.nullable(),
})
export type HubLineupMoveInput = z.infer<typeof hubLineupMoveInput>
export const hubLineupShapeInput = z.object({
  version,
  teams: z.number().int().min(1).max(MAX_TEAMS).optional(),
  divisions: z.number().int().min(1).max(DIVISIONS.length).optional(),
  crews: z.number().int().min(0).max(MAX_CREWS).optional(),
})
export type HubLineupShapeInput = z.infer<typeof hubLineupShapeInput>
/** Use the people of an earlier regatta. */
export const hubLineupCopyInput = z.object({ version, regattaId: id })
export type HubLineupCopyInput = z.infer<typeof hubLineupCopyInput>
/** Show the team what's planned for a regatta. */
export const hubPublishInput = z.object({ version })
/** Put one person on a regatta's roster, or take them off. */
export const hubRosterInput = z.object({ person: personKey, on: z.boolean() })
export type HubRosterInput = z.infer<typeof hubRosterInput>

/** The weekends a sailor can and can't make, by their Saturdays. `was` is the answer it replaces, null for none. */
export const hubWeekendsInput = z.object({
  weekends: z
    .array(
      z.object({
        saturday: realDate.refine((d) => weekday(d) === 6, 'Choose a weekend'),
        free: z.boolean(),
        reason: optionalText(200),
        was: z.boolean().nullable(),
      }),
    )
    .min(1, 'Nothing has changed')
    .max(60),
})
export type HubWeekendsInput = z.infer<typeof hubWeekendsInput>

/** A place at a national championship: a team's, or a sailor's where they sail alone. */
export const championshipCorrectionInput = z
  .object({
    year: z.number().int().min(2000).max(2099),
    championship: z.enum(CHAMPIONSHIP_KEYS),
    teamId: id.nullable(),
    /** Their slug. */
    sailor: z.string().max(96).nullable(),
    isIn: z.boolean(),
    note: z.string().trim().max(120, 'Keep the note under 120 characters').transform((n) => n || null),
  })
  .refine((c) => (c.championship.endsWith('singlehanded') ? !!c.sailor : c.teamId !== null), { message: 'Choose who it is' })
export type ChampionshipCorrectionInput = z.infer<typeof championshipCorrectionInput>

/** Who came to a practice. Anyone left out has no mark. `version` is the one the manager was looking at. */
export const hubAttendanceInput = z.object({
  version: z.number().int().min(0),
  marks: z
    .array(z.object({ person: personKey, mark: z.enum(ATTENDANCE_MARKS) }))
    .min(1, 'Mark at least one person')
    .max(500)
    .refine((marks) => new Set(marks.map((m) => m.person)).size === marks.length, 'Someone is marked twice'),
})
export type HubAttendanceInput = z.infer<typeof hubAttendanceInput>

/** A car for an event. `driver` is someone on the roster, `driverName` someone who isn't, and neither: no driver yet. */
export const hubCarInput = z.object({
  /** Whose it is. Null for one that's nobody's, such as a rental, which then has a name. */
  owner: personKey.nullable(),
  name: optionalText(80),
  driver: personKey.nullable(),
  driverName: optionalText(80),
  seats: z.number('Give the number of seats').int('Give the number of seats').min(0, 'Give the number of seats').max(MAX_CAR_SEATS, `A car can have at most ${MAX_CAR_SEATS} seats`),
  /** Counted from the event's first day: -1 is the day before. */
  leavesDay: z.number().int().min(-MAX_DAYS_EARLY, 'That day is too long before the event').max(60),
  leavesAt: time.nullable(),
  leavesFrom: optionalText(255),
  note: optionalText(500),
})
export type HubCarInput = z.infer<typeof hubCarInput>
/** Only what changed, so that two people editing a car don't undo each other. */
export const hubCarChangeInput = hubCarInput.partial()
export type HubCarChangeInput = z.infer<typeof hubCarChangeInput>

/** Put someone in a car, note that they don't need one ('own'), or neither (null). */
export const hubRideInput = z.object({
  person: personKey,
  to: z.union([z.object({ car: id, drives: z.boolean() }), z.literal('own')]).nullable(),
})
export type HubRideInput = z.infer<typeof hubRideInput>

/** Copy the cars of an earlier event, with or without the people in them. */
export const hubCopyCarsInput = z.object({ from: id, people: z.boolean() })

/**
 * What of a sailor's stats to show, from the address of the page. Anything that isn't a choice counts as not
 * chosen, so that an old or mistyped link still opens.
 */
const slug = z.string().min(1).max(96).optional().catch(undefined)
export const sailorStatsQuery = z.object({
  racing: z.enum(RACING_KINDS).optional().catch(undefined),
  season: z.string().regex(/^[fs]\d{2}$/).optional().catch(undefined),
  role: z.enum(PAIR_SEATS).optional().catch(undefined),
  division: z.enum(DIVISION_GROUPS).optional().catch(undefined),
  wind: z.enum(WIND_GROUPS).optional().catch(undefined),
  venue: slug,
  partner: slug,
  opponent: slug,
})
