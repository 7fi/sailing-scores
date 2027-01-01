/** A team's private hub: chat, events, and the live updates while it's open. */
import type {
  ChannelLevel, Hub, HubAttendance, HubChannel, HubEarlierCars, HubEvent, HubEventDetails, HubMessage, HubMessagePage, HubPerson, HubRegattaOption, HubRides, HubStreamEvent, RsvpAnswer,
} from '~~/shared/types/hub'
import type { HubLineupDraft, HubSeason, HubTodo, HubWeekends } from '~~/shared/types/lineup'
import type { Pair } from '~~/shared/utils/pairs'
import type {
  HubAttendanceInput, HubCarChangeInput, HubCarInput, HubChannelInput, HubEventInput, HubLineupCopyInput, HubLineupMoveInput, HubLineupShapeInput, HubNewEventInput,
  HubPairMoveInput, HubRegattaEventInput, HubRideInput, HubRosterInput, HubWeekendsInput,
} from '~~/shared/validation/schemas'

const hubPath = (team: string) => `/api/hub/${team}`
const channelPath = (team: string, id: number) => `${hubPath(team)}/channels/${id}`
const eventPath = (team: string, id: number) => `${hubPath(team)}/events/${id}`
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
  function disconnect() {
    clearTimeout(retry)
    source?.close()
  }
  // A page someone has left can be kept for the back button, with its connection. A browser opens only a few to one site.
  const back = (e: PageTransitionEvent) => {
    if (e.persisted) connect()
  }
  connect()
  window.addEventListener('pagehide', disconnect)
  window.addEventListener('pageshow', back)
  return () => {
    window.removeEventListener('pagehide', disconnect)
    window.removeEventListener('pageshow', back)
    disconnect()
  }
}

// ---------------------------------------------------------------- channels and messages

export const createChannel = (team: string, body: HubChannelInput) =>
  $fetch<{ id: number }>(`${hubPath(team)}/channels`, { method: 'POST', body })

export const updateChannel = (team: string, id: number, body: HubChannelInput) => $fetch(channelPath(team, id), { method: 'PUT', body })

export const setChannelArchived = (team: string, id: number, archived: boolean) =>
  $fetch(`${channelPath(team, id)}/archived`, { method: 'PUT', body: { archived } })

/** One channel, for an event's chat that isn't listed yet. */
export const fetchChannel = (team: string, id: number) => $fetch<HubChannel>(channelPath(team, id))

/** Who can read a channel. */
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

/** Put someone on a regatta's roster, or take them off. */
export const setOnRoster = (team: string, id: number, body: HubRosterInput) => $fetch(`${eventPath(team, id)}/roster`, { method: 'PUT', body })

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

// ---------------------------------------------------------------- planning: lineups, weekends and what's left to do

const lineupPath = (team: string, id: number) => `${eventPath(team, id)}/lineup`

/** A regatta's lineup as the managers are making it. */
export const useLineupDraft = (team: MaybeRefOrGetter<string>, id: number) => useFetch<HubLineupDraft>(() => lineupPath(toValue(team), id))

/** Put someone in a seat or among the reserves, or take them out. Answers with the lineup as it is now. */
export const moveInLineup = (team: string, id: number, body: HubLineupMoveInput) =>
  $fetch<Pick<HubLineupDraft, 'version' | 'placed'>>(`${lineupPath(team, id)}/place`, { method: 'PUT', body })

/** Say how many teams, divisions or crews there are. */
export const setLineupShape = (team: string, id: number, body: HubLineupShapeInput) => $fetch(`${lineupPath(team, id)}/shape`, { method: 'PUT', body })

/** Replace the lineup with an earlier regatta's people. `leftOut`: those who aren't on the team any more. */
export const copyLineup = (team: string, id: number, body: HubLineupCopyInput) =>
  $fetch<{ leftOut: string[] }>(`${lineupPath(team, id)}/copy`, { method: 'POST', body })

