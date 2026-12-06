<script setup lang="ts">
const { data: teams } = await useFetch('/api/teams')
const filter = ref('')

const groups = computed(() => {
  const term = filter.value.trim().toLowerCase()
  const list = (teams.value ?? []).filter((t) => !term || `${t.schoolName} ${t.nickname}`.toLowerCase().includes(term))
  const map = new Map<string, { name: string; teams: typeof list }>()
  for (const t of list) {
    const key = t.conference?.abbreviation ?? 'Independent'
    if (!map.has(key)) map.set(key, { name: t.conference?.name ?? 'Independent', teams: [] })
    map.get(key)!.teams.push(t)
  }
  return [...map.entries()].map(([abbr, g]) => ({ abbr, ...g }))
})
useSeoMeta({ title: 'Teams' })
</script>

<template>
  <div>
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">
        Teams <span class="ml-1 text-sm font-normal text-slate-500">{{ teams?.length ?? 0 }}</span>
      </h1>
      <label class="w-full sm:w-56">
        <span class="sr-only">Filter teams</span>
        <input
          v-model="filter"
          type="search"
          placeholder="Filter teams…"
          class="w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-navy-500 focus:outline-none"
        />
      </label>
    </div>
    <div class="space-y-3">
      <section v-for="g in groups" :key="g.abbr">
        <SectionHeading>
          {{ g.abbr }} <span class="font-normal normal-case">{{ g.name }} · {{ g.teams.length }}</span>
        </SectionHeading>
        <!-- Each cell draws its own right and bottom rule; the list's border hides the outer ones. -->
        <ul
          class="grid overflow-hidden rounded border border-slate-200 bg-white text-[13px] leading-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <li
            v-for="t in g.teams"
            :key="t.slug"
            class="row -mr-px -mb-px flex items-center gap-1.5 border-r border-b border-slate-200 px-2 py-1"
          >
            <RowLink :to="`/teams/${t.slug}`" />
            <TeamBurgee :slug="t.slug" />
            <NuxtLink :to="`/teams/${t.slug}`" class="truncate">{{ t.schoolName }}</NuxtLink>
            <span class="ml-auto shrink-0 pl-2 text-xs text-slate-500">{{ t.nickname }}</span>
          </li>
        </ul>
      </section>
    </div>
    <p v-if="!groups.length" class="text-slate-500">No teams match “{{ filter }}”.</p>
  </div>
</template>
