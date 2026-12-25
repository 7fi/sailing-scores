<script setup lang="ts">
import type { PublicProfile } from '~~/shared/types/api'
import { monthYear } from '~~/shared/utils/format'
import { claimSailor, follow, unfollow } from '~/services/profiles'

/**
 * A public profile: who they are, their sailing, who they follow and who follows them, and the
 * teams and regattas they look after. /profile adds the owner's private sections through slots.
 */
const props = withDefaults(defineProps<{ profile: PublicProfile; hideScoring?: boolean }>(), { hideScoring: false })
const emit = defineEmits<{ changed: [] }>()

const route = useRoute()
const me = useMe()
const loginTo = computed(() => ({ path: '/login', query: { next: route.fullPath } }))

const stats = computed(() => {
  const results = props.profile.results
  const regattas = new Set(results.map((r) => `${r.regatta.season}/${r.regatta.slug}`))
  const races = results.reduce((n, r) => n + r.races.length, 0)
  const wins = results.reduce((n, r) => n + r.races.filter((x) => x.points === 1).length, 0)
  return { regattas: regattas.size, races, wins }
})
const hasAccount = computed(() => props.profile.memberSince != null)

// ---------------------------------------------------------------- following
const followAction = useAction()
async function toggleFollow() {
  const { slug, viewer } = props.profile
  if (await followAction.run(() => (viewer.following ? unfollow(slug) : follow(slug)))) emit('changed')
}

// ---------------------------------------------------------------- linking a sailor record to your account
const claim = computed(() => {
  const p = props.profile
  if (p.kind !== 'sailor' || p.viewer.self) return null
  if (me.value.claim?.sailor.slug === p.slug) return 'pending'
  if (p.claimed) return null
  if (!me.value.user) return 'signed-out'
  return me.value.sailor || me.value.claim ? null : 'available'
})
const claimAction = useAction()
async function claimProfile() {
  if (!confirm(`Link ${props.profile.name} to your account? A manager of the team approves it.`)) return
  if (await claimAction.run(() => claimSailor(props.profile.slug))) {
    await refreshMe()
    emit('changed')
  }
}
</script>

<template>
  <div>
    <header class="mb-3 flex flex-wrap items-start gap-x-3 gap-y-2">
      <TeamBurgee v-if="profile.team" :slug="profile.team.slug" size="md" class="mt-1" />
      <div class="min-w-0 flex-1">
        <h1 class="text-xl font-bold tracking-tight">{{ profile.name }}</h1>
        <p class="text-[13px] text-slate-600">
          <NuxtLink v-if="profile.team" :to="`/teams/${profile.team.slug}`">{{ profile.team.schoolName }}</NuxtLink>
          <span v-if="profile.team && profile.gradYear"> · </span>
          <template v-if="profile.gradYear">Class of {{ profile.gradYear }}</template>
          <template v-if="profile.kind === 'sailor'">
            <span v-if="profile.team || profile.gradYear"> · </span>{{ stats.regattas }} regattas · {{ stats.races }} races ·
            {{ stats.wins }} race wins
          </template>
          <template v-if="profile.memberSince">
            <span v-if="profile.team || profile.gradYear || profile.kind === 'sailor'"> · </span>Member since
            {{ monthYear(profile.memberSince) }}
          </template>
          <template v-if="profile.admin"> · Site admin</template>
          <template v-if="profile.followerCount && !profile.followers">
            <span v-if="profile.team || profile.gradYear || profile.kind === 'sailor' || profile.memberSince"> · </span>
            {{ profile.followerCount }} {{ profile.followerCount === 1 ? 'follower' : 'followers' }}
          </template>
        </p>
        <slot name="details" />
        <p v-if="claim" class="text-[13px] text-slate-600">
          <template v-if="claim === 'pending'">Your claim on this sailor is waiting for a team manager.</template>
          <template v-else-if="claim === 'available'">
            Is this you?
            <button type="button" class="btn-link" :disabled="claimAction.pending.value" @click="claimProfile">
              Link it to your account
            </button>
          </template>
          <template v-else>Is this you? <NuxtLink :to="loginTo">Log in</NuxtLink> to link it to your account.</template>
        </p>
        <FormErrors :errors="[...claimAction.errors.value, ...followAction.errors.value]" />
      </div>
      <div class="flex items-center gap-2">
        <slot name="actions" />
        <template v-if="!profile.viewer.self">
          <button
            v-if="profile.viewer.signedIn"
            type="button"
            class="btn"
            :class="{ 'btn-primary': !profile.viewer.following }"
            :aria-pressed="profile.viewer.following"
            :disabled="followAction.pending.value"
            @click="toggleFollow"
          >
            {{ profile.viewer.following ? 'Following' : 'Follow' }}
          </button>
          <NuxtLink v-else :to="loginTo" class="btn btn-primary hover:no-underline">Follow</NuxtLink>
        </template>
      </div>
    </header>

    <slot name="top" />

    <div class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0 space-y-4">
        <SailorRacing v-if="profile.kind === 'sailor'" :slug="profile.slug" :name="profile.name" />
        <section v-if="profile.kind === 'sailor'">
          <SectionHeading>Regattas sailed</SectionHeading>
          <SailorResultsTable :results="profile.results" />
        </section>
        <slot name="main" />
        <section v-if="!hideScoring && profile.scoring.length">
          <SectionHeading>Regattas scored</SectionHeading>
          <RegattaTable :regattas="profile.scoring" show-year show-status />
        </section>
        <p
          v-if="profile.kind === 'account' && !profile.scoring.length && !profile.manages.length && !$slots.main"
          class="text-[13px] text-slate-500"
        >
          {{ profile.name }} hasn't linked a sailing record or scored a regatta yet.
        </p>
      </div>
      <aside class="min-w-0 space-y-4">
        <section v-if="profile.manages.length">
          <SectionHeading>Teams</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
            <li v-for="t in profile.manages" :key="t.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/teams/${t.slug}`" />
              <TeamLink :team="t" />
              <span class="ml-auto text-xs text-slate-500 capitalize">{{ t.role }}</span>
              <NuxtLink v-if="profile.viewer.self" :to="`/teams/${t.slug}/manage`" class="text-xs">Manage</NuxtLink>
            </li>
          </ul>
        </section>
        <section v-if="hasAccount">
          <SectionHeading>Following · {{ profile.following.length }}</SectionHeading>
          <ProfileList :people="profile.following" :empty="profile.viewer.self ? 'Follow sailors from their profiles to see their regattas on the home page.' : 'Not following anyone yet.'" />
        </section>
        <!-- Only the owner sees who follows them; everyone else sees the count in the header. -->
        <section v-if="profile.followers">
          <SectionHeading>Followers · {{ profile.followerCount }}</SectionHeading>
          <ProfileList :people="profile.followers" empty="No followers yet." />
        </section>
        <slot name="aside" />
      </aside>
    </div>
  </div>
</template>
