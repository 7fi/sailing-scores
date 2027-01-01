import { z } from 'zod'

/** Whether visits from this browser are counted, from the switch on the privacy page. */
export default defineEventHandler(async (event) => {
  const { count } = await readInput(event, z.object({ count: z.boolean() }))
  setVisitor(event, count)
  return { count }
})
