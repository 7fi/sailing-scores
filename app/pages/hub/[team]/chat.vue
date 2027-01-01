<script setup lang="ts">
/** The channel list, with the open channel beside it. A phone shows one or the other: a channel fills the screen there. */
const { data: hub, base, refresh } = useHub()
const route = useRoute()
const index = computed(() => route.path.replace(/\/$/, '') === `${base.value}/chat`)

// The chat fills the window, so it has to be that much shorter while there's an offer above it.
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
    <div ref="offer" class="flow-root" :class="{ 'max-md:hidden': !index }"><PushOffer class="mb-2" @on="refresh" /></div>
    <div class="grid gap-x-4 gap-y-2 md:grid-cols-[17rem_minmax(0,1fr)]">
      <div class="min-w-0" :class="{ 'max-md:hidden': !index }">
        <div v-if="hub.manager" class="mb-2 flex items-center md:mb-1.5">
          <h2 class="text-lg font-bold tracking-tight md:text-sm">Chat</h2>
          <NuxtLink :to="`${base}/chat/new`" class="btn ml-auto">New channel</NuxtLink>
        </div>
        <HubChannelList />
      </div>
      <NuxtPage />
    </div>
  </div>
</template>
