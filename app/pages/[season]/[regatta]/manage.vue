<script setup lang="ts">
import type { ManageRegatta } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { setRegattaFinal, useManagedRegatta } from '~/services/scoring'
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
const drafts = useRaceDrafts(key, manage, refresh)
provideManageRegatta({ data: manage, key, base, refresh, locked, drafts })
useSeoMeta({ title: () => `Manage: ${manage.value.regatta.name}` })

const access = computed(() => manage.value.access)
const singlehanded = computed(() => manage.value.details.singlehanded)
const oneDivision = computed(() => manage.value.details.divisionCount === 1)
const tabs = computed(() =>
  [
    access.value.score && { to: `${base.value}/manage`, label: 'Details' },
    access.value.score && { to: `${base.value}/manage/races`, label: 'Races' },
    access.value.score && { to: `${base.value}/manage/rotation`, label: 'Rotation' },
    access.value.score && { to: `${base.value}/manage/penalties`, label: 'Penalties' },
    // At a singlehanded regatta its scorers can name the sailors too.
    singlehanded.value && { to: `${base.value}/manage/sailors`, label: 'Sailors' },
    !singlehanded.value && access.value.rpEntryIds.length && { to: `${base.value}/manage/rp`, label: 'RP' },
  ].filter((t): t is { to: string; label: string } => !!t),
)

/** Races by their label ("B3"), which with one division is only the number. */
const shown = (label: string) => (oneDivision.value ? label.replace(/^\D/, '') : label)
const raceList = (labels: string[]) => `${labels.length === 1 ? 'race' : 'races'} ${labels.map(shown).join(', ')}`

/** Why the regatta can't be finalized yet. */
const notReady = computed(() => {
  const unsaved = Object.keys(drafts.drafts.value)
  if (unsaved.length) return `Save or discard what's typed in for ${raceList(unsaved)} first`
  return manage.value.regatta.racesCounted ? undefined : `Score a race${oneDivision.value ? '' : ' in every division'} first`
})

const status = useAction()
async function setFinal(value: boolean) {
  const question = value
    ? 'Finalize this regatta? Scores, teams, penalties and RP are locked until an admin reopens it.'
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
          {{ manage.regatta.racesCounted }} {{ manage.regatta.racesCounted === 1 ? 'race' : 'races' }} counted{{ oneDivision ? '' : ' per division' }}.
          <button
            type="button"
            class="btn-link"
            :disabled="status.pending.value || !!notReady"
            :title="notReady"
            @click="setFinal(true)"
          >
            Finalize
          </button>
        </template>
      </p>
      <FormErrors :errors="status.errors.value" />
    </div>
    <div v-if="access.score && !locked && (drafts.waiting.value.length || drafts.refused.value.length)" class="mb-2 rounded border border-amber-500 bg-amber-50 px-2 py-1 text-[13px]" role="status">
      <p v-if="drafts.waiting.value.length">
        <b class="font-semibold">Not saved yet:</b> {{ raceList(drafts.waiting.value) }}, because the site can't be reached.
        {{ drafts.waiting.value.length === 1 ? 'It stays' : 'They stay' }} on this device and will be saved once there's a connection.
        <button type="button" class="btn-link" @click="drafts.retry">Try now</button>
      </p>
      <p v-if="drafts.refused.value.length">
        <b class="font-semibold">Couldn't be saved:</b>
        <template v-for="(label, i) in drafts.refused.value" :key="label">
          {{ i ? ', ' : ' ' }}<NuxtLink :to="{ path: `${base}/manage/races`, query: { race: label } }">race {{ shown(label) }}</NuxtLink></template
        >. Open it to see why.
      </p>
    </div>
    <NuxtPage />
  </div>
</template>
