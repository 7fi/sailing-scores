<script setup lang="ts">
import type { HubChannel } from '~~/shared/types/hub'

/** The channel list, with the open channel beside it. On phones the list is a menu above it. */
const { data: hub, base, refresh } = useHub()
const route = useRoute()
const link = (c: HubChannel) => `${base.value}/chat/${c.id}`

const groups = computed(() => {
  const all = hub.value.channels
  return [
    { label: 'Channels', channels: all.filter((c) => !c.event && !c.archived && c.canRead) },
    { label: 'Events', channels: all.filter((c) => c.event) },
    { label: "Private, you're not in", channels: all.filter((c) => !c.canRead && !c.archived) },
    { label: 'Archived', channels: all.filter((c) => c.archived) },
  ].filter((g) => g.channels.length)
})
const current = computed(() => (typeof route.params.channel === 'string' ? link({ id: Number(route.params.channel) } as HubChannel) : ''))

// The chat fills the screen, so it has to be that much shorter while there's an offer above it.
const offer = useTemplateRef<HTMLElement>('offer')
const offerHeight = ref(0)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => (offerHeight.value = offer.value?.offsetHeight ?? 0))
  observer.observe(offer.value!)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div :style="{ '--offer': `${offerHeight}px` }">
    <div ref="offer" class="flow-root"><PushOffer class="mb-2" @on="refresh" /></div>
    <div class="grid gap-x-4 gap-y-2 md:grid-cols-[12rem_minmax(0,1fr)]">
      <nav class="hidden text-[13px] leading-5 md:block" aria-label="Channels">
        <section v-for="g in groups" :key="g.label" class="mb-3">
          <SectionHeading>{{ g.label }}</SectionHeading>
          <ul>
            <li v-for="c in g.channels" :key="c.id">
              <NuxtLink
                :to="link(c)"
                class="flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-slate-200/60 hover:no-underline"
                :class="c.unread && !c.archived ? 'font-semibold text-slate-900' : 'text-slate-700'"
                active-class="!bg-navy-100 !text-navy-900"
              >
                <span class="min-w-0 flex-1 truncate" :title="c.name">{{ c.name }}</span>
                <span v-if="c.sailorsOnly" class="shrink-0 text-xs font-normal text-slate-500">sailors only</span>
                <svg v-if="!c.event && !c.everyone" viewBox="0 0 20 20" class="size-3 shrink-0 text-slate-400" fill="currentColor" role="img" aria-label="Private">
                  <path d="M6 9V6.5a4 4 0 1 1 8 0V9h1a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h1Zm1.8 0h4.4V6.5a2.2 2.2 0 1 0-4.4 0V9Z" />
                </svg>
                <span v-if="c.unread && !c.archived" class="text-xs tabular-nums">{{ c.unread }}<span class="sr-only"> unread</span></span>
              </NuxtLink>
            </li>
          </ul>
        </section>
        <NuxtLink v-if="hub.manager" :to="`${base}/chat/new`" class="px-1.5">New channel</NuxtLink>
      </nav>
      <div class="flex items-center gap-2 md:hidden">
        <select :value="current" aria-label="Channel" class="input min-w-0 flex-1" @change="(e) => navigateTo((e.target as HTMLSelectElement).value)">
          <option v-if="!current" value="" disabled>Choose a channel</option>
          <optgroup v-for="g in groups" :key="g.label" :label="g.label">
            <option v-for="c in g.channels" :key="c.id" :value="link(c)">{{ c.name }}{{ c.sailorsOnly ? ', sailors only' : '' }}{{ c.unread && !c.archived ? ` (${c.unread})` : '' }}</option>
          </optgroup>
        </select>
        <NuxtLink v-if="hub.manager" :to="`${base}/chat/new`" class="btn">New channel</NuxtLink>
      </div>
      <NuxtPage />
    </div>
  </div>
</template>
