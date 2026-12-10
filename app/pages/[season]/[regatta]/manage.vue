<script setup lang="ts">
import type { ManageRegatta } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { setRegattaFinal, useManagedRegatta } from '~/services/scoring'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ middleware: 'auth', validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const key = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const base = computed(() => `/${route.params.season}/${route.params.regatta}`)
const { data, error, refresh } = await useManagedRegatta(key)
if (error.value || !data.value) {
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: error.value ? apiErrors(error.value)[0] : 'Regatta not found',
    fatal: true,
  })
}
const manage = data as Ref<ManageRegatta>
provideManageRegatta({ data: manage, key, base, refresh })
useSeoMeta({ title: () => `Manage: ${manage.value.regatta.name}` })

const access = computed(() => manage.value.access)
const final = computed(() => manage.value.regatta.status === 'final')
const tabs = computed(() =>
  [
    access.value.score && { to: `${base.value}/manage`, label: 'Details' },
    access.value.score && { to: `${base.value}/manage/races`, label: 'Races' },
    access.value.score && { to: `${base.value}/manage/rotation`, label: 'Rotation' },
    access.value.score && { to: `${base.value}/manage/penalties`, label: 'Penalties' },
    access.value.rpEntryIds.length && { to: `${base.value}/manage/rp`, label: 'RP' },
  ].filter((t): t is { to: string; label: string } => !!t),
)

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
          class="border-l border-slate-300 bg-white px-2.5 py-0.5 text-slate-700 first:border-l-0 hover:bg-slate-50 hover:no-underline"
          exact-active-class="!bg-navy-700 !text-white"
          >{{ t.label }}</NuxtLink
        >
      </nav>
      <p class="text-[13px] text-slate-600">
        <template v-if="final">
          Final{{ manage.finalizedAt ? ` since ${dateRange(manage.finalizedAt.slice(0, 10), manage.finalizedAt.slice(0, 10), true)}` : '' }}:
          locked.
          <button v-if="access.admin" type="button" class="btn-link" :disabled="status.pending.value" @click="setFinal(false)">
            Reopen
          </button>
          <template v-else>An admin can reopen it.</template>
        </template>
        <template v-else-if="access.score">
          {{ manage.regatta.racesCounted }} {{ manage.regatta.racesCounted === 1 ? 'race' : 'races' }} counted per division.
          <button
            type="button"
            class="btn-link"
            :disabled="status.pending.value || !manage.regatta.racesCounted"
            :title="manage.regatta.racesCounted ? undefined : 'Score a race in every division first'"
            @click="setFinal(true)"
          >
            Finalize
          </button>
        </template>
      </p>
      <FormErrors :errors="status.errors.value" />
    </div>
    <NuxtPage />
  </div>
</template>
