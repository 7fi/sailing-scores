<script setup lang="ts">
import type { SailorRecord } from '~~/shared/types/api'
import { findSailorRecords } from '~/services/admin'

/** Admins: choose a sailor by name. The model is their slug. */
defineProps<{ inputId: string }>()
const model = defineModel<string | null>({ default: null })

const found = ref<SailorRecord[]>([])
const chosen = ref<SailorRecord | null>(null)
const items = computed(() => {
  const rest = found.value.filter((s) => s.slug !== chosen.value?.slug)
  return (chosen.value ? [chosen.value, ...rest] : rest).map((s) => ({
    value: s.slug,
    label: s.name,
    detail: [s.gradYear, careerSpan(s), s.team?.schoolName].filter(Boolean).join(' · '),
    keywords: s.slug,
    burgee: s.team?.slug,
  }))
})

let timer: ReturnType<typeof setTimeout> | undefined
let latest = 0
function search(text: string) {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    const mine = ++latest
    const sailors = text.trim() ? await findSailorRecords(text).catch(() => []) : []
    if (mine === latest) found.value = sailors
  }, 200)
}
onBeforeUnmount(() => clearTimeout(timer))

// Set from the URL or by a swap: look up who it is.
watch(
  model,
  async (slug) => {
    if (slug === (chosen.value?.slug ?? null)) return
    chosen.value = found.value.find((s) => s.slug === slug) ?? null
    if (!slug || chosen.value) return
    const [sailor] = await findSailorRecords(slug).catch(() => [])
    if (model.value === slug && sailor?.slug === slug) chosen.value = sailor
  },
  { immediate: import.meta.client },
)
</script>

<template>
  <SearchSelect v-model="model" :items="items" :input-id="inputId" clearable placeholder="Type a name…" @search="search" />
</template>
