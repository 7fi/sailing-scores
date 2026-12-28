import { championshipCorrectionInput } from '../../../../../shared/validation/schemas'
import { correctionSailor, saveCorrection, teamExists } from '../../../../db/queries/championships'

/** Site admins: say someone has a place at a championship, or isn't going. */
export default defineEventHandler(async (event) => {
  const user = await requireAdmin(event)
  const input = await readInput(event, championshipCorrectionInput)
  if (input.championship.endsWith('singlehanded')) {
    const sailor = await correctionSailor(input.sailor!)
    if (!sailor) fail(422, "That sailor isn't here anymore, perhaps merged into another record.")
    if (!sailor.team_id) fail(422, "That sailor isn't on a team.")
    await saveCorrection({ ...input, teamId: sailor.team_id, sailorId: sailor.id }, user.id)
  } else {
    if (!(await teamExists(input.teamId!))) fail(422, "That team isn't here anymore.")
    await saveCorrection({ ...input, teamId: input.teamId!, sailorId: null }, user.id)
  }
  return { ok: true }
})
