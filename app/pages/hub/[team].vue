<script setup lang="ts">
import type { Hub, HubStreamEvent } from '~~/shared/types/hub'
import { fetchHub, listenToHub, markChannelRead, useHubData } from '~/services/hub'

/**
 * The team's private hub: events and chat, for the team's managers and sailors once a
 * manager has turned it on. Everyone else gets a plain "not found". This page loads what the pages
 * under it share, and keeps it up to date while any of them is open. The Manage tab is apart from it
 * (pages/hub/manage.vue), because it also works while the hub is off.
 */
definePageMeta({ middleware: 'auth' })

const route = useRoute()
const me = useMe()
const team = computed(() => String(route.params.team))
const base = computed(() => `/hub/${team.value}`)
const { data, error } = await useHubData(team)
if (error.value || !data.value) {
  const statusCode = error.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: statusCode === 404 ? "We couldn't find that page." : 'Could not load the page.', fatal: true })
}
const hub = data as Ref<Hub>

/** Fetch it all again. A failed try keeps what's on screen, unless the user has lost access. */
async function refresh() {
  try {
    hub.value = await fetchHub(team.value)
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status !== 401 && status !== 404) return
    await refreshMe()
    if (status === 401) await navigateTo({ path: '/login', query: { next: route.fullPath } })
    else showError({ statusCode: 404, statusMessage: "This team's hub is off, or you're no longer on the team." })
  }
}

function setUnread(channelId: number, unread: (n: number) => number) {
  hub.value = { ...hub.value, channels: hub.value.channels.map((c) => (c.id === channelId ? { ...c, unread: unread(c.unread) } : c)) }
}
function markRead(channelId: number, messageId: number) {
  setUnread(channelId, () => 0)
  // If it fails the count comes back with the next refresh.
  markChannelRead(team.value, channelId, messageId).catch(() => {})
}

// ---------------------------------------------------------------- live updates
const handlers = new Set<(event: HubStreamEvent) => void>()
function onUpdate(handler: (event: HubStreamEvent) => void) {
  onMounted(() => handlers.add(handler))
  onBeforeUnmount(() => handlers.delete(handler))
}
function receive(event: HubStreamEvent) {
  if (event.type === 'ready' || event.type === 'channels' || event.type === 'events') refresh()
  if (event.type === 'message' && event.change === 'new' && event.message.author?.userId !== me.value.user?.id) {
    const id = event.message.channelId
    // An event's chat is listed from its first message on.
    if (hub.value.channels.some((c) => c.id === id)) setUnread(id, (n) => n + 1)
    else refresh()
  }
  for (const handler of handlers) handler(event)
}
let stop: (() => void) | undefined
onMounted(() => (stop = listenToHub(team.value, receive)))
onBeforeUnmount(() => stop?.())

provideHub({ data: hub, team, base, refresh, markRead, onUpdate })

const unread = computed(() => unreadIn(hub.value.channels))
const otherHubs = computed(() => me.value.hubs.filter((h) => h.slug !== team.value))
</script>

<template>
  <div>
    <HubHeader :team="hub.team" :unread="unread" :to-answer="hub.toAnswer" />
    <p v-if="otherHubs.length" class="-mt-1 mb-2 flex flex-wrap items-center gap-x-3 text-[13px] text-slate-600">
      Your other teams:
      <NuxtLink v-for="h in otherHubs" :key="h.slug" :to="`/hub/${h.slug}`" class="inline-flex items-center gap-1.5">
        <TeamBurgee :slug="h.slug" size="xs" />{{ h.schoolName }}
      </NuxtLink>
    </p>
    <NuxtPage />
  </div>
</template>
