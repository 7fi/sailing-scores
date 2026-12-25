/**
 * Shapes returned by the public API (server/api). Shared so pages and components
 * can type their props without importing server code.
 */
import type { Division, FinishCode } from '../scoring'
import type { Rotation } from '../scoring/rotation'

export type RegattaStatus = 'scheduled' | 'in_progress' | 'final'
export type RegattaType =
  | 'championship'
  | 'conference_championship'
  | 'intersectional'
  | 'two_conference'
  | 'conference'
  | 'promotional'
  | 'personal'
  | 'fundamental'
  | 'regional'
  | 'cross_regional'
  | 'showcase'
  | 'scrimmage'

/** Enough of a team to link to it and show its burgee (served at /burgees/{slug}). */
export interface TeamRef {
  slug: string
  schoolName: string
}

/** What a regatta looks like in any list (home, season, venue, team pages). */
export interface RegattaSummary {
  id: number
  slug: string
  season: string
  name: string
  startDate: string
  endDate: string
  status: RegattaStatus
  type: RegattaType
  scoring: 'standard' | 'combined'
  participant: 'coed' | 'women'
  divisionCount: number
  entryCount: number
  racesCounted: number
  /** Coordinates are null for venues whose location isn't set. */
  venue: { slug: string; name: string; latitude: number | null; longitude: number | null } | null
  boatClass: string | null
  hosts: TeamRef[]
  /** Team in first place, once scores exist. */
  leader: TeamRef | null
}

/** The public Rotation page. */
export interface RegattaRotation {
  regatta: RegattaSummary
  /** Alphabetical, the default sail order. */
  entries: { id: number; name: string; team: TeamRef }[]
  rotation: Rotation
  /** Highest race number scored in each division; a division that hasn't raced is absent. */
  lastRaces: Partial<Record<Division, number>>
}

/** The public Notice board page. */
export interface RegattaNotices {
  regatta: RegattaSummary
  /** The board on techscore; null if nothing is posted. */
  boardUrl: string | null
  notices: RegattaNotice[]
}

export interface RegattaNotice {
  title: string
  /** The file on techscore; null if techscore no longer has it. */
  url: string | null
  /** The races it's about, if the host said: "Division A: 4". */
  races: string | null
  description: string | null
}

/** A boat the signed-in sailor sails at a regatta, for the top of its Rotation page. */
export interface MyBoat {
  entryId: number
  /** Null if it isn't known which division they sail in. */
  division: Division | null
  /** They're on the record of participation; otherwise it's just one of their team's boats. */
  confirmed: boolean
}

export interface HomeWeek {
  label: string
  saturday: string
  sunday: string
  /** Show the year with the dates: set for a fallback week from an earlier season. */
  withYear: boolean
  regattas: RegattaSummary[]
}

export interface StandingRow {
  entryId: number
  entryName: string
  team: TeamRef
  position: number | null
  points: number | null
  tiebreakNote: string | null
  divisions: Partial<Record<Division, { position: number; points: number; penaltyPoints: number; tiebreakNote: string | null }>>
}

export interface FullScores {
  races: { id: number; division: Division; number: number; counted: boolean }[]
  finishes: {
    raceId: number
    entryId: number
    place: number | null
    code: FinishCode | null
    points: number | null
    explanation: string | null
  }[]
  penalties: { entryId: number; division: Division; type: string; points: number; comment: string | null }[]
}

export interface RpRow {
  entryId: number
  division: Division
  role: 'skipper' | 'crew'
  sailor: { slug: string; name: string; gradYear: number | null }
  races: number[]
}

/** One sailor on a team's roster for a season, with what they sailed for the team that season. */
export interface RosterRow {
  slug: string
  name: string
  gradYear: number | null
  regattas: number
  skipperRaces: number
  crewRaces: number
}

export interface TeamListItem {
  slug: string
  schoolName: string
  nickname: string
  city: string | null
  state: string | null
  conference: { slug: string; abbreviation: string; name: string } | null
  /** Sailed in either of the two latest seasons that have had a regatta. */
  recent: boolean
}