/** Show the team what's planned for a regatta. `version`: the lineup as the page showed it. */
export const publishRegatta = (team: string, id: number, version: number) => $fetch(`${eventPath(team, id)}/publish`, { method: 'POST', body: { version } })

/** A season's regattas by weekend, for managers. */
export const useHubSeason = (team: MaybeRefOrGetter<string>, season: MaybeRefOrGetter<string | undefined>) =>
  useFetch<HubSeason>(() => `${hubPath(toValue(team))}/season`, { query: { season } })

export const useHubTodo = (team: MaybeRefOrGetter<string>) => useFetch<{ todo: HubTodo[] }>(() => `${hubPath(toValue(team))}/todo`)

/** The coming weekends with a regatta and what someone said about them: the user, or for a manager a sailor by their key. */
export const useWeekends = (team: MaybeRefOrGetter<string>, person: MaybeRefOrGetter<string | undefined>) =>
  useFetch<HubWeekends>(() => `${hubPath(toValue(team))}/weekends`, { query: { person } })

export const saveWeekends = (team: string, person: string | undefined, body: HubWeekendsInput) =>
  $fetch(`${hubPath(team)}/weekends`, { method: 'PUT', query: { person }, body })

// ---------------------------------------------------------------- who came

/** Email the people who haven't answered a practice. */
export const remindUnanswered = (team: string, id: number) => $fetch(`${eventPath(team, id)}/reminders`, { method: 'POST' })

export const saveAttendance = (team: string, id: number, body: HubAttendanceInput) => $fetch(`${eventPath(team, id)}/attendance`, { method: 'PUT', body })

/** Back to not knowing who came. */
export const clearAttendance = (team: string, id: number, version: number) =>
  $fetch(`${eventPath(team, id)}/attendance`, { method: 'DELETE', query: { version } })

/** Who came to practices in a season, or between two dates. For a sailor, only their own. */
export const useAttendance = (team: MaybeRefOrGetter<string>, period: MaybeRefOrGetter<{ season?: string; from?: string; to?: string }>) =>
  useFetch<HubAttendance>(() => `${hubPath(toValue(team))}/attendance`, { query: computed(() => toValue(period)) })

// ---------------------------------------------------------------- cars. Each change answers with everyone's places as they are now.

export const addCar = (team: string, id: number, body: HubCarInput) => $fetch<HubRides>(`${eventPath(team, id)}/cars`, { method: 'POST', body })

/** Send only what changed. */
export const updateCar = (team: string, id: number, car: number, body: HubCarChangeInput) =>
  $fetch<HubRides>(`${eventPath(team, id)}/cars/${car}`, { method: 'PUT', body })

/** `seen`: how many passengers the user saw in it. */
export const removeCar = (team: string, id: number, car: number, seen: number) =>
  $fetch<HubRides>(`${eventPath(team, id)}/cars/${car}`, { method: 'DELETE', query: { seen } })

/** Give someone a place in a car, or take theirs. */
export const moveInCars = (team: string, id: number, body: HubRideInput) => $fetch<HubRides>(`${eventPath(team, id)}/rides`, { method: 'PUT', body })

/** Earlier events with cars to copy. */
export const fetchEarlierCars = (team: string, id: number) => $fetch<{ events: HubEarlierCars[] }>(`${eventPath(team, id)}/cars/earlier`)

/** `left`: the cars that weren't copied, by name. */
export const copyCars = (team: string, id: number, from: number, people: boolean) =>
  $fetch<{ rides: HubRides; added: number; left: string[] }>(`${eventPath(team, id)}/cars/copy`, { method: 'POST', body: { from, people } })

/** What this user's devices say about a channel. */
export const setChannelLevel = (team: string, id: number, level: ChannelLevel) =>
  $fetch(`${channelPath(team, id)}/level`, { method: 'PUT', body: { level } })
