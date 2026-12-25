<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { createSeason, useSeasons } from '~/services/seasons'

definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Seasons · Admin' })

const { data: seasons, refresh } = await useSeasons()
const season = reactive({ name: '', startDate: '', endDate: '' })
const action = useAction()
async function addSeason() {
  if (await action.run(() => createSeason(season))) {
    Object.assign(season, { name: '', startDate: '', endDate: '' })
    await refresh()
  }
}
</script>

<template>
  <div>
    <AdminTabs />
    <form class="mb-3 flex flex-wrap items-end gap-2" @submit.prevent="addSeason">
      <div>
        <label for="season-name" class="field-label">Name</label>
        <input id="season-name" v-model="season.name" required placeholder="Spring 2027" class="input w-36" />
      </div>
      <div>
        <label for="season-start" class="field-label">Start</label>
        <input id="season-start" v-model="season.startDate" type="date" required class="input" />
      </div>
      <div>
        <label for="season-end" class="field-label">End</label>
        <input id="season-end" v-model="season.endDate" type="date" required class="input" />
      </div>
      <button type="submit" class="btn btn-primary" :disabled="action.pending.value">Add season</button>
    </form>
    <p class="-mt-2 mb-3 text-xs text-slate-500">
      The slug comes from the start date: f for August–December, s otherwise (f27, s28). Regattas need a season that covers
      their dates.
    </p>
    <FormErrors :errors="action.errors.value" class="mb-2" />
    <div v-if="seasons" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Season</th>
            <th scope="col" class="px-2 py-1 text-left">Dates</th>
            <th scope="col" class="px-2 py-1 text-right">Regattas</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="s in seasons" :key="s.slug" class="row">
            <td class="px-2 py-1 whitespace-nowrap">
              <RowLink :to="`/${s.slug}`" />
              <NuxtLink :to="`/${s.slug}`" class="font-medium">{{ s.name }}</NuxtLink>
              <span v-if="s.current" class="ml-1.5 text-xs text-slate-500">current</span>
            </td>
            <td class="px-2 py-1 text-slate-600 sm:whitespace-nowrap">{{ dateRange(s.startDate, s.endDate, true) }}</td>
            <td class="px-2 py-1 text-right tabular-nums">{{ s.regattaCount }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
