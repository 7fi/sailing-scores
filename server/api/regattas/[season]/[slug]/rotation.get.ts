import { regattaRotation } from '../../../../db/queries/rotations'

/** Which boat each team sails in each race. Public, like the scores. */
export default defineEventHandler(async (event) => {
  const regatta = await regattaPage(event)
  return regattaRotation(regatta)
})
