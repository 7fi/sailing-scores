<script setup lang="ts">
import type { Comparison, SailorStats } from '~~/shared/types/api'
import { seasonName, seasonOrder } from '~~/shared/utils/format'
import { comparisonPreview } from '~~/shared/utils/linkPreview'
import { useComparison, useSailorStats } from '~/services/profiles'
import { useSailorRankings } from '~/services/rankings'

/**
 * Two sailors next to each other: /compare/{one}/{other}. With one of them, or none, it asks who else. Changing
 * either is another page, so going back works.
 */
definePageMeta({ key: (route) => route.path })
const route = useRoute()
const slugs = [route.params.sailors ?? []].flat().filter(Boolean)
if (slugs.length > 2) throw createError({ statusCode: 404, statusMessage: "We couldn't find that page.", fatal: true })
const [a, b] = slugs
const same = !!a && a === b
const stop = (e: { statusCode?: number } | null | undefined) => {
  if (e) throw createError({ statusCode: e.statusCode ?? 500, statusMessage: e.statusCode === 404 ? "We couldn't find that sailor." : 'Could not load the page.', fatal: true })
}

const both = a && b && !same ? await Promise.all([useComparison(a, b), useSailorRankings(a), useSailorRankings(b)]) : null
stop(both?.[0].error.value)
const found = both?.[0].data.value
// An old address of either: the same page at the new ones.
if (found && 'redirect' in found) await navigateTo(`/compare/${found.redirect.join('/')}`, { replace: true, redirectCode: 302 })
const comparison = found && 'a' in found ? (found as Comparison) : null
const rankings = both?.[1].data.value && both[2].data.value ? { a: both[1].data.value, b: both[2].data.value } : null

/** With only one, who they are. */
const one = a && !both ? await useSailorStats(a, {}) : null
stop(one?.error.value)
if (one?.data.value && 'redirect' in one.data.value) await navigateTo(`/compare/${one.data.value.redirect}`, { replace: true, redirectCode: 302 })
const alone = one?.data.value && 'sailor' in one.data.value ? (one.data.value as SailorStats).sailor : null

const people = { a: comparison?.a.sailor ?? alone, b: comparison?.b.sailor ?? null }
/** First names if that tells them apart, so that they fit in tables. */
const names = computed(() => {
  const [x, y] = [people.a?.name ?? '', people.b?.name ?? '']
  const first = (name: string) => name.split(' ')[0]!
  return first(x) === first(y) ? { a: x, b: y } : { a: first(x), b: first(y) }
})
const pick = (who: 'a' | 'b', slug: string) => {
  const next = { a: people.a?.slug, b: people.b?.slug, [who]: slug }
  return navigateTo(`/compare/${[next.a, next.b].filter(Boolean).join('/')}`)
}

useSeoMeta({ title: comparison ? `${people.a!.name} and ${people.b!.name}` : 'Compare sailors' })
useLinkPreview(() => comparison && comparisonPreview(comparison))

const together = computed(() => comparison?.together ?? [])
const togetherText = computed(() =>
  together.value.map((t) => {
    const how = t.kind === 'team' ? `winning ${percent(t.tally.share)}` : `beating ${percent(t.tally.share)} of the boats`
    const [first, last] = [t.seasons.toSorted((x, y) => seasonOrder(x) - seasonOrder(y))[0]!, t.seasons.toSorted((x, y) => seasonOrder(y) - seasonOrder(x))[0]!]
    return `${racesText(t.tally.races)} of ${racingKinds[t.kind].toLowerCase()} (${first === last ? seasonName(first) : `${seasonName(first)} to ${seasonName(last)}`}), ${how}`
  }),
)
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">Compare sailors</h1>
    <div class="mb-4 grid max-w-2xl gap-x-6 gap-y-3 sm:grid-cols-2">
      <div v-for="who in ['a', 'b'] as const" :key="who">
        <SailorSearch :input-id="`compare-${who}`" :label="who === 'a' ? 'Sailor' : 'Compared with'" :sailor="people[who]" :not="people[who === 'a' ? 'b' : 'a']?.slug" @pick="pick(who, $event)" />
        <p v-if="people[who]" class="mt-1 flex items-center gap-1.5 text-[13px] text-slate-600">
          <span class="size-2 shrink-0 rounded-full" :style="{ background: compareColors[who] }" />
          <NuxtLink :to="`/profile/${people[who]!.slug}`" class="font-medium">Profile</NuxtLink>
          <TeamLink v-if="people[who]!.team" :team="people[who]!.team!" size="xs" />
          <span v-if="people[who]!.gradYear" class="shrink-0">’{{ String(people[who]!.gradYear).slice(2) }}</span>
        </p>
      </div>
    </div>

    <p v-if="same" class="text-[13px] text-slate-600">That's the same sailor twice. Pick someone else to compare them with.</p>
    <p v-else-if="!comparison" class="text-[13px] text-slate-600">
      {{ people.a ? `Pick a sailor to compare ${people.a.name} with.` : 'Pick two sailors to see how they did against each other, and side by side.' }}
    </p>
    <div v-else class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
      <div class="min-w-0 space-y-4">
        <section>
          <SectionHeading>Against each other</SectionHeading>
          <div v-if="comparison.records.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface">
            <CompareRecord v-for="r in comparison.records" :key="r.kind" :record="r" :names="names" />
          </div>
          <p v-else class="text-[13px] text-slate-600">They've never raced each other.</p>
          <p v-if="together.length" class="mt-1.5 text-[13px] text-slate-600">They've sailed together: {{ togetherText.join('; ') }}.</p>
          <p v-if="comparison.sameSide" class="mt-1.5 text-[13px] text-slate-600">
            They've been on the same side in {{ comparison.sameSide }} team {{ comparison.sameSide === 1 ? 'race' : 'races' }}, in different boats.
          </p>
        </section>
        <CompareRatings v-if="rankings" :names="names" :rankings="rankings" />
        <CompareMeetings v-if="comparison.meetings.length" :meetings="comparison.meetings" :names="names" />
      </div>
      <CompareStats class="min-w-0" :a="comparison.a" :b="comparison.b" :names="names" />
    </div>
  </div>
</template>