export interface TeamRegatta {
  regatta: RegattaSummary
  entries: {
    name: string
    position: number | null
    points: number | null
    divisions: Partial<Record<Division, { position: number; points: number }>>
  }[]
}

export interface SailorResult {
  regatta: { slug: string; season: string; name: string; startDate: string; status: RegattaStatus; entryCount: number }
  entryName: string
  team: TeamRef
  division: Division
  role: 'skipper' | 'crew'
  /** Races this sailor sailed in this boat, with the boat's points in each. */
  races: { number: number; points: number | null }[]
  divisionPosition: number | null
  overallPosition: number | null
}

/** A team next to another in the standings, and the points between them (always >= 0). */
export interface StandingNeighbor {
  team: TeamRef
  entryName: string
  position: number | null
  points: number
  gap: number
}

/** Where an entry stands, overall or in one division, with the teams just ahead and behind. */
export interface Placing {
  position: number | null
  points: number | null
  of: number
  ahead: StandingNeighbor | null
  behind: StandingNeighbor | null
}

/** People who sailed a boat together, and the races they did it in. */
export interface Lineup {
  races: number[]
  /** Skipper first. `own` marks the sailor this is about: whose profile it is, or anyone you follow. */
  sailors: { slug: string; name: string; gradYear: number | null; role: 'skipper' | 'crew'; own: boolean }[]
}

/** The boat a sailor sailed in at a regatta, in one division. */
export interface SailorBoat {
  division: Division
  /** Everyone who sailed the boat, by who sailed together: the `own` sailors' lineups first, then by race. */
  lineups: Lineup[]
  /** Every race the boat has scored; `aboard` marks the ones an `own` sailor sailed. */
  races: { number: number; points: number | null; code: FinishCode | null; counted: boolean; aboard: boolean }[]
  standing: Placing | null
}

/** A sailor's regatta as their profile tells it: who they sail with and how it's going. */
export interface SailorRegatta {
  regatta: RegattaSummary
  /** "Racing now", "This weekend", … for the current ones; null for older ones. */
  when: string | null
  team: TeamRef
  entryName: string
  /** False when the team is entered but hasn't said who sails yet: `boats` is then empty. */
  posted: boolean
  /** How many boats the team entered (when more than one, unposted standings are its best). */
  teamEntries: number
  boats: SailorBoat[]
  standing: Placing | null
}

/** /api/profiles/{slug}/racing */
export interface SailorRacing {
  /** The two weeks `current` covers, e.g. ["This weekend", "Next weekend"]. */
  weeks: [string, string]
  /** Regattas in those weeks: racing now first, then by date. */
  current: SailorRegatta[]
  /** The latest regattas sailed before those. */
  recent: SailorRegatta[]
}

export interface SearchResults {
  regattas: { name: string; season: string; slug: string; startDate: string }[]
  teams: (TeamRef & { nickname: string })[]
  sailors: { name: string; slug: string; team: TeamRef | null; gradYear: number | null }[]
  venues: { name: string; slug: string; city: string | null }[]
}

// ---------------------------------------------------------------- accounts and management (/api/me, /api/manage)

export type ManagerRole = 'coach' | 'captain' | 'manager'

/** The signed-in user and what they can manage. `user` is null when signed out. */
export interface Me {
  user: { id: string; name: string; email: string } | null
  isAdmin: boolean
  teams: (TeamRef & { role: ManagerRole })[]
  /** The sailor record this user has claimed. */
  sailor: { slug: string; name: string } | null
  /** A claim waiting for a team manager. */
  claim: { sailor: { slug: string; name: string } } | null
  /** Teams whose private hub (shared/types/hub.ts) this user can open. */
  hubs: TeamRef[]
  /** Slugs of the sailors they follow, so any list of sailors can offer to follow or unfollow. */
  following: string[]
}

export interface ClaimToReview {
  id: number
  sailor: { slug: string; name: string; gradYear: number | null; team: TeamRef | null }
  user: { name: string; email: string }
  createdAt: string
}

