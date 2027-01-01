<script setup lang="ts">
import type { HubPerson } from '~~/shared/types/hub'
import { eventDates } from '~~/shared/utils/calendar'
import { fetchChannelPeople, setChannelMuted } from '~/services/hub'

definePageMeta({ validate: (route) => /^\d+$/.test(String((route.params as { channel: string }).channel)) })
const { data: hub, team, base, refresh } = useHub()
const route = useRoute()
const id = Number(route.params.channel)
const channel = computed(() => hub.value.channels.find((c) => c.id === id))
useSeoMeta({ title: () => `${channel.value?.name ?? 'Chat'} · ${hub.value.team.schoolName}` })

const isPrivate = computed(() => !!channel.value && !channel.value.event && !channel.value.everyone)
const people = ref<HubPerson[]>()
const showPeople = ref(false)
const editing = ref(false)
const action = useAction()
// Who is in it can change while it's open: read it again whenever the hub is.
watch(
  () => [hub.value, isPrivate.value] as const,
  async ([, on]) => {
    if (!on || import.meta.server) return
    await action.run(async () => (people.value = (await fetchChannelPeople(team.value, id)).people))
  },
  { immediate: true },
)
async function mute(muted: boolean) {
  await action.run(async () => {
    await setChannelMuted(team.value, id, muted)
    await refresh()
  })
}
/** The form starts from the current members, so wait for them. */
const canEdit = computed(() => hub.value.manager && !channel.value?.event && (!isPrivate.value || !!people.value))
</script>

<template>
  <p v-if="!channel" class="text-[13px] text-slate-600">This channel isn't there, or you're not in it.</p>
  <section v-else class="min-w-0">
    <div class="mb-1 flex flex-wrap items-baseline gap-x-3 text-[13px]">
      <h2 class="text-sm font-semibold">{{ channel.name }}</h2>
      <span v-if="channel.sailorsOnly" class="text-slate-600">Sailors only: coaches can't read it</span>
      <template v-if="channel.event">
        <span class="text-slate-600">{{ eventDates(channel.event) }}</span>
        <NuxtLink :to="`${base}/events/${channel.event.id}`">Event details</NuxtLink>
      </template>
      <button v-if="isPrivate && people" type="button" class="btn-link" :aria-expanded="showPeople" @click="showPeople = !showPeople">
        {{ people.length }} {{ people.length === 1 ? 'person' : 'people' }}
      </button>
      <button v-if="canEdit && !editing" type="button" class="btn-link" @click="editing = true">Edit</button>
      <button v-if="hub.notified && channel.canRead && !channel.archived" type="button" class="btn-link" :disabled="action.pending.value" @click="mute(!channel.muted)">
        {{ channel.muted ? 'Unmute notifications' : 'Mute notifications' }}
      </button>
    </div>
    <p v-if="showPeople && people && !editing" class="mb-1.5 text-[13px] text-slate-600">{{ people.map((p) => p.name).join(', ') }}</p>
    <FormErrors :errors="action.errors.value" />
    <HubChannelForm v-if="editing" :channel="channel" :people="people" @saved="editing = false" @cancel="editing = false" />
    <p v-else-if="!channel.canRead" class="text-[13px] text-slate-600">You're not in this private channel, so you can't read it.</p>
    <HubChat v-else :channel-id="channel.id" :readonly="channel.archived" class="h-[calc(100dvh-15.5rem-var(--offer))] md:h-[calc(100dvh-13.5rem-var(--offer))]" />
  </section>
</template>
