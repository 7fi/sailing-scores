<script setup lang="ts">
import type { MyProfileInput } from '~~/shared/validation/schemas'
import { changePassword as changeAccountPassword, logOut as endSession } from '~/services/auth'
import {
  updateMyProfile,
  useAccountOverview,
  useMyProfile,
  useProfile,
  withdrawClaim,
} from '~/services/profiles'

/**
 * The signed-in user's profile: their results as on their public profile, plus what only they see:
 * their email, who they follow, their details to edit, regattas to score, sailor claims to review, which emails they get, and their password.
 */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Your profile' })

const me = useMe()
const advanced = useAdvancedMode()
const route = useRoute()
// The season of "Regattas you score" lives in the URL (?season=f24); without one the server picks the latest.
const season = computed(() => (typeof route.query.season === 'string' ? route.query.season : undefined))
const [{ data: mine, refresh: refreshMine }, { data: overview }] = await Promise.all([
  useMyProfile(),
  useAccountOverview(season),
])
const { data: pub, refresh: refreshPublic } = await useProfile(() => mine.value?.slug ?? '')
const profile = computed(() => (pub.value && 'profile' in pub.value ? pub.value.profile : null))

async function logOut() {
  await endSession()
  await refreshMe()
  await navigateTo('/')
}

// ---------------------------------------------------------------- details
// A number input's v-model gives a number once typed in, and '' when empty.
const details = reactive<{ firstName: string; lastName: string; gradYear: string | number }>({ firstName: '', lastName: '', gradYear: '' })
const yearText = () => String(details.gradYear ?? '').trim()
const reset = () =>
  Object.assign(details, {
    firstName: mine.value?.firstName ?? '',
    lastName: mine.value?.lastName ?? '',
    gradYear: mine.value?.gradYear?.toString() ?? '',
  })
watch(mine, reset, { immediate: true })
const dirty = computed(
  () =>
    !!mine.value &&
    (details.firstName !== mine.value.firstName ||
      details.lastName !== mine.value.lastName ||
      yearText() !== (mine.value.gradYear?.toString() ?? '')),
)
const saveAction = useAction()
const saved = ref(false)
async function save() {
  saved.value = false
  const body: MyProfileInput = {
    firstName: details.firstName,
    lastName: details.lastName,
    gradYear: yearText() ? Number(yearText()) : null,
  }
  if (await saveAction.run(() => updateMyProfile(body))) {
    await Promise.all([refreshMine(), refreshPublic(), refreshMe()])
    saved.value = true
  }
}

// ---------------------------------------------------------------- claims
const claimAction = useAction()
async function withdraw() {
  if (await claimAction.run(withdrawClaim)) await refreshMe()
}

// ---------------------------------------------------------------- password
const { keep } = usePush()
const passwords = reactive({ current: '', next: '' })
const passwordState = reactive({ pending: false, error: '', done: false })
async function changePassword() {
  Object.assign(passwordState, { pending: true, error: '', done: false })
  const error = await changeAccountPassword(passwords.current, passwords.next)
  Object.assign(passwordState, { pending: false, error: error ?? '', done: !error })
  if (error) return
  Object.assign(passwords, { current: '', next: '' })
  // It's a new session, and this browser's notifications went with the old one.
  keep().catch(() => {})
}
</script>

