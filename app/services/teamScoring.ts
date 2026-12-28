/** Running a team racing regatta: rounds and pairings, results, penalties on a team's record, ties, and places set by hand. The rest is in scoring.ts. */
import type { TeamRaceInput } from '~~/shared/scoring/teamRace'
import type { SetPlacesInput, TeamPenaltyInput, TeamRoundChanges, TeamRoundInput, TieOrderInput } from '~~/shared/validation/schemas'
import type { RegattaKey } from './regattas'

const path = (r: RegattaKey) => `/api/manage/regattas/${r.season}/${r.slug}`

/** Add a round after the others, with its races if it's a round robin or a sail-off. */
export const addRound = (r: RegattaKey, body: TeamRoundInput) => $fetch(`${path(r)}/rounds`, { method: 'POST', body })

export const updateRound = (r: RegattaKey, id: number, body: TeamRoundChanges) => $fetch(`${path(r)}/rounds/${id}`, { method: 'PUT', body })

export const deleteRound = (r: RegattaKey, id: number) => $fetch(`${path(r)}/rounds/${id}`, { method: 'DELETE' })

/** Swap a round that hasn't started with the one before (-1) or after it (1). */
export const moveRound = (r: RegattaKey, id: number, by: 1 | -1) => $fetch(`${path(r)}/rounds/${id}/move`, { method: 'POST', body: { by } })

export const addTeamRace = (r: RegattaKey, roundId: number, entryIds: [number, number]) =>
  $fetch(`${path(r)}/rounds/${roundId}/races`, { method: 'POST', body: { entryIds } })

/** Put a round's races that haven't been sailed in this order. */
export const orderTeamRaces = (r: RegattaKey, roundId: number, raceIds: number[]) =>
  $fetch(`${path(r)}/rounds/${roundId}/order`, { method: 'PUT', body: { raceIds } })

export const deleteTeamRace = (r: RegattaKey, id: number) => $fetch(`${path(r)}/team-races/${id}`, { method: 'DELETE' })

/** Save a race's result. Gives up after 20 seconds, since a weak signal can leave a request hanging. Saving it twice does no harm. */
export const saveTeamRace = (r: RegattaKey, id: number, body: TeamRaceInput) =>
  $fetch(`${path(r)}/team-races/${id}/result`, { method: 'PUT', body, timeout: 20_000, retry: 0 })

/** Make a race one that hasn't been sailed. */
export const clearTeamRace = (r: RegattaKey, id: number) => $fetch(`${path(r)}/team-races/${id}/result`, { method: 'DELETE' })

export const addTeamPenalty = (r: RegattaKey, body: TeamPenaltyInput) => $fetch(`${path(r)}/team-penalties`, { method: 'POST', body })

export const removeTeamPenalty = (r: RegattaKey, id: number) => $fetch(`${path(r)}/team-penalties/${id}`, { method: 'DELETE' })

/** How many teams go on from here, which is where a tie calls for a sail-off. */
export const setQualifyingPlaces = (r: RegattaKey, places: number | null) => $fetch(`${path(r)}/qualifying`, { method: 'PUT', body: { places } })

/** Set the order of tied teams, or go back to what the rules say. */
export const setTieOrder = (r: RegattaKey, body: TieOrderInput) => $fetch(`${path(r)}/tie-order`, { method: 'PUT', body })

/** Give teams places whatever the rules say, in place of any set before. */
export const setPlaces = (r: RegattaKey, body: SetPlacesInput) => $fetch(`${path(r)}/places`, { method: 'PUT', body })
