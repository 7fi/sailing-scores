<script setup lang="ts">
import type { RegattaMention, SailorHighlights } from '~~/shared/types/api'
import { ordinal, seasonName } from '~~/shared/utils/format'
import { recordText } from '~~/shared/utils/teamRacing'

/** What stands out in the races a stats page is about: the best of them, and habits. Leaves out what there are too few races to say. */
const props = defineProps<{ highlights: SailorHighlights; team: boolean }>()

const advanced = useAdvancedMode()

interface Line {
  label: string
  /** In bold. */
  value?: string
  note?: string
  /** Named after the note, with a link. */
  regatta?: RegattaMention
}
const lines = computed((): Line[] => {
  const { wins, run, usual, bounce, thirds } = props.highlights
  const list: (Line | false | null)[] = [
    wins && { label: 'Most wins at a regatta', value: String(wins.won), note: `of ${racesText(wins.races)}, at`, regatta: wins.regatta },
    run && {
      label: props.team ? 'Longest winning streak' : 'Longest run in the top three',
      value: racesText(run.races),
      note: run.from.slug === run.to.slug && run.from.season === run.to.season ? 'at' : 'up to',
      regatta: run.to,
    },
    usual && { label: 'Usual place', value: usual.from === usual.to ? ordinal(usual.from) : `${ordinal(usual.from)} to ${ordinal(usual.to)}` },
    bounce && {
      label: 'Bounces back',
      note: props.team
        ? `They lost ${racesText(bounce.bad)}. They won ${percent(bounce.good / bounce.next)} of the next races.`
        : `They had ${racesText(bounce.bad)} in the back half. In ${percent(bounce.good / bounce.next)} of the next races, they finished in the top half.`,
    },
    advanced.value &&
      thirds && {
        label: 'Early and late races',
        note: `They average ${thirds.first.toFixed(1)} in the first third of a regatta's races and ${thirds.last.toFixed(1)} in the last third, over ${thirds.regattas} regattas.`,
      },
  ]
  return list.filter((l) => !!l)
})
const best = computed(() => props.highlights.best)
const total = (n: number) => `${n} total ${n === 1 ? 'race' : 'races'}`
</script>

<template>
  <section v-if="best || lines.length" class="min-w-0">
    <SectionHeading>Highlights</SectionHeading>
    <dl class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <div v-if="best" class="grid gap-x-2 px-2 py-1 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
        <dt class="text-slate-600">Best regatta</dt>
        <dd>
          <NuxtLink :to="`/${best.regatta.season}/${best.regatta.slug}`" class="font-medium">{{ best.regatta.name }}</NuxtLink> <span class="whitespace-nowrap text-slate-600">{{ seasonName(best.regatta.season) }}</span>
          <span class="block text-slate-600 tabular-nums">
            <template v-if="best.tally.record"><span class="font-semibold text-slate-900">{{ recordText(best.tally.record) }}</span> record</template>
            <template v-else>average place of <span class="font-semibold text-slate-900">{{ best.tally.place!.toFixed(1) }}</span>/{{ Math.round(best.tally.fleet!) }} boats</template>, {{ total(best.tally.races) }}
          </span>
        </dd>
      </div>
      <div v-for="l in lines" :key="l.label" class="grid gap-x-2 px-2 py-1 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
        <dt class="text-slate-600">{{ l.label }}</dt>
        <dd>
          <span v-if="l.value" class="font-semibold tabular-nums">{{ l.value }}</span
          ><span v-if="l.note" class="text-slate-600"
            >{{ ` ${l.note} ` }}<template v-if="l.regatta"><NuxtLink :to="`/${l.regatta.season}/${l.regatta.slug}`">{{ l.regatta.name }}</NuxtLink>, {{ seasonName(l.regatta.season) }}</template></span
          >
        </dd>
      </div>
    </dl>
  </section>
</template>
