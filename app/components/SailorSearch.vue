<script setup lang="ts">
import type { ProfileRef } from '~~/shared/types/api'
import { findSailors } from '~/services/search'

/** Pick any sailor by name, as the search page finds them. Shows `sailor`, and says who was picked instead. */
const props = defineProps<{ inputId: string; label: string; sailor: ProfileRef | null; not?: string }>()
const emit = defineEmits<{ pick: [slug: string] }>()

const { found, search } = useTypedSearch(findSailors)
const items = computed(() => {
  const others = found.value.filter((s) => s.slug !== props.sailor?.slug && s.slug !== props.not)
  return [...(props.sailor ? [{ ...props.sailor, gradYear: null }] : []), ...others].map((s) => ({
    value: s.slug,
    label: s.name,
    detail: [s.gradYear, s.team?.schoolName].filter(Boolean).join(' · '),
    burgee: s.team?.slug,
  }))
})
</script>

<template>
  <div>
    <label :for="inputId" class="field-label">{{ label }}</label>
    <SearchSelect :model-value="sailor?.slug ?? null" :items="items" :input-id="inputId" placeholder="Type a name…" @search="search" @pick="(s) => s.value !== sailor?.slug && emit('pick', s.value)" />
  </div>
</template>
