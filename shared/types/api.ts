/**
 * Shapes returned by the public API (server/api). Shared so pages and components
 * can type their props without importing server code.
 */
import type { ChampionshipKey } from '../championships/names'
import type { Division, FinishCode } from '../scoring'
import type { Rotation } from '../scoring/rotation'
import type { TeamRaceInput } from '../scoring/teamRace'
import type { RegattaMinimum, SetPlace, TeamTie } from '../scoring/teamRanking'
import type { RankingList, SailorList } from '../utils/rankings'
import type { NOTIFICATION_KINDS } from '../validation/constants'
import type { AlsoSailing } from '../validation/rp'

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

/** Fleet racing with divisions scored apart or together, or team racing (3 boats against 3). */
export type Scoring = 'standard' | 'combined' | 'team'

/** Who won a team race; null until it's sailed. */
export type TeamRaceResult = 'team1' | 'team2' | 'tie'

/** Enough of a team to link to it and show its burgee (served at /burgees/{slug}). */
export interface TeamRef {
  slug: string
  schoolName: string
}

/** The one sailor of an entry at a singlehanded regatta. */
export interface EntrySailor {
  slug: string
  name: string
  gradYear: number | null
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
  scoring: Scoring
  participant: 'coed' | 'women'
  /** Always 3 in team racing: the boats each team sails in a race. */
  divisionCount: number
  /** One division of boats with one sailor in each, so an entry is a person. A school can have several. */
  singlehanded: boolean
  entryCount: number
  racesCounted: number
  /** Coordinates are null for venues whose location isn't set. */
  venue: { slug: string; name: string; latitude: number | null; longitude: number | null } | null
  boatClass: string | null
  hosts: TeamRef[]
  /** Team in first place, once scores exist. */
  leader: TeamRef | null
}

/** Races won, lost and tied in team racing. A penalty can take off half a win, or more wins than a team has. */
export interface TeamRecord {
  wins: number
  losses: number
  ties: number
}

/** A race between two of a regatta's teams, three boats each. The first team is `team1` in `result`. */
export interface TeamRace {
  number: number
  /** Which of the regatta's rounds it's in, by index. */
  round: number
  entryIds: [number, number]
  result: TeamRaceResult | null
  /** Where each team's boats finished, as "1-2-5". */
  places: [string | null, string | null]
  /** Codes each team's boats were scored: "DNF", or "DNS,DNS,DNS". */
  codes: [string | null, string | null]
  /** The scorer's, such as why the umpires gave the race to the other team. */
  note?: string | null
}

/** Everything about a team racing regatta besides its teams and sailors. */
export interface TeamRacing {
  /**
   * In sailing order. `counted` is false for a sail-off, which breaks a tie but isn't in the teams' records, and for a
   * round that `ended` with too few of its races sailed.
   */
  rounds: { name: string; counted: boolean; ended?: boolean }[]
  /** In order of number, with those still to sail. */
  races: TeamRace[]
  /** Already in the results. `race` is a race's number, or "All" for one on the team's record. */
  penalties: { entryId: number; race: string; type: string; amount: string; comment: string | null }[]
}

/** One of a team's three boats in a race. */
export interface TeamRaceBoat {
  sail: string | null
  color: string | null
}

/** A race in a team racing rotation. */
export interface TeamRotationRace extends TeamRace {
  flight: number | null
  /** The boat class, at a regatta that sails several. */
  boat: string | null
  boats: [TeamRaceBoat[], TeamRaceBoat[]] | null
}

