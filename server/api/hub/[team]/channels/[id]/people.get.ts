import { hubPeople, listedPeople } from '../../../../../db/queries/hub'
import { channelReaders, hubChannel } from '../../../../../db/queries/hubChannels'

/**
 * Who can read a channel: for whoever can, and for managers who look after a private one. Those in a private channel
 * include people who have no account yet; otherwise it's who would see a message now.
 */
export default defineEventHandler(async (event) => {
  const { user, team, manager } = await hubContext(event)
  const channel = await hubChannel(team.id, requireIdParam(event, 'id'), user.id)
  if (!channel.canRead && (channel.event || !manager)) notFound('Channel')
  const people = await hubPeople(team.id)
  if (!channel.event && !channel.everyone) return { people: await listedPeople('hub_channel_members', channel.id, people) }
  const readers = new Set(await channelReaders(channel.id, people.flatMap((p) => p.userId ?? [])))
  return { people: people.filter((p) => p.userId && readers.has(p.userId)) }
})
