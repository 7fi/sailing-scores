<script setup lang="ts">
import type { ManageTeamRace } from '~~/shared/types/api'
import { blankTeamRace, placesOf, teamRaceForm, teamRaceInput, type TeamRaceForm } from '~~/shared/utils/teamRaceForm'
import { validateTeamRace } from '~~/shared/validation/teamRace'
import { clearTeamRace } from '~/services/teamScoring'

/** Results of a team racing regatta, race by race. See TeamRaceEditor for entering one. */
const { data, key, base, refresh, locked, teamDrafts: drafts } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const racing = computed(() => data.value.teamRacing!)
const races = computed(() => racing.value.races)
const rounds = computed(() =>
  racing.value.rounds.map((round, i) => ({ round, races: races.value.filter((r) => r.round === i) })).filter((r) => r.races.length),
)
const names = (race: Pick<ManageTeamRace, 'entryIds'>) => race.entryIds.map((id) => shortTeamName(data.value.standings, id))
const draftOf = (race: ManageTeamRace) => (locked.value ? undefined : drafts.drafts.value[String(race.id)])
const isOpen = (race: ManageTeamRace) => !race.result && !draftOf(race)?.waiting && !racing.value.rounds[race.round]!.ended

// The race being edited lives in the URL (?race=12). Without one, or with one that's gone, it's the next to sail.
const route = useRoute()
const selected = computed<ManageTeamRace | undefined>(
  () => races.value.find((r) => String(r.number) === route.query.race) ?? races.value.find(isOpen) ?? races.value.at(-1),
)
const select = (race: ManageTeamRace | undefined) => navigateTo({ query: { ...route.query, race: race ? String(race.number) : undefined } }, { replace: true })
/** After saving: the next race still to sail, or one that was skipped. */
const next = (after: ManageTeamRace) => races.value.find((r) => r.number > after.number && isOpen(r)) ?? races.value.find((r) => r.id !== after.id && isOpen(r))

const form = ref<TeamRaceForm>(blankTeamRace())
const draft = computed(() => selected.value && draftOf(selected.value))
const changedSince = computed(() => !!draft.value && draft.value.base !== drafts.saved(draft.value.value))
const submitted = ref(false)
/** The race in `form`. */
let loaded: ManageTeamRace | undefined
function load() {
  if (loaded?.id !== selected.value?.id) submitted.value = false
  loaded = selected.value
  form.value = draft.value?.value.form ?? teamRaceForm(selected.value?.entered ?? null)
}
watch([() => selected.value?.id, data, drafts.ready], load, { immediate: true })
watch(form, (value) => {
  if (loaded && !locked.value && drafts.ready.value) drafts.keep(loaded, value)
})
function discard() {
  if (selected.value) drafts.discard(selected.value.id)
  load()
}

const input = computed(() => teamRaceInput(form.value))
/** What stops it from being saved. A missing note waits until Save. */
const problems = computed(() => {
  if (!input.value) return []
  return validateTeamRace(input.value).filter((e) => submitted.value || !e.includes('note'))
})

const saving = ref(false)
async function save() {
  submitted.value = true
  const race = selected.value
  if (!race || !input.value || problems.value.length || saving.value) return
  saving.value = true
  const result = await drafts.save(race, form.value)
  saving.value = false
  // Saved, or waiting for a connection: on to the next race, unless the user has gone to another already.
  if (result !== 'refused' && selected.value?.id === race.id) await select(next(race) ?? race)
}

const removal = useAction()
async function clear() {
  const race = selected.value!
  if (!confirm(`Clear the result of race ${race.number}? Who sailed it is deleted too.`)) return
  if (await removal.run(() => clearTeamRace(key.value, race.id))) {
    drafts.discard(race.id)
    await refresh()
    await select(races.value.find((r) => r.id === race.id))
  }
}

/** The same races for the phone's list. */
const raceOptions = computed(() => races.value.map((r) => ({ value: String(r.number), label: `${buttonTitle(r)}${r.result && !draftOf(r) ? ', sailed' : ''}` })))
const selectedNumber = computed({
  get: () => String(selected.value?.number ?? ''),
  set: (number) => void select(races.value.find((r) => String(r.number) === number)),
})
const showStandings = ref(false)

const buttonTitle = (race: ManageTeamRace) => `Race ${race.number}: ${names(race).join(' and ')}${draftOf(race) ? ', not saved yet' : ''}`
const sailed = computed(() => races.value.filter((r) => r.result))
const showSailOff = () => select(races.value.find((r) => racing.value.rounds[r.round]!.sailOff && isOpen(r)))
</script>

