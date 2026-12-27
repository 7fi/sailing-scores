<script setup lang="ts">
/** Choices joined in a row with one picked, kept in the URL: each is a link that sets its part of the query. */
defineProps<{
  /** What's being chosen, for screen readers. */
  label: string
  choices: { label: string; title?: string; query: Record<string, string | undefined>; picked: boolean }[]
}>()
const route = useRoute()

/** A long row scrolls on phones, so bring the picked one into view. */
const row = ref<HTMLElement>()
onMounted(() => {
  const picked = row.value?.querySelector<HTMLElement>('[aria-current]')
  if (picked) row.value!.scrollLeft = picked.offsetLeft + picked.offsetWidth / 2 - row.value!.clientWidth / 2
})
</script>

<template>
  <nav ref="row" class="relative inline-flex max-w-full overflow-x-auto rounded border border-slate-300 text-[13px] whitespace-nowrap [scrollbar-width:none]" :aria-label="label">
    <NuxtLink
      v-for="c in choices"
      :key="c.label"
      :to="{ query: { ...route.query, ...c.query } }"
      replace
      :title="c.title"
      class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline"
      :class="c.picked ? 'bg-brand !text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
      :aria-current="c.picked ? 'true' : undefined"
      >{{ c.label }}</NuxtLink
    >
  </nav>
</template>