/** The public Rotation page. */
export interface RegattaRotation {
  regatta: RegattaSummary
  /** Alphabetical, the default sail order. */
  entries: { id: number; name: string; team: TeamRef; sailor?: EntrySailor | null }[]
  /** Null for team racing, which has `teamRacing` instead. */
  rotation: Rotation | null
  teamRacing: { rounds: TeamRacing['rounds']; races: TeamRotationRace[]; fromTechscore: boolean } | null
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
  /** Singlehanded only: who it is, or null if that isn't known yet. */
  sailor?: EntrySailor | null
  position: number | null
  points: number | null
  tiebreakNote: string | null
  divisions: Partial<Record<Division, { position: number; points: number; penaltyPoints: number; tiebreakNote: string | null }>>
  /** Team racing only, and in place of `points`: the team's record, as techscore publishes it. */
  record?: TeamRecord
  /** Team racing only: the part of the ranking the team is in, from 1, where the fleet was split up. */
  group?: number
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

/** One of a team's skippers or crews: what they sailed for it in that role this season, and where they ranked. */
export interface TeamSailor {
  sailor: SailorRef
  gradYear: number | null
  regattas: number
  races: number
  /** Among all of the country's. Null without enough races in the 12 months before, or without rankings then. */
  position: number | null
  rating: number | null
}

/** A team's sailors in one season, and its rankings, all as of one day. */
export interface TeamRoster {
  /** Best first. Someone who does both is in both. */
  skippers: TeamSailor[]
  crews: TeamSailor[]
  /** On the roster without having raced yet. */
  others: SailorRef[]
  /** Null for a season from before there were rankings. */
  rankings: TeamRankings | null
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
    /** Singlehanded only. */
    sailor?: EntrySailor | null
    position: number | null
    points: number | null
    divisions: Partial<Record<Division, { position: number; points: number }>>
    /** Team racing only. */
    record?: TeamRecord
  }[]
}

export interface SailorResult {
  regatta: { slug: string; season: string; name: string; startDate: string; status: RegattaStatus; entryCount: number; singlehanded: boolean }
  entryName: string
  team: TeamRef
  /** Null where there's only one, and in team racing, where teams don't keep to one boat. */
  division: Division | null
  role: 'skipper' | 'crew'
  /** Team racing only: how the team did in this sailor's races, leaving out sail-offs. */
  record?: TeamRecord
  /** Races this sailor sailed in this boat, with the boat's points in each. */
  races: { number: number; points: number | null; code: FinishCode | null }[]
  /** Who else was in the boat, and in which of those races. Nobody when they sailed alone, or it isn't on record. */
  lineups: Lineup[]
  /** Team racing only: the same races, against whom and how they went. */
  teamRaces?: SailorTeamRacing['races']
  /** Null without a division. */
  divisionPosition: number | null
  overallPosition: number | null
}

/** A team next to another in the standings, and the points between them (always >= 0). */
export interface StandingNeighbor {
  team: TeamRef
  entryName: string
  sailor?: EntrySailor | null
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

/** A sailor's regatta in team racing: the pairs they sailed in, and every race of their team's. */
export interface SailorTeamRacing {
  /** The team's record, once there's a ranking. */
  record: TeamRecord | null
  /** The team's record in the `own` sailors' races, leaving out sail-offs. */
  ownRecord: TeamRecord
  /** Pairs with any of the `own` sailors. */
  lineups: Lineup[]
  /** `aboard` marks races an `own` sailor sailed. */
  races: {
    number: number
    round: string
    counted: boolean
    opponent: { team: TeamRef; entryName: string }
    result: 'win' | 'loss' | 'tie' | null
    places: string | null
    aboard: boolean
  }[]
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
  /** Empty in team racing, which has `teamRacing`. */
  boats: SailorBoat[]
  /** In team racing it has no points, and no teams ahead or behind. */
  standing: Placing | null
  teamRacing?: SailorTeamRacing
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
  /** How many there are of each, of which the lists have the first few. */
  totals: Record<SearchKind, number>
}

export type SearchKind = 'regattas' | 'teams' | 'sailors' | 'venues'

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
  /** Sailor claims waiting for this user to decide, by the sailor's team (null: none). */
  claimsWaiting: { team: string | null; count: number }[]
  /** This site can send email: without it there are no password resets or notifications to offer. */
  canEmail: boolean
}

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

