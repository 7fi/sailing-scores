<script setup lang="ts">
import type { HubEventDetails } from '~~/shared/types/hub'
import { eventDates, timeLabel, timeRange } from '~~/shared/utils/calendar'
import { linkParts } from '~~/shared/utils/chat'
import { isOff, reportLabel, standingLabel } from '~~/shared/utils/schedule'
import { removeHubEvent, useHubEvent } from '~/services/hub'
import { attendanceMarks, hubEventKinds } from '~/utils/labels'

/** One event: its details, who's on the roster (and going, in which pair, and there in the end, for a practice), the cars, and the roster's chat. */
definePageMeta({ validate: (route) => /^\d+$/.test(String((route.params as { id: string }).id)) })
const { data: hub, team, base, onUpdate } = useHub()
const route = useRoute()
const id = Number(route.params.id)
const { data, error, refresh } = await useHubEvent(team, id)
if (error.value || !data.value) throw createError({ statusCode: error.value?.statusCode ?? 404, statusMessage: 'Event not found', fatal: true })
// Keep showing the event if a later refresh fails (useFetch empties `data` then), unless it's gone.
const event = shallowRef<HubEventDetails>(data.value)
const gone = ref(false)
watch(data, (d) => d && (event.value = d))
watch(error, (e) => (gone.value = e?.statusCode === 404))
onUpdate((e) => {
  // While a regatta is being planned, whoever is in its lineup can have a seat in a car.
  const its = e.type === 'practice' || e.type === 'cars' || (e.type === 'lineup' && event.value.planning)
  if (e.type === 'events' || e.type === 'ready' || (its && e.eventId === id)) refresh()
})
useSeoMeta({ title: () => `${event.value.title} · ${hub.value.team.schoolName}` })

const regatta = computed(() => event.value.regatta)
/** What the season's schedule says of the team's place there, and when it has to report. */
const standing = computed(() => event.value.standing)
const report = computed(() => standing.value && regatta.value && !isOff(standing.value) && reportLabel(standing.value, regatta.value))
const isPairs = computed(() => event.value.asksRsvp || event.value.hasPairs)
const over = computed(() => event.value.endDate < hub.value.today)
/** A regatta's lineup is the managers' to make until it's over. */
const choosing = computed(() => hub.value.manager && !!regatta.value && !over.value)
const plan = choosing.value ? useLineupPlan(id) : null
/** The roster besides those in the lineup shown above it. */
const alsoGoing = computed(() => {
  const sailing = new Set((event.value.lineup?.placed ?? []).map((p) => p.person.key))
  return event.value.roster.filter((p) => !sailing.has(p.key))
})
/** A coming regatta the managers haven't published anyone for. */
const unpicked = computed(() => !!regatta.value && !over.value && !event.value.everyone && !event.value.rosterCount)
/** Managers can start with the cars of a coming regatta right away. */
const hasCars = computed(() => event.value.cars !== 'off' || choosing.value)
/** A phone opens the chats on a screen of their own: a small one inside this page is hard to scroll. */
const phone = usePhone()
const chats = computed(() => {
  const unread = (id: number) => hub.value.channels.find((c) => c.id === id)
  const chat = (label: string, id: number) => ({ id, label, channel: unread(id) })
  return [
    ...(event.value.canChat ? [chat(event.value.sailorsChannelId ? 'Chat with coaches' : 'Chat', event.value.channelId)] : []),
    ...(event.value.sailorsChannelId ? [chat('Sailors only', event.value.sailorsChannelId)] : []),
  ]
})
/** The sailors going to a regatta have a second chat, which the coaches can't read (?chat=sailors). */
const ownChat = computed(() => route.query.chat === 'sailors' && !!event.value.sailorsChannelId)
const chatId = computed(() => (ownChat.value ? event.value.sailorsChannelId! : event.value.channelId))
const chatChoices = computed(() => {
  const label = (text: string, id: number | null) => {
    const unread = id !== chatId.value && hub.value.channels.find((c) => c.id === id)?.unread
    return unread ? `${text} (${unread})` : text
  }
  return [
    { label: label('With coaches', event.value.channelId), query: { chat: undefined }, picked: !ownChat.value },
    { label: label('Sailors only', event.value.sailorsChannelId), query: { chat: 'sailors' }, picked: ownChat.value },
  ]
})
const chatFor = computed(() => {
  if (event.value.planning) return 'only for managers until this is published'
  return ownChat.value ? "for the sailors going; coaches can't read it" : 'for the roster and managers'
})
const editing = ref(false)
async function saved() {
  editing.value = false
  await refresh()
}
const action = useAction()
async function remove() {
  const question = regatta.value
    ? `Take ${event.value.title} off the team's calendar? You can add it again later, with its roster and chat.`
    : `Delete ${event.value.title} and its chat${event.value.marking?.saved ? ', and who came to it' : ''}? This can't be undone.`
  if (!confirm(question)) return
  if (await action.run(() => removeHubEvent(team.value, id))) await navigateTo(base.value)
}
</script>

