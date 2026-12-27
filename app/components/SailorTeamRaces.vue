<script setup lang="ts">
import type { SailorTeamRacing } from '~~/shared/types/api'

/** A team's races in order, each with its opponent and whether it was won. Races a sailor sat out are faded. */
defineProps<{ racing: Pick<SailorTeamRacing, 'races'>; aboardNames?: string }>()

const word = { win: 'won', loss: 'lost', tie: 'tied' } as const
type Race = SailorTeamRacing['races'][number]
const title = (r: Race, names = '') =>
  [
    `Race ${r.number}, ${r.round}: ${r.result ? `${word[r.result]}${r.places ? ` ${r.places}` : ''} against` : 'against'} ${r.opponent.team.schoolName} ${r.opponent.entryName}`,
    r.aboard ? '' : ` (${names} sat out)`,
    r.counted ? '' : ', a sail-off',
  ].join('')
</script>

<template>
  <ol class="flex flex-wrap gap-1" aria-label="Races">
    <li
      v-for="r in racing.races"
      :key="r.number"
      class="flex w-8 flex-col items-center rounded border border-slate-200 pt-1 text-xs leading-4"
      :class="{ 'opacity-40': r.result && !r.aboard, 'border-dashed': !r.counted }"
      :title="title(r, aboardNames)"
    >
      <TeamBurgee :slug="r.opponent.team.slug" size="xs" :label="r.opponent.team.schoolName" />
      <span class="mt-0.5 w-full rounded-b-[3px] text-center font-semibold" :class="r.result ? outcomeClass[r.result] : 'text-faint'">{{ r.result ? outcomeLetter[r.result] : '·' }}</span>
    </li>
  </ol>
</template>
