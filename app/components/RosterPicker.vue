<script setup lang="ts">
import type { RosterCandidate } from '~~/shared/types/api'
import { seasonName } from '~~/shared/utils/format'
import { rankMatches } from '~~/shared/utils/match'

/**
 * Sailors to tick, for adding to a roster. People who have probably graduated are left out until they're asked for.
 * The order is the server's: whoever sailed most recently first.
 */
const props = defineProps<{ sailors: RosterCandidate[] }>()
const picked = defineModel<number[]>({ required: true })

const filter = ref('')
const all = ref(false)
const left = computed(() => props.sailors.filter((s) => s.left).length)
// Someone ticked stays in the list, so that nobody is added unseen.
const shown = computed(() =>
  rankMatches(
    props.sailors.filter((s) => all.value || !s.left || picked.value.includes(s.id)).map((s) => ({ ...s, label: s.name, detail: String(s.gradYear ?? '') })),
    filter.value,
  ),
)
</script>

<template>
  <div>
    <input v-if="sailors.length > 12" v-model="filter" type="search" placeholder="Filter by name or class…" aria-label="Filter the team's sailors" class="input mb-1.5 w-full" />
    <div class="max-h-64 overflow-y-auto rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <label v-for="s in shown" :key="s.id" class="flex items-center gap-1.5 px-2 py-1 hover:bg-slate-50 sm:py-0.5">
        <input v-model="picked" type="checkbox" :value="s.id" />
        <span class="min-w-0">{{ s.name }} <span class="text-xs text-slate-500">{{ s.gradYear }}</span></span>
        <span class="ml-auto shrink-0 text-xs text-slate-500">{{ s.lastSeason ? seasonName(s.lastSeason) : 'Not sailed yet' }}</span>
      </label>
      <p v-if="!shown.length" class="px-2 py-1 text-slate-500">
        {{ filter ? 'Nobody matches.' : 'Everyone still at college is on the roster.' }}
      </p>
    </div>
    <button v-if="left" type="button" class="btn-link mt-1" @click="all = !all">{{ all ? 'Hide' : 'Show' }} {{ left }} who {{ left === 1 ? 'has' : 'have' }} graduated</button>
  </div>
</template>
