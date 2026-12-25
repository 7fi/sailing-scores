<script setup lang="ts">
import type { DuplicateGroup, DuplicateKind, SailorRecord } from '~~/shared/types/api'
import { nameKey } from '~~/shared/utils/duplicates'
import { mergeSailors, setDistinct, useDuplicateSailors } from '~/services/admin'

/** Records that look like one person, to merge in bulk or say are different people. */
const emit = defineEmits<{ merged: [count: number] }>()

const { data: groups, refresh } = await useDuplicateSailors()
defineExpose({ refresh })

const PAGE = 50
const KINDS: { kind: DuplicateKind; label: string }[] = [
  { kind: 'school', label: 'Same school' },
  { kind: 'transfer', label: 'Different schools' },
  { kind: 'year', label: 'Class year differs' },
]
const kind = ref<DuplicateKind | null>(null)
const name = ref('')
const limit = ref(PAGE)
const keyOf = (g: DuplicateGroup) => g.records.map((r) => r.id).join('-')

const matching = computed(() => {
  const key = nameKey(name.value)
  return (groups.value ?? []).filter((g) => !key || g.records.some((r) => nameKey(r.name).includes(key)))
})
const filtered = computed(() => matching.value.filter((g) => !kind.value || g.kind === kind.value))
const shown = computed(() => filtered.value.slice(0, limit.value))
const count = (k: DuplicateKind) => matching.value.filter((g) => g.kind === k).length
watch([kind, name], () => (limit.value = PAGE))

// ---------------------------------------------------------------- choosing
/** Groups ticked, and the record to keep in each group where it isn't the first. */
const ticked = ref(new Set<string>())
const keeps = ref<Record<string, number>>({})
const kept = (g: DuplicateGroup) => keeps.value[keyOf(g)] ?? g.records[0]!.id
const chosen = computed(() => shown.value.filter((g) => ticked.value.has(keyOf(g))))
const allTicked = computed(() => shown.value.length > 0 && chosen.value.length === shown.value.length)
function toggle(list: DuplicateGroup[], on: boolean) {
  const next = new Set(ticked.value)
  for (const g of list) next[on ? 'add' : 'delete'](keyOf(g))
  ticked.value = next
}
const compareTo = (g: DuplicateGroup) => {
  const keep = g.records.find((r) => r.id === kept(g))!
  const other = g.records.find((r) => r !== keep)!
  return { query: { keep: keep.slug, merge: other.slug } }
}

// ---------------------------------------------------------------- merging
const action = useAction()
const failures = ref<string[]>([])
const progress = ref<{ done: number; of: number } | null>(null)
async function merge(list: DuplicateGroup[]) {
  const merges = list.flatMap((g) => g.records.filter((r) => r.id !== kept(g)).map((r) => ({ keep: kept(g), merge: r.id })))
  const names = new Map<number, SailorRecord>(list.flatMap((g) => g.records).map((r) => [r.id, r]))
  if (list.length > 1 && !confirm(`Merge ${list.length} sailors? You can undo each one under Merged.`)) return
  failures.value = []
  let merged = 0
  progress.value = { done: 0, of: merges.length }
  await action.run(async () => {
    // A few at a time, so progress shows and a slow connection doesn't time out.
    for (let i = 0; i < merges.length; i += 10) {
      const result = await mergeSailors(merges.slice(i, i + 10))
      merged += result.merged.length
      failures.value.push(...result.failed.map((f) => `${names.get(f.id)!.name}: ${f.error}`))
      progress.value = { done: Math.min(i + 10, merges.length), of: merges.length }
    }
  })
  progress.value = null
  toggle(list, false)
  await refresh()
  if (merged) emit('merged', merged)
}

/** The last group marked as different people, to take back a slip. */
const marked = ref<DuplicateGroup | null>(null)
async function setDifferent(g: DuplicateGroup, different: boolean) {
  if (!(await action.run(() => setDistinct(g.records.map((r) => r.id), different)))) return
  marked.value = different ? g : null
  toggle([g], false)
  await refresh()
}
</script>

