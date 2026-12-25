import { hubPeople, listedPeople } from '../../../../../db/queries/hub'
import { hubChannel } from '../../../../../db/queries/hubChannels'

/** Who is in a private channel: for the people in it, and managers. */
export default defineEventHandler(async (event) => {
  const { user, team, manager } = await hubContext(event)
  const channel = await hubChannel(team.id, requireIdParam(event, 'id'), user.id)
  if (channel.event || (!channel.canRead && !manager)) notFound('Channel')
  return { people: await listedPeople('hub_channel_members', channel.id, await hubPeople(team.id)) }
})
