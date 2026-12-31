import type { RegattaHistory } from '../../../../../shared/types/api'
import { editionResults } from '../../../../db/queries/history'

/** How the same event went in every year it's here, this one included once it's over. */
export default defineEventHandler(async (event): Promise<RegattaHistory> => {
  const regatta = await regattaPage(event)
  const [others, events] = await Promise.all([otherYears(regatta.id), useEvents()])
  return { regatta, named: !events.isBig(regatta.id), editions: await editionResults(regatta.status === 'final' ? [regatta, ...others] : others) }
})