<template>
  <section>
    <p class="mb-2 max-w-3xl text-[13px] text-slate-600">
      These have the same name and close class years, and were never at two regattas at once. Techscore doesn't say which
      profiles belong to one person, so check the ones you don't know: common names can be two people.
    </p>
    <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
      <input v-model="name" type="search" placeholder="Filter by name…" aria-label="Filter by name" class="input w-full sm:w-52" />
      <div class="flex flex-wrap gap-x-3" role="group" aria-label="Kind of match">
        <button type="button" class="btn-link" :class="{ 'font-semibold !text-slate-900': !kind }" :aria-pressed="!kind" @click="kind = null">
          All {{ matching.length }}
        </button>
        <button
          v-for="k in KINDS"
          :key="k.kind"
          type="button"
          class="btn-link"
          :class="{ 'font-semibold !text-slate-900': kind === k.kind }"
          :aria-pressed="kind === k.kind"
          @click="kind = k.kind"
        >
          {{ k.label }} {{ count(k.kind) }}
        </button>
      </div>
      <button type="button" class="btn btn-primary ml-auto" :disabled="!chosen.length || action.pending.value" @click="merge(chosen)">
        {{ progress ? `Merging ${progress.done} of ${progress.of}…` : `Merge selected (${chosen.length})` }}
      </button>
    </div>
    <p v-if="marked" class="mb-2 text-[13px] text-slate-600" role="status">
      {{ marked.records[0]!.name }}: marked as different people.
      <button type="button" class="btn-link" :disabled="action.pending.value" @click="setDifferent(marked, false)">Undo</button>
    </p>
    <FormErrors :errors="[...action.errors.value, ...failures]" class="mb-2" />

    <div v-if="shown.length" class="relative max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="min-w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">
              <input
                type="checkbox"
                class="align-middle"
                aria-label="Select every sailor shown"
                :checked="allTicked"
                :disabled="action.pending.value"
                @change="toggle(shown, !allTicked)"
              />
            </th>
            <th scope="col" class="px-2 py-1 text-left">Keep</th>
            <th scope="col" class="px-2 py-1 text-left">Sailor</th>
            <th scope="col" class="px-2 py-1 text-left">Team</th>
            <th scope="col" class="px-2 py-1 text-left">Raced</th>
            <th scope="col" class="px-2 py-1 text-right">Regattas</th>
            <th scope="col" class="px-2 py-1"><span class="sr-only">Decision</span></th>
          </tr>
        </thead>
        <tbody v-for="g in shown" :key="keyOf(g)" class="border-b border-slate-200 last:border-0">
          <tr v-for="(r, i) in g.records" :key="r.id">
            <td v-if="i === 0" :rowspan="g.records.length" class="px-2 py-1 align-top">
              <input
                type="checkbox"
                class="align-middle"
                :aria-label="`Select ${r.name}`"
                :checked="ticked.has(keyOf(g))"
                :disabled="action.pending.value"
                @change="toggle([g], !ticked.has(keyOf(g)))"
              />
            </td>
            <td class="px-2 py-0.5">
              <input
                type="radio"
                class="align-middle"
                :name="`keep-${keyOf(g)}`"
                :aria-label="`Keep ${r.slug}`"
                :checked="kept(g) === r.id"
                @change="keeps[keyOf(g)] = r.id"
              />
            </td>
            <td class="px-2 py-0.5 whitespace-nowrap">
              <NuxtLink :to="`/profile/${r.slug}`" target="_blank" class="font-medium" :title="r.slug">{{ r.name }}</NuxtLink>
              <span class="ml-1 text-xs text-slate-400">{{ r.gradYear ?? 'no class year' }}</span>
              <span v-if="r.claimed" class="ml-1 text-xs text-slate-500">has account</span>
            </td>
            <td class="px-2 py-0.5 whitespace-nowrap">
              <TeamLink v-if="r.team" :team="r.team" size="xs" />
              <span v-else class="text-slate-400">–</span>
            </td>
            <td class="px-2 py-0.5 whitespace-nowrap text-slate-600">{{ careerSpan(r) }}</td>
            <td class="px-2 py-0.5 text-right tabular-nums">{{ r.regattaCount }}</td>
            <td v-if="i === 0" :rowspan="g.records.length" class="px-2 py-1 align-top whitespace-nowrap">
              <span class="flex justify-end gap-1">
                <NuxtLink v-if="g.records.length === 2" :to="compareTo(g)" class="btn hover:no-underline">Compare</NuxtLink>
                <button type="button" class="btn" :disabled="action.pending.value" @click="merge([g])">Merge</button>
                <button type="button" class="btn" :disabled="action.pending.value" @click="setDifferent(g, true)">Different people</button>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-[13px] text-slate-500">{{ groups?.length ? 'None match.' : 'None left to look at.' }}</p>
    <p v-if="filtered.length > shown.length" class="mt-2 text-[13px] text-slate-500">
      Showing {{ shown.length }} of {{ filtered.length }}, most recently active first.
      <button type="button" class="btn-link" @click="limit += PAGE">Show {{ Math.min(PAGE, filtered.length - shown.length) }} more</button>
    </p>
  </section>
</template>
