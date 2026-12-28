/**
 * Request bodies for /api/me and /api/manage. The server validates with these;
 * pages import only the inferred types.
 */
import { z } from 'zod'
import { ROTATION_STYLES } from '../scoring/rotation'
import { DIVISIONS, PENALTY_CODES, REDRESS_CODES } from '../scoring/types'
import { isIsoDate } from '../utils/calendar'
import { HUB_EVENT_KINDS, MANAGER_ROLES, MESSAGE_MAX, NOTIFICATION_KINDS, PAIR_SEATS, REGATTA_TYPES, RSVP_ANSWERS, TEAM_PENALTY_TYPES } from './constants'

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
    scoring: z.enum(['standard', 'combined']),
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

export const rotationInput = z.object({
  style: z.enum(ROTATION_STYLES),
  racesPerSet: z.number().int().min(1, 'Rotate at least every race').max(20, 'Rotate at least every 20 races'),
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

export const rosterAddInput = z.union([
  z.object({ season: z.string(), sailorIds: z.array(id).min(1).max(100) }),
  z.object({
    season: z.string(),
    firstName: z.string().trim().min(1).max(64),
    lastName: z.string().trim().min(1).max(64),
    gradYear: z.number().int().min(1950).max(2100).nullable(),
    gender: z.enum(['M', 'F', 'X']).nullable(),
  }),
])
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

/** The signed-in user's own details. A claimed sailor is renamed with the account. */
export const myProfileInput = z.object({
  firstName: z.string().trim().min(1, 'Enter a first name').max(64),
  lastName: z.string().trim().max(64),
  gradYear: z.number().int().min(1950, 'Class year is 1950–2100').max(2100, 'Class year is 1950–2100').nullable(),
})
export type MyProfileInput = z.infer<typeof myProfileInput>

/** Turn one kind of notification on or off, or all of them. */
export const notificationInput = z.object({ kind: z.enum([...NOTIFICATION_KINDS, 'all']), on: z.boolean() })
export type NotificationInput = z.infer<typeof notificationInput>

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
