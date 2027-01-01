<script setup lang="ts">
import { logOut as endSession } from '~/services/auth'
import { useAccountOverview, useMyProfile, useProfile, withdrawClaim } from '~/services/profiles'

/**
 * The signed-in user's profile: their results as on their public profile, plus what only they see:
 * their email, who they follow, regattas to score and sailor claims to review. What can be changed about the account is in the settings.
 */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Your profile' })

const me = useMe()
const route = useRoute()
// The season of "Regattas you score" lives in the URL (?season=f24); without one the server picks the latest.
const season = computed(() => (typeof route.query.season === 'string' ? route.query.season : undefined))
const [{ data: mine }, { data: overview }] = await Promise.all([
  useMyProfile(),
  useAccountOverview(season),
])
const { data: pub, refresh: refreshPublic } = await useProfile(() => mine.value?.slug ?? '')
const profile = computed(() => (pub.value && 'profile' in pub.value ? pub.value.profile : null))

// Emails from before there was a settings page link here. Only the browser sees what follows the #.
onMounted(() => route.hash === '#notifications' && navigateTo('/settings#notifications', { replace: true }))

async function logOut() {
  await endSession()
  await refreshMe()
  await navigateTo('/')
}

// ---------------------------------------------------------------- claims
const claimAction = useAction()
async function withdraw() {
  if (await claimAction.run(withdrawClaim)) await refreshMe()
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
      <NuxtLink to="/settings" class="btn hover:no-underline">Settings</NuxtLink>
      <button type="button" class="btn" @click="logOut">Log out</button>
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
    </template>
  </ProfileView>
</template>
