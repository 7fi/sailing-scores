<script setup lang="ts">
import type { StartInput } from '~~/shared/validation/schemas'
import { startAs } from '~/services/profiles'
import { safeNext } from '~/utils/routes'

/**
 * Where registering leads: one question, and what each answer needs (`?as=`). Every step can be skipped, and then
 * it's on to `?next=` or the home page. The profile links back here.
 */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Welcome', robots: 'noindex' })

type Answer = Exclude<StartInput['as'], 'skipped'>
const answers: { as: Answer; title: string; what: string }[] = [
  { as: 'sailor', title: 'I sail', what: 'Link your results to your account.' },
  { as: 'coach', title: 'I coach or run a team', what: 'For coaches, captains and team managers.' },
  { as: 'spectator', title: 'I follow sailors', what: 'Pick them, and their results are on your home page.' },
]

const route = useRoute()
const me = useMe()
const step = computed(() => answers.find((a) => a.as === route.query.as)?.as)
const next = computed(() => safeNext(route.query.next, '/'))
const firstName = computed(() => me.value.user?.name.trim().split(/\s+/)[0])

/** Nobody waits for this or hears if it fails: it only decides what the home page suggests. */
const remember = (as: StartInput['as']) => startAs(as).catch(() => {})
function choose(as: Answer) {
  remember(as)
  return navigateTo({ query: { ...route.query, as } })
}
async function skip() {
  // The home page would otherwise ask again.
  await remember('skipped')
  await leave()
}
const leave = () => navigateTo(next.value, { replace: true })
</script>

<template>
  <div class="mx-auto max-w-md py-4 sm:py-6">
    <template v-if="!step">
      <h1 class="text-xl font-bold tracking-tight break-words">Welcome{{ firstName ? `, ${firstName}` : '' }}</h1>
      <p class="mt-0.5 mb-3 text-sm text-slate-600">What will you mostly do here?</p>
      <ul class="space-y-2">
        <li v-for="a in answers" :key="a.as">
          <button type="button" class="block w-full rounded border border-slate-300 bg-surface px-3 py-3 text-left hover:border-navy-500 hover:bg-navy-50" @click="choose(a.as)">
            <span class="block text-base font-semibold text-slate-900">{{ a.title }}</span>
            <span class="block text-[13px] text-slate-600">{{ a.what }}</span>
          </button>
        </li>
      </ul>
      <button type="button" class="btn-link mt-3 py-1" @click="skip">Skip</button>
    </template>
    <WelcomeSailor v-else-if="step === 'sailor'" :next="next" @done="leave" />
    <WelcomeCoach v-else-if="step === 'coach'" :next="next" @done="leave" />
    <WelcomeSpectator v-else @done="leave" />
  </div>
</template>
