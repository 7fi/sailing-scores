import type { HubStreamEvent } from '../../shared/types/hub'

/**
 * Live updates for the team hub: which browsers have a team's hub open (/api/hub/{team}/stream),
 * kept in this process's memory. That works because the site runs as one Node process. With more
 * than one, a message would only reach people connected to the process that handled it, until their
 * page next catches up; pass events between the processes (e.g. Redis pub/sub) in `sendToHub`.
 */
interface Listener {
  userId: string
  send: (event: HubStreamEvent) => void
}

const hubs = new Map<number, Set<Listener>>()

/** Start listening to a team's hub. Returns the function that stops it. */
export function listenToHub(teamId: number, listener: Listener): () => void {
  const listeners = hubs.get(teamId) ?? new Set()
  hubs.set(teamId, listeners.add(listener))
  return () => {
    listeners.delete(listener)
    if (!listeners.size && hubs.get(teamId) === listeners) hubs.delete(teamId)
  }
}

/** Who has the team's hub open. */
export const hubListeners = (teamId: number) => [...new Set([...(hubs.get(teamId) ?? [])].map((l) => l.userId))]

/** Send to everyone with the team's hub open, or only to `userIds`. */
export function sendToHub(teamId: number, event: HubStreamEvent, userIds?: string[]) {
  const to = userIds && new Set(userIds)
  for (const l of hubs.get(teamId) ?? []) if (!to || to.has(l.userId)) l.send(event)
}
