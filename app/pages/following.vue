<script setup lang="ts">
import type { SailorRegatta } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { keptFollowing, moreFollowedRecent, moreKeptRecent, useFollowing } from '~/services/profiles'

/**
 * What the sailors you follow are doing: racing now or this weekend, what their teams are entered
 * in, and their latest regattas race by race. Refreshes every minute while something is being scored.
 * Without an account the list is this browser's, and the page from the server only makes room for it.
 */
useSeoMeta({ title: 'Following' })

const route = useRoute()
// In development, ?today=yyyy-mm-dd shows the page as it looked on that day.
const today = computed(() => (import.meta.dev && typeof route.query.today === 'string' ? route.query.today : undefined))
const me = useMe()
const { data: account, refresh: refreshAccount } = await useFollowing(() => me.value.user?.id, today)
const { data: kept, failed, refresh: refreshKept } = await useForKept((sailors) => keptFollowing(sailors, today.value))
makeRoomForFollows()
const { sailors } = useKeptFollows()
const data = computed(() => (me.value.user ? account.value : kept.value))
const refresh = () => (me.value.user ? refreshAccount() : refreshKept())

const live = computed(() => [...(data.value?.current ?? []), ...(data.value?.unposted ?? [])].some((r) => r.regatta.status === 'in_progress'))
useLiveRefresh(refresh, live)

// The list as the page opened: someone you unfollow here stays in it, so a slip is one click to undo.
const people = ref(data.value?.people ?? [])
watch(data, (d) => {
  if (d && !people.value.length) people.value = d.people
})

const nothingOn = computed(() => {
  const [a, b] = data.value?.weeks ?? ['', '']
  return `Nobody you follow has a regatta ${a.toLowerCase()} or ${b.toLowerCase()}.`
})

// ---------------------------------------------------------------- older regattas
// Pages after the first, which comes (and refreshes) with the feed.
const older = ref<SailorRegatta[]>([])
const olderNext = ref<number | null>()
const next = computed(() => (olderNext.value === undefined ? (data.value?.recent.next ?? null) : olderNext.value))
const recent = computed(() => [...(data.value?.recent.regattas ?? []), ...older.value])
const more = useAction()
const showMore = () =>
  more.run(async () => {
    const page = me.value.user
      ? await moreFollowedRecent(next.value!, today.value)
      : await moreKeptRecent(sailors.value, next.value!, today.value)
    older.value.push(...page.regattas)
    olderNext.value = page.next
  })

async function followChanged() {
  older.value = []
  olderNext.value = undefined
  await refresh()
}

const cardKey = (r: SailorRegatta) => `${r.regatta.id}/${r.team.slug}/${r.entryName}`
</script>

<template>
  <div v-if="data || !me.user">
    <h1 class="mb-3 text-xl font-bold tracking-tight">Following</h1>

    <!-- Someone without an account may follow people the server doesn't know of: `follows` says so. -->
    <p v-if="!me.user && !people.length" class="hidden text-[13px] text-slate-500 follows:block" role="status">
      <template v-if="failed">
        Couldn't load the sailors you follow. <button type="button" class="btn-link" @click="refresh()">Try again</button>
      </template>
      <template v-else>Loading the sailors you follow…</template>
    </p>
    <div v-if="!people.length" class="max-w-xl space-y-2 text-[13px] text-slate-600" :class="{ 'follows:hidden': !me.user }">
      <p>
        Follow a sailor to see their regattas here: where they're racing this weekend, who they're sailing with, and how
        every race went. They aren't told<template v-if="!me.user">, and you don't need an account</template>.
      </p>
      <SearchBox input-id="find-sailors" />
      <p>Search for a name, or open a <NuxtLink to="/teams">team</NuxtLink> and follow people from its roster.</p>
    </div>

    <div v-else-if="data" class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0 space-y-4">
        <section>
          <SectionHeading>Racing</SectionHeading>
          <div v-if="data.current.length" class="space-y-2">
            <SailorRegattaCard v-for="r in data.current" :key="cardKey(r)" :item="r" />
          </div>
          <p v-else class="rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-[13px] text-slate-600">
            {{ data.unposted.length ? 'No sailors you follow have been posted for a regatta yet.' : nothingOn }}
          </p>
        </section>
        <section v-if="data.unposted.length">
          <SectionHeading>Their teams are entered</SectionHeading>
          <p class="mb-1 text-[13px] text-slate-500">These teams haven't posted who's sailing, so the sailors listed may not be.</p>
          <FollowedEntryList :entries="data.unposted" />
        </section>
        <section v-if="recent.length">
          <SectionHeading>Recent regattas</SectionHeading>
          <div class="grid grid-cols-1 gap-2 xl:grid-cols-2">
            <SailorRegattaCard v-for="r in recent" :key="cardKey(r)" :item="r" compact />
          </div>
          <button v-if="next != null" type="button" class="btn mt-2" :disabled="more.pending.value" @click="showMore">Show older regattas</button>
          <FormErrors :errors="more.errors.value" class="mt-1" />
        </section>
      </div>

      <aside class="min-w-0">
        <SectionHeading>
          Sailors <span class="font-normal normal-case">· {{ people.length }}</span>
          <NuxtLink to="/search" class="ml-auto font-medium normal-case">Find more</NuxtLink>
        </SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="p in people" :key="p.slug" class="row flex items-center gap-2 px-2 py-1">
            <RowLink :to="`/profile/${p.slug}`" />
            <TeamBurgee v-if="p.team" :slug="p.team.slug" size="xs" :label="p.team.schoolName" />
            <span class="min-w-0 flex-1">
              <span class="block truncate">
                <NuxtLink :to="`/profile/${p.slug}`" class="font-medium">{{ p.name }}</NuxtLink>
                <span v-if="p.gradYear" class="ml-1 text-xs text-slate-400">{{ p.gradYear }}</span>
              </span>
              <span class="block truncate text-xs text-slate-500">
                {{ p.lastSailed ? `Last sailed ${dateRange(p.lastSailed, p.lastSailed, true)}` : 'No regattas yet' }}
              </span>
            </span>
            <FollowButton :slug="p.slug" :name="p.name" text @changed="followChanged" />
          </li>
        </ul>
        <p v-if="!me.user" class="mt-1.5 text-xs text-slate-500">
          This list is kept in this browser only.
          <NuxtLink :to="{ path: '/register', query: { next: '/following' } }">Register</NuxtLink> or
          <NuxtLink :to="{ path: '/login', query: { next: '/following' } }">log in</NuxtLink> to have it on your other
          devices<template v-if="me.canEmail">, and their results by email</template>.
        </p>
      </aside>
    </div>
  </div>
</template>
