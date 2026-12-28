<script setup lang="ts">
import type { HubEventDetails } from '~~/shared/types/hub'
import type { HubRp } from '~~/shared/types/lineup'
import { eventDates } from '~~/shared/utils/calendar'
import { missingText } from '~~/shared/utils/rpGaps'

/** For the team's managers: who's missing from its RP at a regatta that has started, and when that's due. */
const props = defineProps<{ event: HubEventDetails; rp: HubRp }>()
const { data: hub } = useHub()

const regatta = computed(() => props.event.regatta!)
const several = computed(() => props.rp.missing.length > 1 || props.event.standing?.boats !== 1)
const lastDay = computed(() => eventDates({ startDate: props.event.endDate, endDate: props.event.endDate }))
const due = computed(() => {
  const { today } = hub.value
  if (today === props.event.endDate) return 'Due today, before protest time ends.'
  if (today > props.event.endDate) return `It was due before protest time ended on ${lastDay.value}.`
  return `Due before protest time ends on ${lastDay.value}, the last day.`
})
const enter = (entryId: number) =>
  regatta.value.singlehanded ? `/${regatta.value.season}/${regatta.value.slug}/manage/sailors` : `/${regatta.value.season}/${regatta.value.slug}/manage/rp?entry=${entryId}`
</script>

<template>
  <section id="rp" class="scroll-mt-14 text-[13px]">
    <SectionHeading>RP</SectionHeading>
    <template v-if="rp.missing.length">
      <ul>
        <li v-for="m in rp.missing" :key="m.entryId">
          <span class="font-medium">Missing{{ several ? ` for ${m.name}` : '' }}:</span> {{ missingText(m, rp) === 'nobody yet' ? 'everyone' : missingText(m, rp) }}.
          <NuxtLink v-if="!rp.techscore" :to="enter(m.entryId)">Fill it in</NuxtLink>
        </li>
      </ul>
      <p>
        {{ due }}
        <template v-if="rp.protestTime">
          See <a :href="rp.protestTime.url" target="_blank" rel="noopener">{{ rp.protestTime.title }}</a> on the notice board.
        </template>
      </p>
      <p v-if="rp.techscore" class="text-xs text-slate-600">
        This is what techscore showed{{ rp.techscore.readAt ? ` on ${rp.techscore.readAt}` : ' when it was last read' }}. RP often takes a day or more to get here, so if you've handed it in
        there's nothing to do. If not, <a href="https://ts.collegesailing.org/" target="_blank" rel="noopener">hand it in on techscore</a>.
      </p>
    </template>
    <p v-else class="text-slate-600">
      Everyone is named for {{ rp.races === 1 ? 'the race' : `the ${rp.races} races` }} sailed so far.
    </p>
  </section>
</template>
