import { channelMessages } from '../../../../../../db/queries/hubChannels'

/** The channel's latest messages, or the ones before `?before=` (a message id). */
export default defineEventHandler(async (event) => {
  const { channel } = await channelContext(event)
  const before = Number(getQuery(event).before)
  return channelMessages(channel.id, Number.isSafeInteger(before) && before > 0 ? before : null)
})
