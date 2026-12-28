<script setup lang="ts">
import type { HubPair, HubPairSailor } from '~~/shared/types/hub'
import { useHubPairs } from '~/services/hub'

/** Which skipper and crew do best together, for the team's managers. ?sailor= shows one person's partners. */
const { data: hub, team } = useHub()
if (!hub.value.manager) throw createError({ statusCode: 403, statusMessage: "Only the team's managers can compare pairs.", fatal: true })
useSeoMeta({ title: () => `Pairs · ${hub.value.team.schoolName}` })

const route = useRoute()
const { data, error } = await useHubPairs(team)
if (error.value) throw createError({ statusCode: error.value.statusCode ?? 500, statusMessage: 'Could not load the page.', fatal: true })
const pairs = computed(() => data.value?.pairs ?? [])
/** Without someone picked, only pairs that could race tomorrow. */
const current = computed(() => pairs.value.filter((p) => p.skipper.onTeam && p.crew.onTeam))

const sailors = computed(() => {
  const all = new Map<string, HubPairSailor>(pairs.value.flatMap((p) => [p.skipper, p.crew]).map((s) => [s.slug, s]))
  return [...all.values()].filter((s) => s.onTeam).sort((a, b) => a.name.localeCompare(b.name))
})
const items = computed(() => sailors.value.map((s) => ({ value: s.slug, label: s.name, detail: s.gradYear ? String(s.gradYear) : undefined })))
const picked = computed({
  get: () => (typeof route.query.sailor === 'string' ? route.query.sailor : null),
  set: (sailor) => void navigateTo({ query: { ...route.query, sailor: sailor ?? undefined } }),
})
const sailor = computed(() => sailors.value.find((s) => s.slug === picked.value))

/** Their pairs as skipper and as crew, whichever they've done more first, each with who's on the team now apart. */
const sections = computed(() => {
  if (!sailor.value) return []
  const races = (list: HubPair[]) => list.reduce((n, p) => n + p.races, 0)
  return (['skipper', 'crew'] as const)
    .map((seat) => ({ seat, pairs: pairs.value.filter((p) => p[seat].slug === sailor.value!.slug) }))
    .filter((s) => s.pairs.length)
    .sort((a, b) => races(b.pairs) - races(a.pairs))
    .flatMap(({ seat, pairs: list }) => {
      const other = seat === 'skipper' ? 'crew' : 'skipper'
      return [
        { key: seat, seat, title: `As ${seat}`, pairs: list.filter((p) => p[other].onTeam) },
        { key: `${seat} left`, seat, title: `As ${seat}, with people who aren't on the team now`, pairs: list.filter((p) => !p[other].onTeam) },
      ]
    })
    .filter((s) => s.pairs.length)
})
</script>

<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <div class="w-60"><SearchSelect v-model="picked" :items="items" label="A sailor's partners" placeholder="Everyone, or type a name…" clearable /></div>
      <NuxtLink v-if="sailor" :to="`/profile/${sailor.slug}`" class="text-[13px]">Profile</NuxtLink>
      <NuxtLink v-if="sailor" :to="`/profile/${sailor.slug}/stats`" class="text-[13px]">Stats</NuxtLink>
    </div>
    <p class="mb-3 max-w-3xl text-[13px] text-slate-600">
      “Together”<span class="sm:hidden"> (+/−)</span> is how many more boats in 100 a pair beats than you'd expect from how each of them sails with other people, allowing for the strength of the fleets. It stays near zero
      until there are enough races to be sure, and pairs hardly ever differ by more than about 2. So who's in the boat matters much more than who suits whom.
    </p>

    <p v-if="picked && !sailor" class="text-[13px] text-slate-600">
      They haven't raced or practiced in a pair, or they aren't on the team now. <NuxtLink :to="{ query: {} }">Show everyone</NuxtLink>
    </p>
    <template v-else-if="sailor">
      <section v-for="s in sections" :key="s.key" class="mb-4">
        <SectionHeading>{{ s.title }}</SectionHeading>
        <HubPairTable :pairs="s.pairs" :of="s.seat" />
      </section>
    </template>
    <HubPairTable v-else :pairs="current" />

    <dl v-if="pairs.length" class="mt-2 grid max-w-3xl grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-slate-500">
      <dt class="font-medium">Expected</dt>
      <dd>The share of the boats they'd likely beat now in the fleets you usually race, going by all their races, together and apart. Four times out of five it's within the ±.</dd>
      <dt class="font-medium">Beat</dt>
      <dd>The share of the boats they did beat. It isn't fair to pairs who were sent to harder regattas.</dd>
      <dt class="font-medium">With others</dt>
      <dd>The same for the skipper with other crews, and the crew with other skippers.</dd>
      <dt class="font-medium">Races</dt>
      <dd>Fleet racing in the last five school years, without keelboats. Team racing isn't in here.</dd>
    </dl>
  </div>
</template>
