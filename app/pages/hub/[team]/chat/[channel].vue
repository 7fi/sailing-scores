<script setup lang="ts">
import type { ChannelLevel, HubChannel, HubPerson } from '~~/shared/types/hub'
import { eventDates } from '~~/shared/utils/calendar'
import { fetchChannel, fetchChannelPeople, setChannelLevel } from '~/services/hub'

/** One channel. On a phone it covers the whole screen, above the tabs, so that there's room to read and write. */
definePageMeta({ validate: (route) => /^\d+$/.test(String((route.params as { channel: string }).channel)) })
const { data: hub, team, base, refresh } = useHub()
const route = useRoute()
const id = Number(route.params.channel)
const listed = computed(() => hub.value.channels.find((c) => c.id === id))
/** An event's chat that nobody has written in yet. */
const quiet = shallowRef<HubChannel>()
const checked = ref(!!listed.value)
const channel = computed(() => listed.value ?? quiet.value)
useSeoMeta({ title: () => `${channel.value?.name ?? 'Chat'} · ${hub.value.team.schoolName}` })
onMounted(async () => {
  if (!listed.value) quiet.value = await fetchChannel(team.value, id).catch(() => undefined)
  checked.value = true
})

const isPrivate = computed(() => !!channel.value && !channel.value.event && !channel.value.everyone)
const people = ref<HubPerson[]>()
const details = ref(false)
const editing = ref(false)
const action = useAction()
/** The form starts from the current members. Who is in a channel can change while it's open, so this reads it again each time. */
const loadPeople = () => action.run(async () => (people.value = (await fetchChannelPeople(team.value, id)).people))
watch([details, () => hub.value.people], ([open]) => open && loadPeople())
const canEdit = computed(() => hub.value.manager && !channel.value?.event && (!isPrivate.value || !!people.value))
const hasDetails = computed(() => !!channel.value && (channel.value.canRead || hub.value.manager))

async function setLevel(event: Event) {
  const level = (event.target as HTMLSelectElement).value as ChannelLevel
  await action.run(async () => {
    await setChannelLevel(team.value, id, level)
    if (quiet.value) quiet.value = { ...quiet.value, level }
    await refresh()
  })
}

/** Back to where they came from: the list, or an event whose chat this is. From a notification it's always the list. */
function back() {
  const from = window.history.state?.back
  if (typeof from === 'string' && from.startsWith(base.value) && !from.startsWith(`${base.value}/chat/`)) useRouter().back()
  else navigateTo(`${base.value}/chat`, { replace: true })
}
const under = computed(() => {
  const c = channel.value
  if (!c) return ''
  if (c.sailorsOnly) return "Sailors only: coaches can't read it"
  if (c.event) return eventDates(c.event)
  return c.everyone ? 'Everyone on the team' : 'Private'
})
/** Unread elsewhere, beside the way back to it. */
const elsewhere = computed(() => unreadIn(hub.value.channels.filter((c) => c.id !== id)))

const seen = useAboveKeyboard()
const LEVELS: Record<ChannelLevel, string> = { all: 'Every message', pings: 'Only pings', none: 'Nothing' }
</script>

<template>
  <section
    class="min-w-0 max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-30 max-md:flex max-md:h-[var(--seen-height,100dvh)] max-md:translate-y-[var(--seen-top,0px)] max-md:flex-col max-md:bg-page"
    :style="seen"
  >
    <header class="flex items-center gap-2 max-md:border-b max-md:border-slate-200 max-md:bg-surface max-md:px-1 max-md:pt-[env(safe-area-inset-top)] md:mb-1">
      <button type="button" class="flex h-12 min-w-11 items-center justify-center gap-1 rounded text-navy-700 md:hidden" aria-label="Back" @click="back">
        <svg viewBox="0 0 20 20" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 4-6 6 6 6" /></svg>
        <CountBadge v-if="elsewhere.count" :count="elsewhere.count" :urgent="elsewhere.pinged" />
      </button>
      <div class="min-w-0 flex-1 leading-tight">
        <h2 class="truncate text-base font-semibold md:text-sm">{{ channel?.name ?? 'Chat' }}</h2>
        <p v-if="channel" class="truncate text-xs text-slate-600">
          {{ under }}<template v-if="channel.event"> · <NuxtLink :to="`${base}/events/${channel.event.id}`">Event details</NuxtLink></template>
        </p>
      </div>
      <button v-if="hasDetails" type="button" class="btn max-md:mr-2" :aria-expanded="details" @click="details = !details">Details</button>
    </header>

    <div v-if="channel && details" class="space-y-2.5 border-slate-200 bg-surface p-3 text-ui max-md:overflow-y-auto max-md:border-b md:mb-1.5 md:rounded md:border md:p-2.5">
      <HubChannelForm v-if="editing" :channel="channel" :people="people" @saved="editing = false" @cancel="editing = false" />
      <template v-else>
        <label v-if="hub.notified && channel.canRead && !channel.archived" class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>Notify me about</span>
          <select class="input" :value="channel.level" :disabled="action.pending.value" @change="setLevel">
            <option v-for="(label, level) in LEVELS" :key="level" :value="level">{{ label }}</option>
          </select>
          <NuxtLink :to="`${base}/notifications`" class="text-xs">All notifications</NuxtLink>
        </label>
        <p v-if="people" class="text-slate-600">
          <span class="font-medium text-slate-900">{{ people.length }} {{ people.length === 1 ? 'person' : 'people' }}:</span> {{ people.map((p) => p.name).join(', ') }}
        </p>
        <button v-if="canEdit" type="button" class="btn" @click="editing = true">Edit channel</button>
      </template>
    </div>
    <FormErrors :errors="action.errors.value" class="max-md:px-3" />

    <p v-if="!channel" class="p-3 text-ui text-slate-600 md:px-0">{{ checked ? "This channel isn't there, or you're not in it." : 'Loading…' }}</p>
    <p v-else-if="!channel.canRead" class="p-3 text-ui text-slate-600 md:px-0">You're not in this private channel, so you can't read it.</p>
    <HubChat v-else :channel-id="channel.id" :readonly="channel.archived" class="max-md:min-h-0 max-md:flex-1 max-md:rounded-none max-md:border-0 md:h-[calc(100dvh-10.75rem-var(--offer))] lg:h-[calc(100dvh-8rem-var(--offer))]" />
  </section>
</template>