<template>
  <ProfileView v-if="me.user && mine && profile && overview" :profile="profile" hide-scoring @changed="refreshPublic">
    <template #details>
      <p class="text-[13px] text-slate-600">
        {{ mine.email }} <span class="text-xs text-slate-400">· only you can see your email</span>
      </p>
    </template>
    <template #actions>
      <NuxtLink v-if="mine.hasSailor" :to="`/profile/${mine.slug}`" class="btn hover:no-underline">View public profile</NuxtLink>
      <button type="button" class="btn" @click="logOut">Log out</button>
    </template>

    <template #top>
      <section class="mb-4">
        <SectionHeading>Your details</SectionHeading>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="save">
          <div>
            <label for="me-first" class="field-label">First name</label>
            <input id="me-first" v-model="details.firstName" required maxlength="64" autocomplete="given-name" placeholder="First name" class="input w-40" />
          </div>
          <div>
            <label for="me-last" class="field-label">Last name</label>
            <input id="me-last" v-model="details.lastName" maxlength="64" autocomplete="family-name" placeholder="Last name" class="input w-40" />
          </div>
          <div>
            <label for="me-year" class="field-label">Class year</label>
            <input
              id="me-year"
              v-model="details.gradYear"
              type="number"
              min="1950"
              max="2100"
              inputmode="numeric"
              placeholder="2028"
              class="input w-20 tabular-nums"
            />
          </div>
          <button type="submit" class="btn btn-primary" :disabled="saveAction.pending.value || !dirty">Save</button>
          <button v-if="dirty" type="button" class="btn" @click="reset">Cancel</button>
          <p v-if="saved && !dirty" class="self-center text-[13px] text-slate-600">Saved.</p>
        </form>
        <p class="mt-1 text-xs text-slate-500">
          {{
            mine.hasSailor
              ? 'Your name and class year also update your sailing record.'
              : 'Your name shows to your team in its hub, and to managers and scorers you work with. You have no public profile.'
          }}
        </p>
        <FormErrors :errors="saveAction.errors.value" class="mt-1" />
      </section>
    </template>

    <template #main>
      <ClaimsToReview />
      <TeamRequests />
      <section>
        <SectionHeading>
          Regattas you score
          <NuxtLink v-if="canCreateRegattas(me)" to="/regattas/new" class="ml-auto font-medium normal-case">New regatta</NuxtLink>
        </SectionHeading>
        <div v-if="overview.seasons.length > 1 && overview.season" class="mb-1.5 flex flex-wrap items-center gap-2 text-[13px]">
          <SeasonPicker :seasons="overview.seasons" :current="overview.season" :to="(slug) => `/profile?season=${slug}`" />
          <span class="text-slate-500">
            {{ overview.regattas.length }} {{ overview.regattas.length === 1 ? 'regatta' : 'regattas' }} ·
            {{ overview.seasons.length }} seasons in all
          </span>
        </div>
        <RegattaTable v-if="overview.regattas.length" :regattas="overview.regattas" show-status />
        <p v-else class="text-[13px] text-slate-500">
          {{
            canCreateRegattas(me)
              ? 'None yet. Regattas you create, are added to as a scorer, or that your team hosts show up here.'
              : 'None. A team manager or an admin can add you as a scorer.'
          }}
        </p>
      </section>
    </template>

    <template #aside>
      <section>
        <SectionHeading>
          Following
          <NuxtLink v-if="mine.following.length" to="/following" class="ml-auto font-medium normal-case">Their regattas</NuxtLink>
        </SectionHeading>
        <ProfileList :people="mine.following" empty="Follow sailors from their profiles or a team's roster to see how they're doing." />
      </section>
      <section v-if="!me.sailor">
        <SectionHeading>Sailing record</SectionHeading>
        <p v-if="me.claim" class="text-[13px] text-slate-600">
          You claimed <NuxtLink :to="`/profile/${me.claim.sailor.slug}`">{{ me.claim.sailor.name }}</NuxtLink>. A manager of the
          team will review it.
          <button type="button" class="btn-link" :disabled="claimAction.pending.value" @click="withdraw">Withdraw</button>
        </p>
        <p v-else class="text-[13px] text-slate-600">
          If you sail, <NuxtLink :to="{ path: '/welcome', query: { as: 'sailor', next: '/profile' } }">find your record</NuxtLink> and
          link it to your account. Your results then show here.
          <template v-if="!me.teams.length && !me.asked.length">
            If you coach or run a team, <NuxtLink :to="{ path: '/welcome', query: { as: 'coach', next: '/profile' } }">ask to manage it</NuxtLink>.
          </template>
        </p>
        <FormErrors :errors="claimAction.errors.value" />
      </section>
      <section v-if="me.asked.length">
        <SectionHeading>Teams you asked to manage</SectionHeading>
        <ul class="text-[13px]">
          <li v-for="t in me.asked" :key="t.slug"><TeamLink :team="t" size="xs" /> <span class="text-slate-500">as {{ t.role }}, waiting for an answer</span></li>
        </ul>
      </section>
      <section v-if="me.sailor || me.teams.length">
        <SectionHeading>Your calendar</SectionHeading>
        <p class="mb-1.5 text-[13px] text-slate-600">See your team's practices, events and regattas in the calendar on your phone or computer.</p>
        <AddToCalendar />
      </section>
      <PushSettings v-if="me.hubs.length && me.pushKey" />
      <NotificationSettings v-if="me.canEmail" />
      <section>
        <SectionHeading>Display</SectionHeading>
        <label class="flex items-baseline gap-2 text-[13px]">
          <input v-model="advanced" type="checkbox" class="accent-navy-700" />
          <span>
            Advanced stats
            <span class="block text-xs text-slate-500">Shows every finish on regatta pages, and more on sailors' stats pages, such as how they do by wind. Only in this browser.</span>
          </span>
        </label>
      </section>
      <section>
        <SectionHeading>Change password</SectionHeading>
        <form class="space-y-1.5" @submit.prevent="changePassword">
          <label class="block">
            <span class="field-label">Current password</span>
            <input
              v-model="passwords.current"
              type="password"
              autocomplete="current-password"
              required
              placeholder="Current password"
              class="input w-full"
            />
          </label>
          <label class="block">
            <span class="field-label">New password</span>
            <input
              v-model="passwords.next"
              type="password"
              autocomplete="new-password"
              required
              minlength="8"
              placeholder="At least 8 characters"
              class="input w-full"
            />
          </label>
          <FormErrors :errors="passwordState.error ? [passwordState.error] : []" />
          <p v-if="passwordState.done" class="text-[13px] text-slate-600">Password changed. Other devices were logged out.</p>
          <button type="submit" class="btn" :disabled="passwordState.pending">Change password</button>
        </form>
      </section>
    </template>
  </ProfileView>
</template>
