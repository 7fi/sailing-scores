import { sailorAtRegatta } from '../../../../../db/queries/sailorRacing'

/** One regatta a sailor sailed: who with, how it went and every race. For opening a row of their results. */
export default defineEventHandler(async (event) => {
  const found = await sailorAtRegatta(requireParam(event, 'slug'), requireParam(event, 'season'), requireParam(event, 'regatta'))
  if (!found) notFound('Regatta')
  return found
})
