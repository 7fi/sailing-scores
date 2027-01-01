<script setup lang="ts">
import type { HomeNext, NextPractice, NextRegatta } from '~~/shared/types/api'
import { eventDates, timeLabel, timeRange } from '~~/shared/utils/calendar'
import { dateRange } from '~~/shared/utils/format'
import { startHint } from '~~/shared/utils/nextUp'
import { reportLabel } from '~~/shared/utils/schedule'
import { boatText, nameList } from '~/utils/teamRacing'

/** The top of the home page for someone signed in: a line each for what's next and what waits for them, or nothing at all. */
const props = defineProps<{ next: HomeNext }>()
defineEmits<{ answered: [] }>()
const me = useMe()

/** Named only for people on several. */
const manyTeams = computed(() => new Set([...props.next.practices, ...props.next.regattas].map((n) => n.team.slug)).size > 1)
const dotted = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

const practiceText = ({ team, event: e, noAnswer }: NextPractice) =>
  dotted(
    manyTeams.value && team.schoolName,
    e.title.toLowerCase() !== 'practice' && e.title,
    e.location,
    noAnswer != null && [`${e.goingCount} going`, e.maybeCount && `${e.maybeCount} maybe`, noAnswer && `${noAnswer} no answer yet`].filter(Boolean).join(', '),
  )

const racing = (r: NextRegatta) => r.regatta.status === 'in_progress'
/** The hub's page has the roster and cars; once racing begins, the scores are what people want. */
const regattaLink = (r: NextRegatta) =>
  r.event && !racing(r) ? `/hub/${r.team.slug}/events/${r.event.id}` : `/${r.regatta.season}/${r.regatta.slug}`
function regattaText(r: NextRegatta) {
  const report = r.standing && reportLabel(r.standing, r.regatta)
  const meet = [r.event?.startTime && timeLabel(r.event.startTime), r.event?.location].filter(Boolean).join(', ')
  return dotted(manyTeams.value && r.team.schoolName, eventDates(r.regatta), report && `Report ${report}`, meet && `Meet ${meet}`)
}
const PARTS = { lineup: "You're in the lineup", roster: "You're on the roster", open: 'Roster not picked yet' }
function partText({ part, event, regatta }: NextRegatta) {
  if (event?.place) return `${PARTS.lineup}: ${event.place}`
  if (part === 'lineup' || part === 'roster') return PARTS[part]
  // Once they're racing it's too late to matter.
  if (!event || regatta.status !== 'scheduled') return null
  if (part) return PARTS[part]
  return `${event.everyone ? 'Everyone' : `${event.rosterCount} on the roster`}${event.planning ? ', not published' : ''}`
}
const moreText = (n: number) => `${n} more that weekend`

function followedText({ regatta, part, sailors }: NextRegatta) {
  const names = sailors.map((s) => s.name)
  const who = nameList(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names)
  return dotted(eventDates(regatta), part === 'lineup' ? who : `${who} may sail`)
}

const HINTS = {
  ask: { text: 'Sail, coach or follow someone?', link: 'Set up your page', to: '/welcome' },
  sailor: { text: "Your sailing record isn't linked to your account yet.", link: 'Find it', to: '/welcome?as=sailor' },
  coach: { text: "You don't manage a team here yet.", link: 'Ask to manage yours', to: '/welcome?as=coach' },
}
const hint = computed(() => HINTS[startHint(me.value, props.next.startedAs)!])
/** What needs something from them. */
const waiting = computed(() => {
  const [claims, requests, messages] = [claimsWaiting(me.value), requestsWaiting(me.value), me.value.feedbackWaiting]
  return [
    ...props.next.toAnswer.map(({ team, count }) => ({
      text: '',
      link: `Answer ${count} more ${count === 1 ? 'practice' : 'practices'} this week${manyTeams.value ? ` for ${team.schoolName}` : ''}`,
      to: `/hub/${team.slug}`,
    })),
    ...props.next.toDo.map(({ team, count, onlyWeekends }) =>
      onlyWeekends
        ? { text: '', link: `Say which weekends you can't make${manyTeams.value ? ` for ${team.schoolName}` : ''}`, to: `/hub/${team.slug}/weekends` }
        : { text: '', link: `${count} ${count === 1 ? 'thing' : 'things'} to do for ${team.schoolName}`, to: `/hub/${team.slug}` },
    ),
    ...(claims ? [{ text: `${claims === 1 ? 'A sailor is' : `${claims} sailors are`} waiting for you to confirm who they are.`, link: 'Review', to: '/profile#claims' }] : []),
    ...(requests ? [{ text: `${requests === 1 ? 'Someone is' : `${requests} people are`} asking to manage a team.`, link: 'Review', to: '/profile#requests' }] : []),
    ...(messages ? [{ text: `${messages === 1 ? 'Someone has' : `${messages} people have`} written from the contact page.`, link: 'Read', to: '/admin/feedback' }] : []),
  ]
})
const any = computed(() => {
  const { practices, regattas, following, latest } = props.next
  return practices.length + regattas.length + following.length + waiting.value.length > 0 || !!latest || !!hint.value
})

