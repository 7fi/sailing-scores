<script setup lang="ts">
import type { ManageRegatta } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { missingText } from '~~/shared/utils/rpGaps'
import { fetchRpMissing, setRegattaFinal, useManagedRegatta } from '~/services/scoring'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ middleware: 'auth', validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const key = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const base = computed(() => `/${route.params.season}/${route.params.regatta}`)
const { data, error, refresh: load } = await useManagedRegatta(key)
if (error.value || !data.value) {
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: error.value ? apiErrors(error.value)[0] : 'Regatta not found',
    fatal: true,
  })
}
// A failed reload empties `data`, so the pages below use the last one that worked.
const manage = shallowRef<ManageRegatta>(data.value)
watch(data, (value) => {
  if (value) manage.value = value
})
async function refresh() {
  await load()
  return !error.value
}
const final = computed(() => manage.value.regatta.status === 'final')
const locked = computed(() => final.value || !!manage.value.techscoreUrl)
const teamRacing = computed(() => manage.value.teamRacing)
const drafts = useRaceDrafts(key, manage, refresh)
const teamDrafts = useTeamRaceDrafts(key, manage, refresh)
provideManageRegatta({ data: manage, key, base, refresh, locked, drafts, teamDrafts })
/** Unsaved results of this regatta's kind of racing. Team races go by their number, which isn't their id. */
const queue = computed(() => (teamRacing.value ? teamDrafts : drafts))
const raceName = (id: string) => (teamRacing.value ? teamDrafts.numberOf(id) : id)

// Some tabs are only for one kind of racing.
const otherTabs = teamRacing.value ? ['races', 'rotation', 'penalties'] : ['rounds', 'team-races', 'team-penalties']
if (otherTabs.some((tab) => route.path === `${base.value}/manage/${tab}`)) await navigateTo(`${base.value}/manage`, { replace: true })
useSeoMeta({ title: () => `Manage: ${manage.value.regatta.name}` })

const access = computed(() => manage.value.access)
const singlehanded = computed(() => manage.value.details.singlehanded)
const oneDivision = computed(() => manage.value.details.divisionCount === 1)
const tabs = computed(() =>
  [
    access.value.score && { to: `${base.value}/manage`, label: 'Details' },
    ...(teamRacing.value
      ? [
          access.value.score && { to: `${base.value}/manage/rounds`, label: 'Rounds' },
          access.value.score && { to: `${base.value}/manage/team-races`, label: 'Races' },
          access.value.score && { to: `${base.value}/manage/team-penalties`, label: 'Penalties' },
        ]
      : [
          access.value.score && { to: `${base.value}/manage/races`, label: 'Races' },
          access.value.score && { to: `${base.value}/manage/rotation`, label: 'Rotation' },
          access.value.score && { to: `${base.value}/manage/penalties`, label: 'Penalties' },
        ]),
    // At a singlehanded regatta its scorers can name the sailors too.
    singlehanded.value && { to: `${base.value}/manage/sailors`, label: 'Sailors' },
    !singlehanded.value && access.value.rpEntryIds.length && { to: `${base.value}/manage/rp`, label: 'RP' },
  ].filter((t): t is { to: string; label: string } => !!t),
)

/** A race's label ("B3"), which with one division is only the number. */
const shown = (label: string) => (oneDivision.value ? label.replace(/^\D/, '') : label)
const raceList = (ids: string[]) => `${ids.length === 1 ? 'race' : 'races'} ${ids.map((id) => shown(raceName(id))).join(', ')}`

/** Why the regatta can't be finalized yet. */
const notReady = computed(() => {
  const unsaved = Object.keys(queue.value.drafts.value)
  if (unsaved.length) return `Save or discard what's typed in for ${raceList(unsaved)} first`
  return manage.value.regatta.racesCounted ? undefined : `Score a race${teamRacing.value || oneDivision.value ? '' : ' in every division'} first`
})
/** What finalizing a team racing regatta now would leave undone. It's the scorer's call. */
const undone = computed(() => {
  const t = teamRacing.value
  if (!t) return []
  const unfinished = t.rounds.filter((r, i) => !r.sailOff && !r.ended && t.races.some((x) => x.round === i && !x.result))
  const nameOf = (id: number) => shortTeamName(manage.value.standings, id)
  return [
    ...unfinished.map((r) => `${r.name} has races that aren't sailed, so it may not count.`),
    ...(t.minimum.met ? [] : ['Too few races were sailed for a regatta (PR 25(a)).']),
    ...t.ties.filter((tie) => tie.need === 'sail_off' || tie.need === 'future_sail_off').map((tie) => tieText(tie, tie.entryIds.map(nameOf))),
  ]
})