/** The signed-in user's choices about notifications. */
export interface NotificationSettings {
  email: string
  /** They've followed a link we sent to `email`. Until then nothing but account emails goes there. */
  confirmed: boolean
  /** False once they've turned everything off, which leaves `kinds` as they were. */
  on: boolean
  kinds: Record<NotificationKind, boolean>
}

/** What an unsubscribe link is for. */
export interface UnsubscribeLink {
  kind: NotificationKind
  /** It's off already, by itself or with everything else. */
  off: boolean
  allOff: boolean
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
  /** The regatta on techscore, for one copied from there. Only its rotation can be changed here. */
  techscoreUrl: string | null
  details: {
    name: string
    startDate: string
    endDate: string
    venueId: number | null
    boatClassId: number | null
    scoring: Scoring
    divisionCount: number
    singlehanded: boolean
    participant: 'coed' | 'women'
    type: RegattaType
    hostTeamIds: number[]
  }
  finalizedAt: string | null
  entries: { id: number; name: string; team: TeamRef & { id: number }; sailor?: EntrySailor | null }[]
  scorers: { userId: string; name: string; email: string }[]
  races: { division: Division; number: number; counted: boolean }[]
  finishes: ManageFinish[]
  penalties: { id: number; entryId: number; division: Division; type: string; points: number; comment: string | null }[]
  standings: StandingRow[]
  /** Fleet racing's. A team racing regatta has its boats in `teamRacing`. */
  rotation: Rotation
  teamRacing: ManageTeamRacing | null
}

/** Everything a TeamRacing has, with what the scorer needs to change it. */
export interface ManageTeamRacing {
  rounds: { id: number; name: string; sailOff: boolean; counted: boolean; ended: boolean; placesFrom: number | null }[]
  races: ManageTeamRace[]
  penalties: (TeamRacing['penalties'][number] & { id: number })[]
  /** Teams the rules leave level or want a sail-off between. */
  ties: TeamTie[]
  minimum: RegattaMinimum
  /** How many teams go on to another round or regatta. */
  qualifyingPlaces: number | null
  /** Places set by hand, whatever the rules say. */
  setPlaces: SetPlace[]
}

export interface ManageTeamRace extends TeamRotationRace {
  id: number
  /** What the scorer entered; null until it's sailed. */
  entered: TeamRaceInput | null
}

export interface ManageRp {
  entry: { id: number; name: string; team: TeamRef }
  /** Crews per boat, or null when the regatta has no boat class (then any number is allowed). */
  crewCount: number | null
  /** Race numbers sailed in each division. */
  races: Partial<Record<Division, number[]>>
  roster: { id: number; name: string; gradYear: number | null }[]
  lines: Partial<Record<Division, { sailorId: number; role: 'skipper' | 'crew'; races: number[] }[]>>
  /** Sailors on the roster who are down for another boat here, or for another regatta on the same days. */
  elsewhere: AlsoSailing[]
}

