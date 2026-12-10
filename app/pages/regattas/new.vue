<script setup lang="ts">
import type { ManageOptions } from '~~/shared/types/api'
import type { RegattaInput } from '~~/shared/validation/schemas'
import { addDays } from '~~/shared/utils/weekend'

definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'New regatta' })

const me = useMe()
const { data: options } = await useFetch<ManageOptions>('/api/manage/options')

const mine = computed(() => {
  const slugs = new Set(me.value.teams.map((t) => t.slug))
  return (options.value?.teams ?? []).filter((t) => slugs.has(t.slug)).map((t) => t.id)
})

/** Next Saturday and Sunday, as local dates. */
function nextWeekend() {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const saturday = addDays(today, (6 - now.getDay() + 7) % 7 || 7)
  return [saturday, addDays(saturday, 1)] as const
}
// Computed once on the server and reused when hydrating, so the two never disagree.
const [saturday, sunday] = useState('new-regatta-weekend', nextWeekend).value
const initial = computed<RegattaInput>(() => ({
  name: '',
  startDate: saturday,
  endDate: sunday,
  venueId: null,
  boatClassId: options.value?.boatClasses[0]?.id ?? null,
  scoring: 'standard',
  divisionCount: 2,
  participant: 'coed',
  type: 'conference',
  hostTeamIds: mine.value.slice(0, 1),
}))

const { pending, errors, run } = useAction()
async function create(value: RegattaInput) {
  let created: { season: string; slug: string } | undefined
  const ok = await run(async () => {
    created = await $fetch('/api/manage/regattas', { method: 'POST', body: value })
  })
  if (ok && created) await navigateTo(`/${created.season}/${created.slug}/manage`)
}
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">New regatta</h1>
    <p v-if="!canCreateRegattas(me)" class="text-[13px] text-slate-600">
      Only team managers can create regattas. Ask an admin or one of your team's managers to add you.
    </p>
    <template v-else-if="options">
      <p class="mb-2 text-[13px] text-slate-600">
        You'll be its scorer, and so will your team's other managers if your team hosts. Add teams and score races after
        creating it.
      </p>
      <RegattaForm
        :initial="initial"
        :options="options"
        :suggested-host-ids="mine"
        submit-label="Create regatta"
        :pending="pending"
        :errors="errors"
        @submit="create"
      />
    </template>
  </div>
</template>