<template>
  <p v-if="gone" class="text-ui text-slate-600">This event was removed. <NuxtLink :to="base">All events</NuxtLink></p>
  <div v-else>
    <RegattaWeekend v-if="choosing && plan?.draft" :season="regatta!.season" :weekend="plan.draft.weekend" />
    <div class="mb-2">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 class="text-lg font-bold tracking-tight">{{ event.title }}</h2>
        <template v-if="hub.manager && !editing">
          <button type="button" class="btn-link max-md:ml-auto" @click="editing = true">Edit</button>
          <button type="button" class="btn-link" :disabled="action.pending.value" @click="remove">{{ regatta ? 'Take off calendar' : 'Delete' }}</button>
        </template>
      </div>
      <p class="flex flex-wrap items-center gap-x-1.5 text-ui text-slate-600">
        <span>{{ eventDates(event) }}</span>
        <template v-if="regatta">
          <template v-if="regatta.venue">
            <span aria-hidden="true">·</span>
            <NuxtLink :to="`/venue/${regatta.venue.slug}`">{{ regatta.venue.name }}</NuxtLink>
          </template>
          <template v-if="regatta.hosts.length">
            <span aria-hidden="true">·</span>
            <span>Host</span>
            <TeamLink v-for="h in regatta.hosts" :key="h.slug" :team="h" size="xs" />
          </template>
          <span aria-hidden="true">·</span>
          <NuxtLink :to="`/${regatta.season}/${regatta.slug}`">Regatta page</NuxtLink>
        </template>
        <template v-else>
          <span aria-hidden="true">·</span>
          <span>{{ timeRange(event.startTime, event.endTime) ?? 'All day' }}</span>
          <template v-if="event.location"><span aria-hidden="true">·</span> <span>{{ event.location }}</span></template>
          <template v-if="!event.title.toLowerCase().includes(event.kind)"><span aria-hidden="true">·</span> <span>{{ hubEventKinds[event.kind] }}</span></template>
        </template>
      </p>
      <p v-if="standing && standingLabel(standing)" class="text-ui font-medium">{{ standingLabel(standing) }}</p>
      <p v-if="report" class="text-ui"><span class="font-medium">Report</span> {{ report }}</p>
      <p v-if="regatta && (event.startTime || event.location)" class="text-ui">
        <span class="font-medium">Meet</span>
        {{ [event.startTime && timeLabel(event.startTime), event.location].filter(Boolean).join(' · ') }}
      </p>
      <FormErrors :errors="action.errors.value" />
      <HubRsvp v-if="event.asksRsvp && event.onRoster && !over" :event="event" class="mt-1.5" />
      <div v-if="chats.length" class="mt-2 flex gap-1.5 *:flex-1 md:hidden">
        <NuxtLink v-for="c in chats" :key="c.id" :to="`${base}/chat/${c.id}`" class="btn">
          {{ c.label }}<CountBadge v-if="c.channel && pointedOut(c.channel)" :count="pointedOut(c.channel)" :urgent="!!c.channel.pinged" />
          <span v-if="c.channel && pointedOut(c.channel)" class="sr-only">{{ pointedOut(c.channel) }} unread</span>
        </NuxtLink>
      </div>
      <p v-if="event.myMark" class="mt-0.5 flex items-center gap-1.5 text-ui">
        Your attendance: <span class="font-medium">{{ attendanceMarks[event.myMark] }}</span>
        <NuxtLink :to="`${base}/attendance`" class="text-xs">All practices</NuxtLink>
      </p>
    </div>

    <HubEventForm v-if="editing" :event="event" @saved="saved" @cancel="editing = false" />
    <RegattaPublish v-if="choosing && plan && !editing" :event="event" :plan="plan" class="mb-3" @published="refresh" />
    <p v-else-if="event.planning && !editing && (event.rosterCount || event.cars !== 'off' || event.notes)" class="mb-3 text-ui text-slate-600">This was never published, so only the team's managers see the roster, cars, notes and chat.</p>
    <div v-if="!editing" class="grid items-start gap-x-6 gap-y-4" :class="hasCars || event.hasPairs || event.marking ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]'">
      <div class="min-w-0 space-y-3">
        <section v-if="event.notes">
          <SectionHeading>Notes</SectionHeading>
          <p class="text-ui leading-5 break-words whitespace-pre-wrap"><template v-for="(part, i) in linkParts(event.notes)" :key="i"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
        </section>
        <HubRpStatus v-if="event.rp && regatta" :event="event" :rp="event.rp" />
        <RegattaLineupEditor v-if="choosing && plan" :event-id="id" :year="event.startDate.slice(0, 4)" :off="!!standing && isOff(standing)" :plan="plan" />
        <RegattaLineup v-else-if="event.lineup" :lineup="event.lineup" />
        <HubWhoCame v-if="event.marking" :event="event" :marking="event.marking" :open="route.query.mark === '1'" @refresh="refresh" />
        <HubLineup v-if="isPairs" :event="event" @pairs="(pairs) => (event = { ...event, pairs })" @refresh="refresh">
          <template #nobody>
            Nobody yet.<template v-if="hub.manager">{{ ' ' }}<button type="button" class="btn-link" @click="editing = true">Choose the roster</button></template>
          </template>
        </HubLineup>
        <RegattaAlsoGoing v-else-if="choosing && plan && !event.everyone" :event="event" :plan="plan" @refresh="refresh" />
        <section v-else-if="!event.lineup || event.everyone || alsoGoing.length">
          <SectionHeading>
            {{ event.lineup && !event.everyone ? 'Also on the roster' : 'Roster' }} <span v-if="!event.everyone && alsoGoing.length" class="font-normal normal-case">{{ alsoGoing.length }}</span>
          </SectionHeading>
          <p v-if="event.everyone" class="text-ui">
            Everyone on the team ({{ hub.people.length }} people).
          </p>
          <ul v-else-if="alsoGoing.length" class="columns-2 gap-x-4 rounded border border-slate-200 bg-surface px-2 py-1 text-ui leading-5">
            <li v-for="p in alsoGoing" :key="p.key" class="truncate">
              <NuxtLink v-if="p.slug" :to="`/profile/${p.slug}`">{{ p.name }}</NuxtLink>
              <template v-else>{{ p.name }}</template>
              <span class="ml-1 text-xs text-slate-500">{{ p.role ?? p.gradYear }}</span>
            </li>
          </ul>
          <p v-else class="text-ui text-slate-500">
            {{ unpicked ? 'Not picked yet.' : 'Nobody yet.' }} <button v-if="hub.manager" type="button" class="btn-link" @click="editing = true">Choose the roster</button>
          </p>
        </section>
        <HubCars v-if="hasCars" :event="event" @rides="(rides) => (event = { ...event, rides, cars: event.cars === 'off' ? 'assigned' : event.cars })" @refresh="refresh" />
      </div>
      <section class="min-w-0 max-md:hidden">
        <SectionHeading>Chat <span class="font-normal normal-case">{{ chatFor }}</span></SectionHeading>
        <ToggleLinks v-if="event.sailorsChannelId" class="mb-1.5" label="Which chat" :choices="chatChoices" />
        <HubChat v-if="event.canChat && phone === false" :key="chatId" :channel-id="chatId" class="h-[min(32rem,70dvh)]" />
        <p v-else-if="!event.canChat" class="text-ui text-slate-500">{{ unpicked ? 'It opens to the roster once that has been picked.' : "You're not on the roster, so you can't see this chat." }}</p>
      </section>
    </div>
  </div>
</template>