/** For naming the sailors at a singlehanded regatta. */
export interface ManageEntrySailors {
  /** Entries whose sailor this user may choose. */
  entries: { id: number; name: string; team: TeamRef; sailorId: number | null }[]
  /** Who can sail for each of those teams this season, by the team's slug. */
  rosters: Record<string, ManageRp['roster']>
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

// ---------------------------------------------------------------- rankings (ratings/README.md)

export interface SailorRef {
  slug: string
  name: string
}

/** A position in the latest rankings, for a line of text about a team or sailor. */
export interface Rank {
  list: RankingList
  position: number
}

/**
 * A place on a ranking and how sure it is. It's 80% sure that the true position is between `best` and
 * `worst`, and that the true rating is within `margin` of `rating`.
 */
export interface Ranked {
  position: number
  best: number
  worst: number
  rating: number
  margin: number
}

/** One row of a ranking: a team, a sailor or a pair. */
export interface RankingRow extends Ranked {
  /** Position in the rankings before, or null if they weren't in them. */
  previous: number | null
  /** They weren't in the rankings before, but were in earlier ones. */
  back: boolean
  team: TeamRef
  /** Abbreviation, such as NEISA. */
  conference: string | null
  /** Position on this list among its own conference. */
  conferencePosition: number
  /** Nobody on a team list, the skipper and then the crew on the pairs list. */
  sailors: SailorRef[]
  /** Races in the last 12 months, in this role or together. Null on a team list. */
  races: number | null
}

export interface RankingPage {
  /** The day it's from, or null if there are no rankings yet. */
  day: string | null
  /** The rankings before, which `previous` comes from. */
  previousDay: string | null
  /** Every day there are rankings for, oldest first. */
  days: string[]
  rows: RankingRow[]
}

/** Where a team or sailor stands on one list, now (or on a past day asked for) and in every ranking they've been in. */
export interface RankingRecord {
  list: RankingList
  /** Null when they weren't ranked then. */
  now: Ranked | null
  previous: number | null
  back: boolean
  /** How many were ranked on this list then. */
  of: number
  /** Oldest first. */
  history: (Ranked & { day: string })[]
}

export interface TeamRankings {
  /** The day everything here but `days` and the history is from. */
  day: string
  /** Every day there are rankings for, oldest first. */
  days: string[]
  records: RankingRecord[]
  pairs: { skipper: SailorRef; crew: SailorRef; position: number; rating: number; races: number }[]
}

/** A sailor's rating as a skipper or crew on one day. With too few races it has no position yet. */
export interface Rated {
  position: number | null
  best: number | null
  worst: number | null
  rating: number
  margin: number
}

/** What one regatta did to a sailor's rating when it was first counted, on `day`: how many points higher or lower it made it. */
export interface RatingChange {
  day: string
  regatta: { season: string; slug: string; name: string }
  points: number
}

/** A sailor's rankings as a skipper, as a crew or singlehanded. */
export interface SailorRole {
  list: SailorList
  /** In the latest rankings. Null when they aren't in them, as after graduating. */
  now:
    | (Rated & {
        /** In the last 12 months. */
        races: number
        team: TeamRef
        /** These add up to the rating, counting from 0 for crews and 1500 for the others. */
        parts: { own: number; team: number; skippers: number | null }
      })
    | null
  /** How many are ranked now. */
  of: number
  previous: number | null
  back: boolean
  /** Every ranking they've had a rating in, oldest first. */
  history: (Rated & { day: string })[]
  /** Oldest first. Only regattas since the rankings began. */
  changes: RatingChange[]
}

export interface SailorRankings {
  /** Every day there are rankings for, oldest first. */
  days: string[]
  /** The one they race more in first. */
  roles: SailorRole[]
  pairs: { partner: SailorRef; role: 'skipper' | 'crew'; position: number; races: number }[]
}

// ---------------------------------------------------------------- profiles and following

/** A person in a list: a sailor record or an account, linked by its profile slug. */
export interface ProfileRef {
  slug: string
  name: string
  team: TeamRef | null
}

/** Somewhere a sailor has raced. Fleet and team races both count, here and below. */
export interface SailorVenue {
  slug: string
  name: string
  regattas: number
  races: number
}

/** Someone a sailor has shared a boat with. */
export interface SailorPartner extends SailorRef {
  /** What they were in those races. Both, if they've swapped. */
  roles: ('skipper' | 'crew')[]
  races: number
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
  /** Where they've sailed and who with, most races first. */
  venues: SailorVenue[]
  partners: SailorPartner[]
  /** Regattas this account is a scorer of, newest first. */
  scoring: RegattaSummary[]
  /** Positions in the latest rankings. */
  ranks: Rank[]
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

// ---------------------------------------------------------------- national championships

/** A team in a championship, or its sailor where they sail alone. */
export interface ChampionshipPerson {
  team: TeamRef
  sailor: EntrySailor | null
}

/** "Won the NEISA championship", and the regatta it's about. */
export interface ChampionshipHow {
  text: string
  regatta?: VenueRegattaRef
}

export interface ChampionshipRow extends ChampionshipPerson {
  /**
   * What `how` rests on. `place`: a place by the order of finish; `passed`: one someone above didn't use;
   * `conference`: one of its conference's, whose results aren't here; `chosen`: picked by its conference;
   * `large`: picked by the committee; `noted`: said by a site admin. `finish` is only where it finished, which
   * by the rules doesn't say how it got in, and `open` is for a championship anyone could enter.
   */
  way: 'place' | 'passed' | 'conference' | 'chosen' | 'large' | 'noted' | 'finish' | 'open'
  how: ChampionshipHow[]
  semifinal: { half: 'Eastern' | 'Western' | null; place: number; regatta: VenueRegattaRef } | null
  final: number | null
  /** In the final without sailing a semifinal, where others did. */
  straight: boolean
}

export interface ChampionshipRegatta extends VenueRegattaRef {
  stage: 'final' | 'east' | 'west' | 'semifinal'
}

export interface Championship {
  key: ChampionshipKey
  name: string
  /**
   * `upcoming`: nobody has a place yet; `qualifying`: some have; `field`: everyone is known; `racing`;
   * `final`; `cancelled`; `missing`: it's over and its results aren't here.
   */
  state: 'upcoming' | 'qualifying' | 'field' | 'racing' | 'final' | 'cancelled' | 'missing'
  /** The championship's own regattas here, in the order they're sailed. */
  regattas: ChampionshipRegatta[]
  startDate: string | null
  endDate: string | null
  venue: RegattaSummary['venue']
  hosts: TeamRef[]
  winner: ChampionshipPerson | null
  /** How many places there are, when the rules say. */
  total: number | null
  /** Whether that year's rules are known. Without them, `how` only says where someone finished. */
  hasRule: boolean
  openEntry: boolean
  /** Everyone in it, or before that's known, everyone with a place so far. */
  rows: ChampionshipRow[]
  /** Regattas that still have places to give. */
  toCome: {
    conference: string | null
    places: number
    named: string
    regatta: (VenueRegattaRef & Pick<RegattaSummary, 'venue' | 'hosts'>) | null
  }[]
  /** Places a committee is still to give. */
  atLarge: { places: number; announced: string | null } | null
  /** First outside the places: of the field, or of the final. */
  missed: (ChampionshipPerson & { from: 'field' | 'final'; place: number; at: string; regatta: VenueRegattaRef })[]
  /** Who turned a place down, until the field is known. */
  notGoing: (ChampionshipPerson & { note: string | null })[]
  /** Conferences whose championship isn't here. */
  noResults: string[]
  /** Why it was called off. */
  why: string | null
  sources: { title: string; url: string }[]
}

export interface ChampionshipYear {
  /** The school year by its fall. */
  year: number
  /** Years with championships, newest first. */
  years: number[]
  championships: Championship[]
}

/** What a site admin put right: someone in before the championship is here, or a place turned down. */
export interface ChampionshipCorrection extends ChampionshipPerson {
  id: number
  key: ChampionshipKey
  conference: string | null
  isIn: boolean
  note: string | null
}

/** For the admin's form: the year as it is now, with what's been put right in it. */
export interface ManageChampionships extends ChampionshipYear {
  corrections: ChampionshipCorrection[]
}

/** The championships a team is in, in one season. */
export interface TeamNationals {
  /** The school year, for the link. */
  year: number
  championships: { key: ChampionshipKey; name: string; provisional: boolean; who: { sailor: EntrySailor | null; how: ChampionshipHow[] }[] }[]
}
