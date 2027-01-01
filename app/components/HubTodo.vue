<script setup lang="ts">
import type { HubTodo } from '~~/shared/types/lineup'
import { eventDates } from '~~/shared/utils/calendar'
import { missingText } from '~~/shared/utils/rpGaps'
import { addDays } from '~~/shared/utils/weekend'
import { useHubTodo } from '~/services/hub'

/** What this user still has to do for the team, at the top of its events. Not there when there's nothing. */
const { data: hub, team, base, onUpdate } = useHub()
const me = useMe()
const { data, refresh } = useHubTodo(team)
onUpdate((e) => {
  if (e.type !== 'message' && e.type !== 'channels' && e.type !== 'cars') refresh()
})

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`)
const day = (date: string) => {
  if (date === hub.value.today) return 'today'
  return date === addDays(hub.value.today, 1) ? 'tomorrow' : eventDates({ startDate: date, endDate: date })
}
const some = (titles: string[]) => (titles.length > 2 ? `${titles[0]} and ${titles.length - 1} more` : titles.join(' and '))

/** `lead` is what it's about and the link, and `rest` reads on from it. */
function line(t: HubTodo): { lead: string; rest: string; to: string } {
  const event = (id: number) => `${base.value}/events/${id}`
  const plan = (p: { season: string; saturday: string }) => `${base.value}?view=season&season=${p.season}#${p.saturday}`
  switch (t.kind) {
    case 'rp': {
      const missing = t.rp.missing.map((m) => (t.rp.missing.length > 1 ? `${m.name}: ${missingText(m, t.rp)}` : missingText(m, t.rp))).join('. ')
      return {
        lead: `RP for ${t.title}`,
        rest: ` is missing ${missing.replace(/\bnobody yet\b/g, 'everyone')}. ${t.lastDay === 'today' ? 'Due today, before protest time ends.' : t.rp.techscore ? "Techscore still doesn't show it." : ''}`,
        to: `${event(t.eventId)}#rp`,
      }
    }
    case 'practice':
      return { lead: `${t.title} ${day(t.date)}`, rest: `: ${people(t.waiting)} ${t.waiting === 1 ? "hasn't" : "haven't"} said if they're going.`, to: event(t.eventId) }
    case 'lineup': {
      const [first, ...more] = t.regattas
      if (more.length) return { lead: `${t.regattas.length} lineups for the coming week`, rest: ` aren't published: ${t.regattas.map((r) => r.title).join(', ')}.`, to: plan(t) }
      return {
        lead: first!.title,
        rest: ` is ${first!.startDate === hub.value.today ? 'today' : eventDates(first!)}, and its lineup isn't published${first!.filled ? `: ${first!.filled} of ${first!.seats} seats filled` : ''}.`,
        to: event(first!.eventId),
      }
    }
    case 'drop':
      return {
        lead: `Drop deadline ${day(t.date)}`,
        rest: ` for ${some(t.regattas.map((r) => r.title))}, without a full lineup yet.`,
        to: plan(t),
      }
    case 'weekends':
      return { lead: "Weekends you can't make", rest: `: ${t.count} with ${t.count === 1 ? 'a regatta' : 'regattas'} and no answer from you.`, to: `${base.value}/weekends` }
  }
}
const claims = computed(() => claimsWaiting(me.value, team.value))
const requests = computed(() => requestsWaiting(me.value, team.value))
const lines = computed(() => [
  ...(data.value?.todo ?? []).map(line),
  ...(hub.value.manager && claims.value ? [{ lead: 'Sailors to confirm', rest: `: ${people(claims.value)} ${claims.value === 1 ? 'says' : 'say'} they're a sailor on the team.`, to: `${base.value}/manage` }] : []),
  ...(hub.value.manager && requests.value ? [{ lead: 'Requests to manage the team', rest: `: ${people(requests.value)} ${requests.value === 1 ? 'is' : 'are'} waiting for an answer.`, to: `${base.value}/manage` }] : []),
])
</script>

<template>
  <section v-if="lines.length">
    <SectionHeading>To do <span class="font-normal normal-case">{{ lines.length }}</span></SectionHeading>
    <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-ui leading-5">
      <li v-for="(l, i) in lines" :key="i" class="row px-2.5 py-2 md:px-2 md:py-1">
        <RowLink :to="l.to" />
        <NuxtLink :to="l.to" class="font-medium">{{ l.lead }}</NuxtLink><span class="text-slate-600">{{ l.rest }}</span>
      </li>
    </ul>
  </section>
</template>