export interface AccountOverview {
  /** The season `regattas` is from: the one asked for, else the latest the user scores in (null if none). */
  season: string | null
  /** Seasons in which the user scores any regatta, newest first. */
  seasons: { slug: string; name: string; regattaCount: number }[]
  /** Regattas in `season` this user scores or that a team they manage hosts, newest first. */
  regattas: RegattaSummary[]
  claims: ClaimToReview[]
}

/** Lists for the regatta form. */
export interface ManageOptions {
  venues: { id: number; name: string; city: string | null }[]
  boatClasses: { id: number; name: string; crewCount: number }[]
  teams: (TeamRef & { id: number; conference: string | null })[]
}

export interface RegattaAccess {
  admin: boolean
  /** Edit details, entries, finishes and penalties; finalize. */
  score: boolean
  /** Entries whose RP this user may edit. */
  rpEntryIds: number[]
}

export interface ManageFinish {
  division: Division
  number: number
  entryId: number
  place: number | null
  code: FinishCode | null
  assignedPoints: number | null
  points: number | null
}

export interface ManageRegatta {
  regatta: RegattaSummary
  access: RegattaAccess
  details: {
    name: string
    startDate: string
    endDate: string
    venueId: number | null
    boatClassId: number | null
    scoring: 'standard' | 'combined'
    divisionCount: number
    participant: 'coed' | 'women'
    type: RegattaType
    hostTeamIds: number[]
  }
  finalizedAt: string | null
  entries: { id: number; name: string; team: TeamRef & { id: number } }[]
  scorers: { userId: string; name: string; email: string }[]
  races: { division: Division; number: number; counted: boolean }[]
  finishes: ManageFinish[]
  penalties: { id: number; entryId: number; division: Division; type: string; points: number; comment: string | null }[]
  standings: StandingRow[]
  rotation: Rotation
}

export interface ManageRp {
  entry: { id: number; name: string; team: TeamRef }
  /** Crews per boat, or null when the regatta has no boat class (then any number is allowed). */
  crewCount: number | null
  /** Race numbers sailed in each division. */
  races: Partial<Record<Division, number[]>>
  roster: { id: number; name: string; gradYear: number | null }[]
  lines: Partial<Record<Division, { sailorId: number; role: 'skipper' | 'crew'; races: number[] }[]>>
}

export interface TeamManagers {
  managers: { userId: string; name: string; email: string; role: ManagerRole }[]
}

export interface ManageRoster {
  season: { slug: string; name: string }
  seasons: { slug: string; name: string }[]
  roster: { id: number; slug: string; name: string; gradYear: number | null; claimed: boolean; races: number }[]
  /** The team's sailors who aren't on this season's roster. */
  others: { id: number; slug: string; name: string; gradYear: number | null }[]
}

// ---------------------------------------------------------------- venues

/** A regatta named in a venue row: the last one sailed there or the next one coming. */
export interface VenueRegattaRef {
  season: string
  slug: string
  name: string
  startDate: string
  endDate: string
  status: RegattaStatus
}

/** One row of /venues. */
export interface VenueListItem {
  slug: string
  name: string
  city: string | null
  state: string | null
  latitude: number | null
  longitude: number | null
  regattaCount: number
  /** The team that has hosted the most regattas there. */
  topHost: TeamRef | null
  last: VenueRegattaRef | null
  next: VenueRegattaRef | null
}

export interface VenueDetails {
  slug: string
  name: string
  address: string | null
  city: string | null
  state: string | null
  latitude: number | null
  longitude: number | null
}

// ---------------------------------------------------------------- profiles and following

/** A person in a list: a sailor record or an account, linked by its profile slug. */
export interface ProfileRef {
  slug: string
  name: string
  team: TeamRef | null
}

/**
 * /profile/{slug}: a sailor record, with results. For an account that hasn't claimed one, only its
 * owner gets this (on /profile). Nothing private: no email, nor who follows whom.
 */
