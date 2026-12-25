<script setup lang="ts">
import { useSailorRacing } from '~/services/profiles'

/**
 * The top of a sailor's profile, for the people following them: whether they're racing this
 * weekend (or are about to, or just did), and their latest regattas race by race. Refreshes
 * every minute while one of their regattas is being scored.
 */
const props = defineProps<{ slug: string; name: string }>()

const route = useRoute()
// In development, ?today=yyyy-mm-dd shows the profile as it looked on that day.
const today = computed(() => (import.meta.dev && typeof route.query.today === 'string' ? route.query.today : undefined))
const { data, refresh } = await useSailorRacing(() => props.slug, today)
useLiveRefresh(refresh, () => !!data.value?.current.some((r) => r.regatta.status === 'in_progress'))

const firstName = computed(() => props.name.split(' ')[0])
const nothingOn = computed(() => {
  const [a, b] = data.value?.weeks ?? ['', '']
  return `No regattas for ${firstName.value} ${a.toLowerCase()} or ${b.toLowerCase()}.`
})
</script>

<template>
  <template v-if="data">
    <section>
      <SectionHeading>Racing</SectionHeading>
      <div v-if="data.current.length" class="space-y-2">
        <SailorRegattaCard v-for="r in data.current" :key="r.regatta.id" :item="r" :sailor="name" />
      </div>
      <p v-else class="rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-[13px] text-slate-600">{{ nothingOn }}</p>
    </section>
    <section v-if="data.recent.length">
      <SectionHeading>Recent races</SectionHeading>
      <div class="grid grid-cols-1 gap-2 xl:grid-cols-2">
        <SailorRegattaCard v-for="r in data.recent" :key="r.regatta.id" :item="r" :sailor="name" compact />
      </div>
    </section>
  </template>
</template>