/** Teams that couldn't name their sailors any more. Nothing when that can't be found out: it's no reason not to finalize. */
async function rpUndone() {
  const missing = (await fetchRpMissing(key.value).catch(() => null))?.missing ?? []
  const some = missing.slice(0, 8).map((m) => `${m.schoolName} ${m.name}: ${missingText(m, { divisions: manage.value.details.divisionCount, teamRacing: !!teamRacing.value })}`)
  if (!some.length) return []
  return [[`RP isn't complete for ${missing.length === 1 ? '1 team' : `${missing.length} teams`}. Who's missing:`, ...some, ...(missing.length > some.length ? [`and ${missing.length - some.length} more`] : [])].join('\n')]
}

const status = useAction()
async function setFinal(value: boolean) {
  const question = value
    ? ['Finalize this regatta? Scores, teams, penalties and RP are locked until an admin reopens it.', ...undone.value, ...(await rpUndone())].join('\n\n')
    : 'Reopen this regatta for changes?'
  if (!confirm(question)) return
  if (await status.run(() => setRegattaFinal(key.value, value))) await refresh()
}
</script>

<template>
  <div>
    <RegattaHeader :regatta="manage.regatta" manage />
    <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <nav class="inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Manage">
        <NuxtLink
          v-for="t in tabs"
          :key="t.to"
          :to="t.to"
          class="border-l border-slate-300 bg-surface px-2.5 py-0.5 text-slate-700 first:border-l-0 hover:bg-slate-50 hover:no-underline"
          exact-active-class="!bg-brand !text-white"
          >{{ t.label }}</NuxtLink
        >
      </nav>
      <p class="text-[13px] text-slate-600">
        <template v-if="manage.techscoreUrl">
          Scored on techscore, which this site copies. Make changes
          <a :href="manage.techscoreUrl" target="_blank" rel="noopener">there</a
          ><template v-if="access.score">; only the rotation can be set here</template>.
        </template>
        <template v-else-if="final">
          Final{{ manage.finalizedAt ? ` since ${dateRange(manage.finalizedAt.slice(0, 10), manage.finalizedAt.slice(0, 10), true)}` : '' }}:
          locked.
          <button v-if="access.admin" type="button" class="btn-link" :disabled="status.pending.value" @click="setFinal(false)">
            Reopen
          </button>
          <template v-else>An admin can reopen it.</template>
        </template>
        <template v-else-if="access.score">
          <template v-if="teamRacing">{{ manage.regatta.racesCounted }} of {{ teamRacing.races.length }} races sailed.</template>
          <template v-else>{{ manage.regatta.racesCounted }} {{ manage.regatta.racesCounted === 1 ? 'race' : 'races' }} counted{{ oneDivision ? '' : ' per division' }}.</template>{{ ' ' }}
          <button
            type="button"
            class="btn-link"
            :disabled="status.pending.value || !!notReady"
            @click="setFinal(true)"
          >
            Finalize
          </button>
          <span v-if="notReady" class="text-slate-500">{{ ' ' }}{{ notReady }}</span>
        </template>
      </p>
      <FormErrors :errors="status.errors.value" />
    </div>
    <div v-if="access.score && !locked && (queue.waiting.value.length || queue.refused.value.length)" class="mb-2 rounded border border-amber-500 bg-amber-50 px-2 py-1 text-[13px]" role="status">
      <p v-if="queue.waiting.value.length">
        <b class="font-semibold">Not saved yet:</b> {{ raceList(queue.waiting.value) }}, because the site can't be reached.
        {{ queue.waiting.value.length === 1 ? 'It stays' : 'They stay' }} on this device and will be saved once there's a connection.
        <button type="button" class="btn-link" @click="queue.retry">Try now</button>
      </p>
      <p v-if="queue.refused.value.length">
        <b class="font-semibold">Couldn't be saved:</b>
        <template v-for="(id, i) in queue.refused.value" :key="id">
          {{ i ? ', ' : ' ' }}<NuxtLink :to="{ path: `${base}/manage/${teamRacing ? 'team-races' : 'races'}`, query: { race: raceName(id) } }">race {{ shown(raceName(id)) }}</NuxtLink></template
        >. Open it to see why.
      </p>
    </div>
    <NuxtPage />
  </div>
</template>
