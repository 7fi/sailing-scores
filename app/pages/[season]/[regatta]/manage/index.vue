<script setup lang="ts">
import { missingText } from '~~/shared/utils/rpGaps'
import type { RegattaInput } from '~~/shared/validation/schemas'
import {
  addEntry as addRegattaEntry,
  addScorer as addRegattaScorer,
  deleteRegatta as removeRegatta,
  removeEntry as removeRegattaEntry,
  removeScorer as removeRegattaScorer,
  updateRegatta,
  useManageOptions,
  useRpMissing,
} from '~/services/scoring'

const { data, key, base, refresh, locked } = useManageRegatta()
// People who can only edit RP have nothing on this tab.
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const { data: options } = await useManageOptions()
const me = useMe()
/** Teams whose RP misses someone, while they can still fill it in. */
const { data: rp } = useRpMissing(key)
const rpMissing = computed(() => (locked.value ? [] : (rp.value?.missing ?? [])))

// ---------------------------------------------------------------- details
const details = useAction()
const saved = ref(false)
async function saveDetails(value: RegattaInput) {
  saved.value = false
  if (await details.run(() => updateRegatta(key.value, value))) {
    await refresh()
    saved.value = true
  }
}

// ---------------------------------------------------------------- entries
const entries = useAction()
const teamToAdd = ref<number | null>(null)
const teamChoices = computed(() => teamPickItems(options.value?.teams ?? [], (t) => t.id))
async function addEntry() {
  if (teamToAdd.value === null) return
  const teamId = teamToAdd.value
  if (await entries.run(() => addRegattaEntry(key.value, teamId))) {
    teamToAdd.value = null
    await refresh()
  }
}
async function removeEntry(entry: (typeof data.value.entries)[number]) {
  if (!confirm(`Remove ${entryText(entry)}? Its finishes, penalties and RP are deleted too.`)) return
  if (await entries.run(() => removeRegattaEntry(key.value, entry.id))) await refresh()
}

// ---------------------------------------------------------------- scorers
const scorers = useAction()
const scorerEmail = ref('')
async function addScorer() {
  const email = scorerEmail.value
  if (await scorers.run(() => addRegattaScorer(key.value, email))) {
    scorerEmail.value = ''
    await refresh()
  }
}
async function removeScorer(userId: string) {
  if (await scorers.run(() => removeRegattaScorer(key.value, userId))) await refresh()
}

// ---------------------------------------------------------------- delete
const removal = useAction()
async function deleteRegatta() {
  if (!confirm(`Delete ${data.value.regatta.name} with all its teams, races and RP? This can't be undone.`)) return
  if (await removal.run(() => removeRegatta(key.value))) await navigateTo('/profile')
}
</script>

<template>
  <div v-if="data.access.score" class="grid grid-cols-[minmax(0,1fr)] items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
    <section>
      <SectionHeading>Details</SectionHeading>
      <fieldset v-if="options" :disabled="locked">
        <RegattaForm
          :initial="data.details"
          :options="options"
          :format-locked="data.races.length > 0 || !!data.teamRacing?.rounds.length"
          :suggested-host-ids="data.details.hostTeamIds"
          submit-label="Save details"
          :pending="details.pending.value"
          :errors="details.errors.value"
          @submit="saveDetails"
        />
      </fieldset>
      <p v-if="saved && !details.errors.value.length" class="mt-1 text-[13px] text-slate-600">Saved.</p>

      <div v-if="!locked" class="mt-6 border-t border-slate-200 pt-2">
        <button type="button" class="btn btn-danger" :disabled="removal.pending.value" @click="deleteRegatta">Delete regatta</button>
        <FormErrors :errors="removal.errors.value" class="mt-1" />
      </div>
    </section>

    <div class="space-y-4">
      <section>
        <SectionHeading>
          {{ data.details.singlehanded ? 'Boats' : 'Teams' }} <span class="font-normal normal-case">{{ data.entries.length }}</span>
        </SectionHeading>
        <ul v-if="data.entries.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="e in data.entries" :key="e.id" class="flex items-center gap-2 px-2 py-0.5">
            <EntryLink :team="e.team" :name="e.name" :sailor="e.sailor" />
            <button
              v-if="!locked"
              type="button"
              class="ml-auto px-1 text-slate-400 hover:text-red-700"
              :aria-label="`Remove ${entryText(e)}`"
              :disabled="entries.pending.value"
              @click="removeEntry(e)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="text-[13px] text-slate-500">No teams yet.</p>
        <form v-if="!locked && options" class="mt-1.5 flex gap-1.5" @submit.prevent="addEntry">
          <SearchSelect
            v-model="teamToAdd"
            :items="teamChoices"
            label="Team to add"
            placeholder="Add a team…"
            class="min-w-0 flex-1"
          />
          <button type="submit" class="btn" :disabled="teamToAdd === null || entries.pending.value">Add</button>
        </form>
        <p v-if="!locked && data.details.singlehanded" class="mt-1 text-xs text-slate-500">
          Add a team once for each of its sailors, then say who they are on the <NuxtLink :to="`${base}/manage/sailors`">Sailors</NuxtLink> tab.
        </p>
        <p v-else-if="!locked" class="mt-1 text-xs text-slate-500">Adding a team twice enters a second boat set (Huskies 2).</p>
        <FormErrors :errors="entries.errors.value" class="mt-1" />
      </section>

      <section v-if="rpMissing.length">
        <SectionHeading>RP not complete <span class="font-normal normal-case">{{ rpMissing.length }} of {{ data.entries.length }}</span></SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-if="rpMissing.some((m) => m.nobody)" class="px-2 py-0.5">
            <span class="font-medium">Nobody yet:</span> {{ rpMissing.filter((m) => m.nobody).map((m) => `${m.schoolName} ${m.name}`).join(', ') }}
          </li>
          <li v-for="m in rpMissing.filter((m) => !m.nobody)" :key="m.entryId" class="px-2 py-0.5">
            <span class="font-medium">{{ m.schoolName }} {{ m.name }}</span> <span class="text-slate-600">{{ missingText(m, { divisions: data.details.divisionCount, teamRacing: !!data.teamRacing }) }}</span>
          </li>
        </ul>
        <p class="mt-1 text-xs text-slate-500">
          Who's missing. Each team's managers fill in their own, and it's due before protest time ends on the last day. Finalizing locks it.
        </p>
      </section>

      <section v-if="!data.techscoreUrl">
        <SectionHeading>Scorers</SectionHeading>
        <ul v-if="data.scorers.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="s in data.scorers" :key="s.userId" class="flex items-center gap-2 px-2 py-0.5">
            <span class="truncate">{{ s.name }} <span class="text-slate-500">{{ s.email }}</span></span>
            <button
              v-if="s.userId !== me.user?.id"
              type="button"
              class="ml-auto px-1 text-slate-400 hover:text-red-700"
              :aria-label="`Remove ${s.name}`"
              :disabled="scorers.pending.value"
              @click="removeScorer(s.userId)"
            >
              ×
            </button>
          </li>
        </ul>
        <form class="mt-1.5 flex gap-1.5" @submit.prevent="addScorer">
          <input v-model="scorerEmail" type="email" required placeholder="Email of an account" aria-label="Scorer email" class="input min-w-0 flex-1" />
          <button type="submit" class="btn" :disabled="scorers.pending.value">Add</button>
        </form>
        <p class="mt-1 text-xs text-slate-500">Managers of the host teams can score too, without being listed.</p>
        <FormErrors :errors="scorers.errors.value" class="mt-1" />
      </section>
    </div>
  </div>
</template>
