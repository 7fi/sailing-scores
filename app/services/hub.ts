/** A team's private hub: chat, events, and the live updates while it's open. */
import type { Hub, HubEvent, HubEventDetails, HubMessage, HubMessagePage, HubPairs, HubPerson, HubRegattaOption, HubStreamEvent, RsvpAnswer } from '~~/shared/types/hub'
import type { Pair } from '~~/shared/utils/pairs'
import type { HubChannelInput, HubEventInput, HubNewEventInput, HubPairMoveInput, HubRegattaEventInput } from '~~/shared/validation/schemas'

const hubPath = (team: string) => `/api/hub/${team}`
const channelPath = (team: string, id: number) => `${hubPath(team)}/channels/${id}`
const switchPath = (team: string) => `/api/manage/teams/${team}/hub`

// ---------------------------------------------------------------- the switch, on the team's manage page

export const useHubSwitch = (team: MaybeRefOrGetter<string>) => useFetch<{ enabled: boolean }>(() => switchPath(toValue(team)))

export const setHubEnabled = (team: string, enabled: boolean) =>
  $fetch<{ enabled: boolean }>(switchPath(team), { method: 'PUT', body: { enabled } })

// ---------------------------------------------------------------- the hub

export const useHubData = (team: MaybeRefOrGetter<string>) => useFetch<Hub>(() => hubPath(toValue(team)))

/** The same, fetched again while the hub is open. */
export const fetchHub = (team: string) => $fetch<Hub>(hubPath(team))

/** Shut a sailor out of the hub, or let them back in. */
export const setSailorRemoved = (team: string, sailorId: number, removed: boolean) =>
  $fetch(`${hubPath(team)}/people/${sailorId}/removed`, { method: 'PUT', body: { removed } })

/** How the team's skippers and crews do together. Only for its managers. */
export const useHubPairs = (team: MaybeRefOrGetter<string>) => useFetch<HubPairs>(() => `${hubPath(toValue(team))}/pairs`)

/**
 * Listen for live updates until the returned function is called. The browser reconnects by itself
 * when the connection drops, but gives up if the server answers with an error (a deploy, a session
 * that has ended), so then this tries again, less and less often.
 */
export function listenToHub(team: string, onEvent: (event: HubStreamEvent) => void): () => void {
  let source: EventSource | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let wait = 2000
  function connect() {
    source = new EventSource(`${hubPath(team)}/stream`)
    source.onmessage = (e) => {
      const event = JSON.parse(e.data) as HubStreamEvent
      if (event.type === 'ready') wait = 2000
      if (event.type !== 'ping') onEvent(event)
    }
    source.onerror = () => {
      if (source?.readyState !== EventSource.CLOSED) return
      retry = setTimeout(connect, wait)
      wait = Math.min(wait * 2, 60_000)
    }
  }
  connect()
  return () => {
    clearTimeout(retry)
    source?.close()
  }
}

// ---------------------------------------------------------------- channels and messages

export const createChannel = (team: string, body: HubChannelInput) =>
  $fetch<{ id: number }>(`${hubPath(team)}/channels`, { method: 'POST', body })

export const updateChannel = (team: string, id: number, body: HubChannelInput) => $fetch(channelPath(team, id), { method: 'PUT', body })

export const setChannelArchived = (team: string, id: number, archived: boolean) =>
  $fetch(`${channelPath(team, id)}/archived`, { method: 'PUT', body: { archived } })

/** Who is in a private channel. */
export const fetchChannelPeople = (team: string, id: number) => $fetch<{ people: HubPerson[] }>(`${channelPath(team, id)}/people`)

/** The latest messages, or the ones before a message. */
export const fetchMessages = (team: string, channelId: number, before?: number) =>
  $fetch<HubMessagePage>(`${channelPath(team, channelId)}/messages`, { query: { before } })

export const sendMessage = (team: string, channelId: number, body: string) =>
  $fetch<HubMessage>(`${channelPath(team, channelId)}/messages`, { method: 'POST', body: { body } })

export const editMessage = (team: string, m: HubMessage, body: string) =>
  $fetch<HubMessage>(`${channelPath(team, m.channelId)}/messages/${m.id}`, { method: 'PUT', body: { body } })

export const deleteMessage = (team: string, m: HubMessage) =>
  $fetch<HubMessage>(`${channelPath(team, m.channelId)}/messages/${m.id}`, { method: 'DELETE' })

export const markChannelRead = (team: string, channelId: number, messageId: number) =>
  $fetch(`${channelPath(team, channelId)}/read`, { method: 'PUT', body: { messageId } })

// ---------------------------------------------------------------- events

/** Events and regattas between two dates; either can be left open. */
export const useHubEvents = (team: MaybeRefOrGetter<string>, range: MaybeRefOrGetter<{ from?: string; to?: string }>) =>
  useFetch<{ events: HubEvent[] }>(() => `${hubPath(toValue(team))}/events`, { query: computed(() => toValue(range)) })

export const useHubEvent = (team: MaybeRefOrGetter<string>, id: MaybeRefOrGetter<number>) =>
  useFetch<HubEventDetails>(() => `${hubPath(toValue(team))}/events/${toValue(id)}`)

export const createHubEvent = (team: string, body: HubNewEventInput) =>
  $fetch<{ id: number; count: number }>(`${hubPath(team)}/events`, { method: 'POST', body })

export const updateHubEvent = (team: string, id: number, body: HubEventInput | HubRegattaEventInput) =>
  $fetch(`${hubPath(team)}/events/${id}`, { method: 'PUT', body })

/** Deletes the event and its chat; a regatta only comes off the calendar. */
export const removeHubEvent = (team: string, id: number) => $fetch(`${hubPath(team)}/events/${id}`, { method: 'DELETE' })

/** Say whether you're going to a practice. */
export const setRsvp = (team: string, id: number, answer: RsvpAnswer) =>
  $fetch(`${hubPath(team)}/events/${id}/rsvp`, { method: 'PUT', body: { answer } })

/** Move someone into, between or out of a practice's pairs. Returns the pairs as they are now. */
export const moveInPairs = (team: string, id: number, body: HubPairMoveInput) =>
  $fetch<{ pairs: Pair<HubPerson>[] }>(`${hubPath(team)}/events/${id}/pairs`, { method: 'PUT', body })

/** Coming regattas that aren't on the calendar yet. */
export const fetchRegattaOptions = (team: string) => $fetch<{ regattas: HubRegattaOption[] }>(`${hubPath(team)}/events/regattas`)

export const addHubRegatta = (team: string, regattaId: number) =>
  $fetch<{ id: number }>(`${hubPath(team)}/events/regattas`, { method: 'POST', body: { regattaId } })
