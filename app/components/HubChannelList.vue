<script setup lang="ts">
import type { HubChannel } from '~~/shared/types/hub'
import { dayLabel } from '~~/shared/utils/format'

/** The team's channels and event chats, the ones with the latest messages first: what was last said there, and how much is new. */
const { data: hub, base } = useHub()
const me = useMe()

const groups = computed(() => {
  const all = hub.value.channels
  return {
    open: all.filter((c) => c.canRead && !c.archived),
    others: [
      { label: "Private, you're not in", channels: all.filter((c) => !c.canRead && !c.archived) },
      { label: 'Archived', channels: all.filter((c) => c.archived) },
    ].filter((g) => g.channels.length),
  }
})

const said = ({ last }: HubChannel) => {
  if (!last) return 'No messages yet'
  const who = last.author?.userId === me.value.user?.id ? 'You' : last.author?.name.split(' ')[0]
  return `${who ? `${who}: ` : ''}${last.body.replace(/\s+/g, ' ')}`
}

// In the reader's own time zone, which only their browser knows.
const now = ref<Date>()
onMounted(() => (now.value = new Date()))
watch(() => hub.value.channels, () => now.value && (now.value = new Date()))
const DAY = 24 * 60 * 60_000
function when(at: string): string {
  const date = new Date(at)
  const days = Math.round((new Date(now.value!).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY)
  if (days <= 0) return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  if (days < 7) return days === 1 ? 'Yesterday' : date.toLocaleDateString('en-US', { weekday: 'long' })
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
</script>

<template>
  <nav aria-label="Channels" class="text-ui leading-5">
    <ul v-if="groups.open.length" class="divide-y divide-slate-100 overflow-hidden border-slate-200 bg-surface max-md:-mx-3 max-md:border-y md:rounded md:border">
      <li v-for="c in groups.open" :key="c.id">
        <NuxtLink
          :to="`${base}/chat/${c.id}`"
          class="flex items-center gap-2.5 px-3 py-2.5 text-slate-700 hover:bg-slate-50 hover:no-underline active:bg-slate-100 md:px-2 md:py-1.5"
          active-class="md:!bg-navy-50"
        >
          <ChannelSign :channel="c" class="size-10 md:size-7" />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-2">
              <span class="min-w-0 truncate" :class="pointedOut(c) ? 'font-semibold text-slate-900' : 'font-medium text-slate-900'">{{ c.name }}</span>
              <span v-if="c.event" class="shrink-0 text-xs text-slate-500">{{ dayLabel(c.event.startDate).replace(/^\w+ /, '') }}{{ c.sailorsOnly ? ', sailors only' : '' }}</span>
              <time v-if="c.last && now" :datetime="c.last.at" class="ml-auto shrink-0 text-xs" :class="pointedOut(c) ? 'font-medium text-navy-700' : 'text-slate-500'">{{ when(c.last.at) }}</time>
            </span>
            <span class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate" :class="pointedOut(c) ? 'text-slate-700' : 'text-slate-500'">{{ said(c) }}</span>
              <svg v-if="c.level !== 'all'" viewBox="0 0 20 20" class="size-3.5 shrink-0 text-slate-400" fill="currentColor" role="img" :aria-label="c.level === 'none' ? 'Notifications off' : 'Only pings'">
                <path d="M3.3 2.2 2.2 3.3l2.6 2.6C4.6 6.5 4.5 7.1 4.5 7.8v3.4L3 13.5V14h9.8l3.9 3.8 1.1-1.1L3.3 2.2ZM15.5 11.2V7.8c0-2.6-1.7-4.7-4-5.3V2a1.5 1.5 0 0 0-3 0v.5c-.6.2-1.2.4-1.7.8l8.7 8.7v-.8ZM10 18a2 2 0 0 0 2-2H8c0 1.1.9 2 2 2Z" />
              </svg>
              <CountBadge v-if="pointedOut(c)" :count="pointedOut(c)" :urgent="!!c.pinged" />
              <span v-if="pointedOut(c)" class="sr-only">{{ pointedOut(c) }} unread{{ c.pinged ? ', with a ping' : '' }}</span>
            </span>
          </span>
        </NuxtLink>
      </li>
    </ul>
    <p v-else class="text-slate-500">No channels yet.</p>

    <details v-for="g in groups.others" :key="g.label" class="mt-3">
      <summary class="cursor-pointer py-1 text-xs text-slate-500">{{ g.label }} ({{ g.channels.length }})</summary>
      <ul>
        <li v-for="c in g.channels" :key="c.id">
          <NuxtLink :to="`${base}/chat/${c.id}`" class="flex items-center gap-2 rounded px-1.5 py-2 text-slate-700 hover:bg-slate-100 hover:no-underline md:py-0.5" active-class="!bg-navy-100">
            <span class="min-w-0 truncate">{{ c.name }}</span>
            <span v-if="c.sailorsOnly" class="shrink-0 text-xs text-slate-500">sailors only</span>
          </NuxtLink>
        </li>
      </ul>
    </details>
  </nav>
</template>
