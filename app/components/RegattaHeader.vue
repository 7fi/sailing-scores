<script setup lang="ts">
import { championshipPath } from '~~/shared/championships/names'
import { partOf } from '~~/shared/championships/part'
import type { RegattaSummary } from '~~/shared/types/api'
import { academicYear, dateRange, seasonName } from '~~/shared/utils/format'
import { useRegattaAccess } from '~/services/scoring'
import { regattaTypeLabels } from '~/utils/labels'

/**
 * `manage`: on a manage page, so the Manage tab shows without asking the server. `updated`: when the scores last
 * changed (ISO), shown while it's being sailed.
 */
const props = defineProps<{ regatta: RegattaSummary; manage?: boolean; updated?: string | null }>()
const base = computed(() => `/${props.regatta.season}/${props.regatta.slug}`)

// Whether to offer the Manage tab. Asked from the browser only, so public pages stay cacheable.
const me = useMe()
const { data: access } = useRegattaAccess(() => props.regatta, !!me.value.user && !props.manage)
const tabs = computed(() => [
  { to: base.value, label: 'Standings', exact: true },
  { to: `${base.value}/full-scores`, label: 'Full scores', exact: true },
  // At a singlehanded regatta the standings already say who sailed.
  ...(props.regatta.singlehanded ? [] : [{ to: `${base.value}/sailors`, label: 'Sailors', exact: true }]),
  { to: `${base.value}/rotation`, label: 'Rotation', exact: true },
  { to: `${base.value}/notices`, label: 'Notice board', exact: true },
  ...(props.regatta.pages?.stats ? [{ to: `${base.value}/stats`, label: 'Stats', exact: true }] : []),
  ...(props.regatta.pages?.history ? [{ to: `${base.value}/history`, label: 'History', exact: true }] : []),
  ...(props.manage || access.value?.manage ? [{ to: `${base.value}/manage`, label: 'Manage', exact: false }] : []),
])
/** Where it says who's in the national championship this is, or leads to. */
const championship = computed(() => {
  const part = partOf(props.regatta)
  if (!part) return null
  const leadsTo = part.stage === 'conference' || part.stage === 'cup'
  return { to: championshipPath(academicYear(props.regatta.season), part.key), label: leadsTo ? 'Places at nationals' : 'Who qualified' }
})
/** Phones can't fit every tab, so bring the open one into view. */
const nav = ref<HTMLElement>()
onMounted(() => nav.value?.querySelector('[class*="!border-navy-700"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
/** Only what the page doesn't already show (team and race counts are visible in the tables). */
const details = computed(() => {
  const r = props.regatta
  return [
    regattaTypeLabels[r.type] ?? r.type,
    r.participant === 'women' && !/women/i.test(r.name) ? "Women's" : null,
    r.boatClass,
    r.scoring === 'combined' ? 'Combined divisions' : null,
    r.singlehanded ? (/single\s?-?hand/i.test(r.name) ? null : 'Singlehanded') : r.divisionCount === 1 ? 'One division' : null,
    r.scoring === 'team' && !/team rac/i.test(r.name) ? 'Team racing' : null,
  ].filter((d): d is string => !!d)
})
</script>

<template>
  <div class="mb-2">
    <div class="flex flex-wrap items-baseline gap-x-3">
      <h1 class="text-xl font-bold tracking-tight text-slate-900">{{ regatta.name }}</h1>
      <span class="text-sm">
        <StatusLabel v-if="!regatta.hidden" :status="regatta.status" />
        <!-- NuxtTime puts the reader's own time in the server's HTML before it's drawn. -->
        <span v-if="updated && regatta.status === 'in_progress'" class="text-slate-500">
          · scores updated <NuxtTime :datetime="updated" locale="en-US" weekday="short" hour="numeric" minute="2-digit" />
        </span>
      </span>
    </div>
    <p class="flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
      <NuxtLink :to="`/${regatta.season}`">{{ seasonName(regatta.season) }}</NuxtLink>
      <span aria-hidden="true">·</span>
      <span>{{ dateRange(regatta.startDate, regatta.endDate) }}</span>
      <template v-if="regatta.venue">
        <span aria-hidden="true">·</span>
        <NuxtLink :to="`/venue/${regatta.venue.slug}`">{{ regatta.venue.name }}</NuxtLink>
      </template>
      <template v-for="d in details" :key="d">
        <span aria-hidden="true">·</span>
        <span>{{ d }}</span>
      </template>
      <template v-if="regatta.hosts.length">
        <span aria-hidden="true">·</span>
        <span>Host</span>
        <TeamLink v-for="h in regatta.hosts" :key="h.slug" :team="h" size="xs" />
      </template>
      <template v-if="championship">
        <span aria-hidden="true">·</span>
        <NuxtLink :to="championship.to">{{ championship.label }}</NuxtLink>
      </template>
    </p>
    <RegattaConditions :regatta="regatta" />
    <nav ref="nav" class="mt-2 flex gap-0.5 overflow-x-auto overflow-y-hidden border-b border-slate-200 whitespace-nowrap" aria-label="Regatta pages">
      <NuxtLink
        v-for="t in tabs"
        :key="t.to"
        :to="t.to"
        class="-mb-px border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
        :exact-active-class="t.exact ? '!border-navy-700 !text-navy-900' : undefined"
        :active-class="t.exact ? undefined : '!border-navy-700 !text-navy-900'"
        >{{ t.label }}</NuxtLink
      >
    </nav>
  </div>
</template>
