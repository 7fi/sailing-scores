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
  if (e.type === 'events' || e.type === 'ready' || ((e.type === 'practice' || e.type === 'cars') && e.eventId === id)) refresh()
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
/** The roster besides those in the lineup shown above it. */
const alsoGoing = computed(() => {
  const sailing = new Set((event.value.lineup?.placed ?? []).map((p) => p.person.key))
  return event.value.roster.filter((p) => !sailing.has(p.key))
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
  <p v-if="gone" class="text-[13px] text-slate-600">This event was removed. <NuxtLink :to="base">All events</NuxtLink></p>
  <div v-else>
    <div class="mb-2">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 class="text-lg font-bold tracking-tight">{{ event.title }}</h2>
        <template v-if="hub.manager && !editing">
          <button type="button" class="btn-link" @click="editing = true">Edit</button>
          <button type="button" class="btn-link" :disabled="action.pending.value" @click="remove">{{ regatta ? 'Take off calendar' : 'Delete' }}</button>
        </template>
      </div>
      <p class="flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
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
      <p v-if="standing && standingLabel(standing)" class="text-[13px] font-medium">{{ standingLabel(standing) }}</p>
      <p v-if="report" class="text-[13px]"><span class="font-medium">Report</span> {{ report }}</p>
      <p v-if="regatta && (event.startTime || event.location)" class="text-[13px]">
        <span class="font-medium">Meet</span>
        {{ [event.startTime && timeLabel(event.startTime), event.location].filter(Boolean).join(' · ') }}
      </p>
      <FormErrors :errors="action.errors.value" />
      <HubRsvp v-if="event.asksRsvp && event.onRoster && !over" :event="event" class="mt-1.5" />
      <p v-if="event.myMark" class="mt-0.5 flex items-center gap-1.5 text-[13px]">
        Your attendance: <span class="font-medium">{{ attendanceMarks[event.myMark] }}</span>
        <NuxtLink :to="`${base}/attendance`" class="text-xs">All practices</NuxtLink>
      </p>
    </div>

    <HubEventForm v-if="editing" :event="event" @saved="saved" @cancel="editing = false" />
    <div v-else class="grid items-start gap-x-6 gap-y-4" :class="choosing || event.hasPairs || event.cars !== 'off' || event.marking ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]'">
      <div class="min-w-0 space-y-3">
        <section v-if="event.notes">
          <SectionHeading>Notes</SectionHeading>
          <p class="text-[13px] leading-5 break-words whitespace-pre-wrap"><template v-for="(part, i) in linkParts(event.notes)" :key="i"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
        </section>
        <HubRpStatus v-if="event.rp && regatta" :event="event" :rp="event.rp" />
        <RegattaLineupEditor v-if="choosing" :event-id="id" :year="event.startDate.slice(0, 4)" :off="!!standing && isOff(standing)" @published="refresh" />
        <RegattaLineup v-else-if="event.lineup" :lineup="event.lineup" />
        <HubWhoCame v-if="event.marking" :event="event" :marking="event.marking" :open="route.query.mark === '1'" @refresh="refresh" />
        <HubLineup v-if="isPairs" :event="event" @pairs="(pairs) => (event = { ...event, pairs })" @refresh="refresh">
          <template #nobody>
            Nobody yet.<template v-if="hub.manager">{{ ' ' }}<button type="button" class="btn-link" @click="editing = true">Choose the roster</button></template>
          </template>
        </HubLineup>
        <section v-else-if="!event.lineup || event.everyone || alsoGoing.length">
          <SectionHeading>
            {{ event.lineup && !event.everyone ? 'Also on the roster' : 'Roster' }} <span v-if="!event.everyone && alsoGoing.length" class="font-normal normal-case">{{ alsoGoing.length }}</span>
          </SectionHeading>
          <p v-if="event.everyone" class="text-[13px]">
            Everyone on the team ({{ hub.people.length }} people).
          </p>
          <ul v-else-if="alsoGoing.length" class="columns-2 gap-x-4 rounded border border-slate-200 bg-surface px-2 py-1 text-[13px] leading-5">
            <li v-for="p in alsoGoing" :key="p.key" class="truncate">
              <NuxtLink v-if="p.slug" :to="`/profile/${p.slug}`">{{ p.name }}</NuxtLink>
              <template v-else>{{ p.name }}</template>
              <span class="ml-1 text-xs text-slate-500">{{ p.role ?? p.gradYear }}</span>
            </li>
          </ul>
          <p v-else class="text-[13px] text-slate-500">
            Nobody yet.
            <template v-if="choosing">Publishing the lineup puts its people here. <button type="button" class="btn-link" @click="editing = true">Add others</button></template>
            <button v-else-if="hub.manager" type="button" class="btn-link" @click="editing = true">Choose the roster</button>
          </p>
        </section>
        <HubCars v-if="event.cars !== 'off'" :event="event" @rides="(rides) => (event = { ...event, rides })" @refresh="refresh" />
      </div>
      <section class="min-w-0">
        <SectionHeading>Chat <span class="font-normal normal-case">for the roster and managers</span></SectionHeading>
        <HubChat v-if="event.canChat" :key="event.channelId" :channel-id="event.channelId" class="h-[min(32rem,70dvh)]" />
        <p v-else class="text-[13px] text-slate-500">You're not on the roster, so you can't see this chat.</p>
      </section>
    </div>
  </div>
</template>