export interface PublicProfile {
  slug: string
  kind: 'sailor' | 'account'
  name: string
  gradYear: number | null
  team: TeamRef | null
  /** Sailor records only: someone has linked it to an account. */
  claimed: boolean
  admin: boolean
  manages: (TeamRef & { role: ManagerRole })[]
  results: SailorResult[]
  /** Regattas this account is a scorer of, newest first. */
  scoring: RegattaSummary[]
  viewer: { self: boolean }
}

/** /profile: the signed-in user's own details, including the private ones. */
export interface MyProfile {
  slug: string
  email: string
  firstName: string
  lastName: string
  gradYear: number | null
  /** Edits also rename the claimed sailor record and set its class year. */
  hasSailor: boolean
  /** Sailors they follow. */
  following: ProfileRef[]
}

/**
 * A team's regatta in one line, with the sailors the user follows: those who sailed it or, before
 * the team has said who sails, those who might.
 */
export interface FollowedEntry {
  regatta: RegattaSummary
  /** "Racing now", "This weekend", … for the current ones; null for older ones. */
  when: string | null
  /** False when the team hasn't said who sails yet. */
  posted: boolean
  team: TeamRef
  /** The entry's place, or the team's best while `posted` is false. */
  position: number | null
  sailors: { slug: string; name: string }[]
}

/** A page of regattas already sailed, newest first. */
export interface FollowedRecent {
  regattas: SailorRegatta[]
  /** `skip` for the next page; null on the last. */
  next: number | null
}

/** /api/me/following */
export interface FollowingFeed {
  people: (ProfileRef & { gradYear: number | null; lastSailed: string | null })[]
  /** The two weeks `current` and `unposted` cover, e.g. ["This weekend", "Next weekend"]. */
  weeks: [string, string]
  /** Regattas in those weeks they're sailing in: racing now first, then by date. */
  current: SailorRegatta[]
  /** Regattas in those weeks their teams are entered in without having said who sails. */
  unposted: FollowedEntry[]
  recent: FollowedRecent
}

/** The signed-in part of the home page. */
export interface HomeFeed {
  /** The user's own sailing, if they have claimed a sailor. */
  results: SailorResult[]
  /** The latest regattas of the sailors they follow, this week's first. */
  following: FollowedEntry[]
  /** Regattas they score or their team hosts: upcoming first, then the latest. */
  scoring: RegattaSummary[]
}

/** /admin/users */
export interface AdminUser {
  id: string
  name: string
  email: string
  createdAt: string
  admin: boolean
  teams: (TeamRef & { role: ManagerRole })[]
  sailor: { slug: string; name: string } | null
}

// ---------------------------------------------------------------- merging sailors (/admin/sailors)

/** One sailor record, with enough to tell whether another is the same person. */
export interface SailorRecord {
  id: number
  slug: string
  name: string
  gradYear: number | null
  gender: 'M' | 'F' | 'X' | null
  /** Linked to an account. */
  claimed: boolean
  team: TeamRef | null
  regattaCount: number
  /** Season slugs of their first and latest regattas; null if they haven't raced. */
  firstSeason: string | null
  lastSeason: string | null
}

/**
 * Why records look like one person. All share a name; `school`: the same class year and a school in
 * common, `transfer`: the same class year at different schools, `year`: class years that differ or are missing.
 */
export type DuplicateKind = 'school' | 'transfer' | 'year'

export interface DuplicateGroup {
  kind: DuplicateKind
  /** The one to keep first, unless someone picks another. */
  records: SailorRecord[]
}

export interface MergedSailor {
  id: number
  slug: string
  name: string
  gradYear: number | null
  team: TeamRef | null
  into: { slug: string; name: string; gradYear: number | null; team: TeamRef | null }
  /** null: from the command line. */
  mergedBy: string | null
  mergedAt: string
}

export interface MergePreview {
  keep: SailorRecord
  merge: SailorRecord
  /** The sailor they'd become. */
  result: { name: string; gradYear: number | null }
  /** Why they can't be merged. */
  problems: string[]
  /** Reasons to think twice. */
  warnings: string[]
}

export interface MergeOutcome {
  merged: number[]
  failed: { id: number; error: string }[]
}