const line = 'flex gap-2 px-2 py-1.5'
const label = 'w-14 shrink-0 text-xs leading-5 text-slate-500'
const body = 'flex min-w-0 flex-1 items-center justify-between gap-x-3'
</script>

<template>
  <section v-if="any" aria-label="What's next for you">
    <ul class="max-w-3xl divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <li v-for="p in next.practices" :key="`p${p.event.id}`" :class="line">
        <span :class="label">Practice</span>
        <!-- On a phone the answer goes below. -->
        <div class="flex-wrap gap-y-1" :class="body">
          <div class="min-w-0">
            <NuxtLink :to="`/hub/${p.team.slug}/events/${p.event.id}`" class="font-medium">{{
              [eventDates(p.event), timeRange(p.event.startTime, p.event.endTime)].filter(Boolean).join(', ')
            }}</NuxtLink>
            <span class="flex flex-wrap gap-x-2 text-xs text-slate-500">
              <span v-if="practiceText(p)">{{ practiceText(p) }}</span>
              <RideSign :ride="p.event.ride" />
            </span>
          </div>
          <HubRsvp v-if="p.event.asksRsvp && p.event.onRoster" :key="p.event.id" :event="p.event" :team="p.team.slug" @saved="$emit('answered')" />
        </div>
      </li>
      <li v-for="r in next.regattas" :key="`r${r.team.slug}${r.regatta.id}`" class="row" :class="line">
        <RowLink :to="regattaLink(r)" />
        <span :class="label">{{ racing(r) ? 'Racing' : 'Regatta' }}</span>
        <div :class="body">
          <div class="min-w-0">
            <NuxtLink :to="regattaLink(r)" class="font-medium">{{ r.regatta.name }}</NuxtLink>
            <span class="flex flex-wrap gap-x-2 text-xs text-slate-500">
              <span>{{ regattaText(r) }}</span>
              <span v-if="partText(r)" :class="{ 'font-medium text-slate-700': r.part === 'lineup' || r.part === 'roster' }">{{ partText(r) }}</span>
              <RideSign v-if="r.event" :ride="r.event.ride" />
              <NuxtLink v-if="r.more" :to="r.event ? `/hub/${r.team.slug}` : `/teams/${r.team.slug}`">{{ moreText(r.more) }}</NuxtLink>
            </span>
          </div>
          <Placement v-if="r.position" :position="r.position" :of="r.regatta.entryCount" />
        </div>
      </li>
      <li v-for="(r, i) in next.following" :key="`f${r.team.slug}${r.regatta.id}`" class="row" :class="line">
        <RowLink :to="regattaLink(r)" />
        <span :class="label"><template v-if="!i">Following</template></span>
        <div :class="body">
          <div class="min-w-0">
            <span class="flex items-center gap-1.5">
              <TeamBurgee :slug="r.team.slug" size="xs" :label="r.team.schoolName" />
              <NuxtLink :to="regattaLink(r)" class="min-w-0 truncate font-medium">{{ r.regatta.name }}</NuxtLink>
            </span>
            <span class="flex flex-wrap gap-x-2 text-xs text-slate-500">
              <span>{{ followedText(r) }}</span>
              <NuxtLink v-if="r.more" :to="`/teams/${r.team.slug}`">{{ moreText(r.more) }}</NuxtLink>
            </span>
          </div>
        </div>
      </li>
      <li v-if="next.latest" class="row" :class="line">
        <RowLink :to="`/${next.latest.regatta.season}/${next.latest.regatta.slug}`" />
        <span :class="label">Result</span>
        <div :class="body">
          <div class="min-w-0">
            <NuxtLink :to="`/${next.latest.regatta.season}/${next.latest.regatta.slug}`" class="font-medium">{{ next.latest.regatta.name }}</NuxtLink>
            <span class="block text-xs text-slate-500">{{ dotted(dateRange(next.latest.regatta.startDate, next.latest.regatta.startDate, true), boatText(next.latest)) }}</span>
          </div>
          <Placement :position="next.latest.overallPosition" :of="next.latest.regatta.entryCount" />
        </div>
      </li>
      <li v-for="w in waiting" :key="w.to + w.link" class="bg-amber-50 px-2 py-1.5">
        {{ w.text }} <NuxtLink :to="w.to" class="font-medium">{{ w.link }}</NuxtLink>
      </li>
      <li v-if="hint" class="px-2 py-1.5">
        {{ hint.text }} <NuxtLink :to="hint.to" class="font-medium">{{ hint.link }}</NuxtLink>
      </li>
    </ul>
  </section>
</template>
