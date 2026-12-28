import { TEAM_RACE_BOATS, givesPoints, type TeamRaceInput } from '../scoring/teamRace'

/** What's wrong with one team race's result, in words. The race editor checks it as it's typed in, and the server on saving. */
export function validateTeamRace({ sides, decided, note }: TeamRaceInput): string[] {
  const boats = sides.flatMap((s) => s.boats)
  const errors: string[] = []
  if (new Set(boats.map((b) => b.place)).size !== TEAM_RACE_BOATS) errors.push(`Give each boat a different place from 1 to ${TEAM_RACE_BOATS}.`)
  if (boats.some((b) => givesPoints(b.code) && b.points == null)) errors.push('Enter the points the boat with BKD or RDG was given.')
  if (boats.some((b) => b.code === 'PEN' && !b.points)) errors.push('Enter how many points PEN adds.')
  if (boats.some((b) => !b.code && b.points)) errors.push('Choose a code for the boat with points.')
  if (decided && !note?.trim()) errors.push('Say in the note why the winner was decided by hand.')
  return errors
}
