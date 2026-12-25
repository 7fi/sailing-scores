import type { HubStreamEvent } from '../../../../shared/types/hub'

/** Proxies drop connections that go quiet: Railway after a minute without a byte. */
const PING_MS = 25_000
/**
 * Railway ends any request at 15 minutes. Ending it ourselves first makes the browser reconnect
 * cleanly, which also checks again that the user is still signed in.
 */
const LIFETIME_MS = 10 * 60_000

/** Live updates (server-sent events) while a page of the hub is open. See HubStreamEvent. */
export default defineEventHandler(async (event) => {
  const { user, team } = await hubContext(event)
  const stream = createEventStream(event)
  // A push fails only when the browser has gone, which `stop` handles.
  const send = (e: HubStreamEvent) => void stream.push({ data: JSON.stringify(e), retry: 1000 }).catch(() => {})
  const stopListening = listenToHub(team.id, { userId: user.id, send })
  const ping = setInterval(() => send({ type: 'ping' }), PING_MS)
  const end = setTimeout(() => stream.close(), LIFETIME_MS)
  event.node.res.on('close', () => {
    stopListening()
    clearInterval(ping)
    clearTimeout(end)
  })
  // Listening has started, so whatever the browser fetches after this has no gap behind it.
  send({ type: 'ready' })
  return stream.send()
})
