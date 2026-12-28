<script setup lang="ts">
import type { Championship, ChampionshipRow } from '~~/shared/types/api'
import { ordinal } from '~~/shared/utils/format'

/**
 * Everyone in a championship and how they got in, or before the field is known, everyone with a place so
 * far. On phones how they got in goes under the name.
 */
const props = defineProps<{ championship: Championship }>()

const sailed = computed(() => props.championship.rows.some((r) => r.final != null))
const semifinals = computed(() => props.championship.rows.some((r) => r.semifinal))
/** Without that year's rules it's only where they finished, which isn't always why they were in. */
const howLabel = computed(() => {
  const c = props.championship
  if (!c.rows.some((r) => r.how.length)) return null
  return c.hasRule && !c.openEntry ? 'How they got in' : c.key === 'sloop' ? 'McMillan Cup' : 'Conference championship'
})
const unknown = computed(() => (props.championship.hasRule ? 'Not known' : '–'))
const semifinalText = (r: ChampionshipRow) => (r.semifinal ? `${ordinal(r.semifinal.place)}${r.semifinal.half ? ` ${r.semifinal.half}` : ''}` : r.straight ? 'Straight to final' : '–')
</script>

<template>
  <div class="w-fit max-w-full rounded border border-slate-200 bg-surface">
    <table class="text-[13px] leading-5">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th v-if="sailed" scope="col" class="w-8 px-2 py-1 text-right"><span class="sr-only">Final place</span><span aria-hidden="true">#</span></th>
          <th scope="col" class="px-2 py-1 text-left">{{ championship.rows[0]?.sailor ? 'Sailor' : 'Team' }}</th>
          <th v-if="howLabel" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">{{ howLabel }}</th>
          <th v-if="semifinals" scope="col" class="px-2 py-1 text-left">Semifinal</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr v-for="r in championship.rows" :key="r.sailor?.slug ?? r.team.slug" class="align-top">
          <td v-if="sailed" class="px-2 py-1 text-right"><Placement :position="r.final" /></td>
          <td class="px-2 py-1">
            <EntryLink :team="r.team" :sailor="r.sailor" name="" stack />
            <p v-if="howLabel" class="pl-[26px] text-xs leading-4 text-slate-600 sm:hidden">
              <ChampionshipHow v-if="r.how.length" :how="r.how" />
              <span v-else class="text-slate-400">{{ unknown }}</span>
            </p>
          </td>
          <td v-if="howLabel" class="hidden px-2 py-1 text-slate-700 sm:table-cell">
            <ChampionshipHow v-if="r.how.length" :how="r.how" />
            <span v-else class="text-slate-400">{{ unknown }}</span>
          </td>
          <td v-if="semifinals" class="px-2 py-1 whitespace-nowrap text-slate-600">
            <NuxtLink v-if="r.semifinal" :to="`/${r.semifinal.regatta.season}/${r.semifinal.regatta.slug}`">{{ semifinalText(r) }}</NuxtLink>
            <span v-else class="text-slate-500">{{ semifinalText(r) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
