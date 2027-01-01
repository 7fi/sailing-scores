<script setup lang="ts">
import type { ProfileRef, TeamRef } from '~~/shared/types/api'
import type { PickItem } from '~~/shared/utils/match'
import { follow, useMyProfile } from '~/services/profiles'
import { findSailorsAndTeams } from '~/services/search'
import { usePickedRoster } from '~/services/teams'
import { otherNames } from '~~/shared/utils/teamNames'

/** Welcome, for everyone else: follow a few sailors, one after another, by name or from a team's roster. */
defineEmits<{ done: [] }>()

const me = useMe()
const { found, search } = useTypedSearch(async (text) => [await findSailorsAndTeams(text)])
const sailors = computed(() => found.value.flatMap((f) => f.sailors))
const teams = computed(() => found.value.flatMap((f) => f.teams))
const items = computed((): PickItem<string>[] => [
  ...teams.value.map((t) => ({ value: `team/${t.slug}`, label: t.schoolName, detail: 'See its sailors', keywords: t.slug, aliases: otherNames(t.slug), burgee: t.slug })),
  ...sailors.value.map((s) => ({
    value: s.slug,
    label: s.name,
    detail: me.value.following.includes(s.slug) ? 'Following' : [s.gradYear, s.team?.schoolName].filter(Boolean).join(' · '),
    burgee: s.team?.slug,
  })),
])

// Everyone they follow, with those followed before they had an account. Someone unfollowed here stays listed, so a slip is easy to undo.
const { data: mine } = useMyProfile()
const picked = ref<ProfileRef[]>([])
const people = computed(() => [...picked.value, ...(mine.value?.following ?? []).filter((p) => !picked.value.some((q) => q.slug === p.slug))])

const team = ref<TeamRef>()
const action = useAction()
async function pick(item: PickItem<string>) {
  const chosen = teams.value.find((t) => `team/${t.slug}` === item.value)
  if (chosen) {
    team.value = chosen
    // On a phone the keyboard would cover the list.
    ;(document.activeElement as HTMLElement | null)?.blur()
    return
  }
  const sailor = sailors.value.find((s) => s.slug === item.value)
  if (!sailor || me.value.following.includes(sailor.slug)) return
  if (!(await action.run(() => follow(sailor.slug)))) return
  me.value.following = [...me.value.following, sailor.slug]
  countUse('followed a sailor')
  picked.value = [sailor, ...picked.value.filter((p) => p.slug !== sailor.slug)]
}

const { data: roster, error: rosterError } = usePickedRoster(team)
const teammates = computed(() => {
  if (!team.value || roster.value?.team.slug !== team.value.slug) return null
  const all = [...roster.value.skippers, ...roster.value.crews].map((s) => s.sailor)
  const once = new Map([...all, ...roster.value.others].map((s) => [s.slug, s]))
  return [...once.values()].filter((s) => s.slug !== me.value.sailor?.slug).sort((a, b) => a.name.localeCompare(b.name))
})
</script>

<template>
  <WelcomeStep title="Who do you want to follow?" :done="!!me.following.length" @leave="$emit('done')">
    <p>Their regattas and results are then on your home page. They aren't told.</p>
    <SearchSelect :items="items" label="A sailor or a team" placeholder="A sailor or a team…" reset-on-pick @search="search" @pick="pick" />
    <FormErrors :errors="action.errors.value" />

    <section v-if="team">
      <SectionHeading>
        {{ team.schoolName }}
        <button type="button" class="btn-link ml-auto font-medium normal-case" @click="team = undefined">Close</button>
      </SectionHeading>
      <ul v-if="teammates?.length" class="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200 bg-surface">
        <li v-for="s in teammates" :key="s.slug" class="flex items-center gap-2 px-2 py-1 max-sm:py-1.5">
          <span class="min-w-0 flex-1 truncate">{{ s.name }}</span>
          <FollowButton :slug="s.slug" :name="s.name" text />
        </li>
      </ul>
      <p v-else class="text-slate-500" role="status">{{ teammates ? 'Nobody is on its roster yet.' : rosterError ? "Couldn't load its sailors." : 'Loading its sailors…' }}</p>
    </section>

    <section v-if="people.length">
      <SectionHeading>You follow {{ me.following.length }}</SectionHeading>
      <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface">
        <li v-for="p in people" :key="p.slug" class="flex items-center gap-2 px-2 py-1 max-sm:py-1.5">
          <TeamBurgee v-if="p.team" :slug="p.team.slug" size="xs" />
          <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
          <FollowButton :slug="p.slug" :name="p.name" text />
        </li>
      </ul>
    </section>
    <ResultsEmail v-if="me.canEmail && me.following.length" kind="followed_results" />
  </WelcomeStep>
</template>
