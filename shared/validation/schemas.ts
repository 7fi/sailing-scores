/**
 * Request bodies for /api/me and /api/manage. The server validates with these;
 * pages import only the inferred types.
 */
import { z } from 'zod'
import { ROTATION_STYLES } from '../scoring/rotation'
import { DIVISIONS, PENALTY_CODES, REDRESS_CODES } from '../scoring/types'
import { MANAGER_ROLES, REGATTA_TYPES, TEAM_PENALTY_TYPES } from './constants'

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
    participant: z.enum(['coed', 'women']),
    type: z.enum(REGATTA_TYPES),
    hostTeamIds: z.array(id).min(1, 'Choose at least one host').max(8),
  })
  .refine((r) => r.endDate >= r.startDate, { message: 'The end date is before the start date', path: ['endDate'] })
export type RegattaInput = z.infer<typeof regattaInput>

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
export const rpInput = z.object({ divisions: z.partialRecord(division, z.array(rpLine).max(40)) })
export type RpInput = z.infer<typeof rpInput>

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

/** The signed-in user's own details. A claimed sailor is renamed with the account. */
export const myProfileInput = z.object({
  firstName: z.string().trim().min(1, 'Enter a first name').max(64),
  lastName: z.string().trim().max(64),
  gradYear: z.number().int().min(1950, 'Class year is 1950–2100').max(2100, 'Class year is 1950–2100').nullable(),
})
export type MyProfileInput = z.infer<typeof myProfileInput>

/** A place from the weather search, saved by its GeoNames id (the id is in the URL). */
export const savedPlaceInput = z.object({
  name: z.string().trim().min(1, 'The place needs a name').max(200),
  admin1: z.string().trim().max(200).nullable(),
  country: z.string().trim().max(100).nullable(),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/, 'Use a two-letter country code')
    .nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})
export type SavedPlaceInput = z.infer<typeof savedPlaceInput>