<template>
  <div v-if="data.access.score && racing">
    <p v-if="!races.length" class="text-[13px] text-slate-600">
      <template v-if="locked">No races sailed yet.</template>
      <template v-else>Add races on the <NuxtLink :to="`${base}/manage/rounds`">Rounds</NuxtLink> tab first.</template>
    </p>
    <div v-else class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
      <div class="min-w-0">
        <SectionHeading class="max-sm:hidden">Races</SectionHeading>
        <RaceStepper v-model="selectedNumber" :races="raceOptions" class="sm:hidden" />
        <div class="w-fit max-w-full rounded max-sm:hidden border border-slate-200 bg-surface">
          <div v-for="r in rounds" :key="r.round.id" class="flex border-t border-slate-100 first:border-t-0">
            <span class="w-20 shrink-0 truncate bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-500 sm:w-28" :title="r.round.name">{{ r.round.name }}</span>
            <div class="flex flex-wrap">
              <button
                v-for="race in r.races"
                :key="race.id"
                type="button"
                class="relative w-9 py-1 text-center text-[13px] tabular-nums hover:bg-navy-50"
                :class="race.id === selected?.id ? '!bg-brand font-semibold text-white' : race.result ? 'font-medium text-slate-900' : 'text-slate-400'"
                :aria-pressed="race.id === selected?.id"
                :title="buttonTitle(race)"
                @click="select(race)"
              >
                {{ race.number }}
                <span v-if="draftOf(race)" class="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                <span v-if="draftOf(race)" class="sr-only">not saved yet</span>
              </button>
            </div>
          </div>
        </div>
        <p v-if="!locked" class="mt-1 text-xs text-slate-500 max-sm:hidden">Grey races haven't been sailed. A dot marks results that aren't saved yet.</p>

        <form v-if="selected" class="mt-3" @submit.prevent="save">
          <SectionHeading>
            Race {{ selected.number }}
            <span class="font-normal normal-case">
              {{ racing.rounds[selected.round]!.name }}<template v-if="selected.flight"> · flight {{ selected.flight }}</template>
            </span>
          </SectionHeading>
          <TeamRaceEditor v-model="form" :race="selected" :standings="data.standings" :disabled="locked" />
          <FormErrors :errors="[...problems, ...(draft?.errors ?? []), ...removal.errors.value]" class="mt-1" />
          <p v-if="changedSince && !draft?.errors" class="mt-1 text-[13px] text-amber-800">
            Someone else saved race {{ selected.number }} after you started on it. Saving replaces what they entered.
          </p>
          <div v-if="!locked" class="mt-2 flex flex-wrap items-center gap-2">
            <button type="submit" class="btn btn-primary max-sm:hidden" :disabled="saving || !input || !!problems.length">
              {{ saving ? 'Saving…' : `Save race ${selected.number}` }}
            </button>
            <button v-if="selected.result" type="button" class="btn btn-danger max-sm:h-11" :disabled="saving || removal.pending.value" @click="clear">Clear result</button>
          </div>
          <p v-if="draft && !saving" class="mt-1 text-xs text-slate-500">
            Not saved yet. This result is kept on this device until you save it or
            <button type="button" class="btn-link" @click="discard">discard it</button>.
          </p>
          <div v-if="!locked" class="sticky bottom-0 z-10 -mx-3 mt-2 flex gap-1.5 border-t border-slate-200 bg-page px-3 py-1.5 sm:hidden">
            <button type="submit" class="btn btn-primary h-12 flex-1 justify-center text-base" :disabled="saving || !input || !!problems.length">
              {{ saving ? 'Saving…' : `Save race ${selected.number}` }}
            </button>
            <button type="button" class="btn h-12 px-3 text-sm" @click="showStandings = true">Standings</button>
          </div>
        </form>

        <section v-if="!locked && drafts.lost.value.length" class="mt-3">
          <SectionHeading>Results for races that were deleted</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px]">
            <li v-for="d in drafts.lost.value" :key="d.id" class="px-2 py-1">
              Race {{ d.number }}: {{ names(d)[0] || 'team 1' }} {{ placesOf(d.form, 0).join('-') || '–' }}, {{ names(d)[1] || 'team 2' }}
              {{ placesOf(d.form, 1).join('-') || '–' }}
              <button type="button" class="btn-link ml-1" @click="drafts.discard(d.id)">Discard</button>
            </li>
          </ul>
        </section>

        <TeamRaceTies class="mt-4" @added="showSailOff" />
      </div>

      <section v-if="sailed.length" class="min-w-0">
        <SectionHeading>Standings</SectionHeading>
        <TeamRaceStandings :standings="data.standings" :racing="racing" compact />
        <TeamRacePlaces v-if="!locked" class="mt-3" />
      </section>
      <AppDialog v-model="showStandings" title="Standings">
        <TeamRaceStandings :standings="data.standings" :racing="racing" compact plain />
      </AppDialog>
      <section v-if="sailed.length" class="min-w-0 lg:col-span-2">
        <SectionHeading>Results</SectionHeading>
        <TeamRaceList :races="sailed" :standings="data.standings" :rounds="racing.rounds" />
      </section>
    </div>
  </div>
</template>
