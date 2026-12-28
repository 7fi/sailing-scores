<script setup lang="ts">
import type { RegattaMention, SailorHighlights } from '~~/shared/types/api'
import { ordinal, seasonName } from '~~/shared/utils/format'
import { recordText } from '~~/shared/utils/teamRacing'

/** What stands out in the races a stats page is about: the best of them, and habits. Leaves out what there are too few races to say. */
const props = defineProps<{ highlights: SailorHighlights; team: boolean }>()

interface Line {
  label: string
  value: string
  note: string
  /** Named after the note, with a link. */
  regatta?: RegattaMention
}
const lines = computed((): Line[] => {
  const { best, wins, run, usual, bounce, thirds } = props.highlights
  const list: (Line | false | null)[] = [
    best && {
      label: 'Best regatta',
      value: best.tally.record ? recordText(best.tally.record) : best.tally.place!.toFixed(1),
      note: best.tally.record ? 'at' : `average place of ${Math.round(best.tally.fleet!)}, in ${racesText(best.tally.races)} at`,
      regatta: best.regatta,
    },
    wins && { label: 'Most wins at a regatta', value: String(wins.won), note: `of ${racesText(wins.races)}, at`, regatta: wins.regatta },
    run && {
      label: props.team ? 'Longest winning streak' : 'Longest run in the top three',
      value: racesText(run.races),
      note: run.from.slug === run.to.slug && run.from.season === run.to.season ? 'at' : 'up to',
      regatta: run.to,
    },
    usual && {
      label: 'Usual place',
      value: usual.from === usual.to ? ordinal(usual.from) : `${ordinal(usual.from)} to ${ordinal(usual.to)}`,
      note: 'in the middle half of their races',
    },
    bounce && {
      label: 'Bounces back',
      value: percent(bounce.good / bounce.races),
      note: props.team ? `of the ${bounce.races} races after a loss were won` : `of the ${bounce.races} races after one in the back half were in the front half`,
    },
    thirds && {
      label: 'Start to end of a regatta',
      value: `${thirds.first.toFixed(1)} to ${thirds.last.toFixed(1)}`,
      note: `average place in the first and last third of ${thirds.regattas} regattas`,
    },
  ]
  return list.filter((l) => !!l)
})
</script>

<template>
  <section v-if="lines.length" class="min-w-0">
    <SectionHeading>Highlights</SectionHeading>
    <dl class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <div v-for="l in lines" :key="l.label" class="grid gap-x-2 px-2 py-1 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
        <dt class="text-slate-600">{{ l.label }}</dt>
        <dd>
          <span class="font-semibold tabular-nums">{{ l.value }}</span
          ><span class="text-slate-600"
            >{{ ` ${l.note} ` }}<template v-if="l.regatta"><NuxtLink :to="`/${l.regatta.season}/${l.regatta.slug}`">{{ l.regatta.name }}</NuxtLink>, {{ seasonName(l.regatta.season) }}</template></span
          >
        </dd>
      </div>
    </dl>
  </section>
</template>
