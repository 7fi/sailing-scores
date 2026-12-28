<script setup lang="ts">
/** A short table of places or people with how many races (and regattas) a sailor has had there or with them. Long ones start cut short. */
export interface RaceCount {
  name: string
  to: string
  /** After the name, such as what they sailed as. */
  note?: string
  /** A rank to show in front, for those who have one. */
  rank?: number
  regattas?: number
  races: number
}
const props = defineProps<{ title: string; what: string; rows: RaceCount[] }>()

const SHORT = 10
const all = ref(false)
const shown = computed(() => (all.value || props.rows.length <= SHORT + 2 ? props.rows : props.rows.slice(0, SHORT)))
const has = (key: 'rank' | 'regattas') => props.rows.some((r) => r[key] != null)
</script>

<template>
  <section v-if="rows.length">
    <SectionHeading>{{ title }}<span class="font-normal normal-case">{{ rows.length }}</span></SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">{{ what }}</th>
            <th v-if="has('rank')" scope="col" class="px-2 py-1 text-right"><Hint text="Where the two of them rank as a pair">Rank</Hint></th>
            <th v-if="has('regattas')" scope="col" class="px-2 py-1 text-right">Regattas</th>
            <th scope="col" class="px-2 py-1 text-right">Races</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="r in shown" :key="r.to" class="row">
            <td class="px-2 py-1">
              <RowLink :to="r.to" />
              <NuxtLink :to="r.to">{{ r.name }}</NuxtLink
              ><span v-if="r.note" class="text-xs text-slate-500">{{ ` ${r.note}` }}</span>
            </td>
            <td v-if="has('rank')" class="px-2 py-1 text-right tabular-nums">{{ r.rank }}</td>
            <td v-if="has('regattas')" class="px-2 py-1 text-right text-slate-600 tabular-nums">{{ r.regattas }}</td>
            <td class="px-2 py-1 text-right font-medium tabular-nums">{{ r.races }}</td>
          </tr>
        </tbody>
      </table>
      <button v-if="shown.length < rows.length" type="button" class="btn-link w-full border-t border-slate-100 px-2 py-1 text-left" @click="all = true">
        Show all {{ rows.length }}
      </button>
    </div>
  </section>
</template>
