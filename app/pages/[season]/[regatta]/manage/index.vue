<script setup lang="ts">
import type { ManageOptions } from '~~/shared/types/api'
import type { RegattaInput } from '~~/shared/validation/schemas'
import {
  addEntry as addRegattaEntry,
  addScorer as addRegattaScorer,
  deleteRegatta as removeRegatta,
  removeEntry as removeRegattaEntry,
  removeScorer as removeRegattaScorer,
  updateRegatta,
  useManageOptions,
} from '~/services/scoring'

const { data, key, base, refresh } = useManageRegatta()
// People who can only edit RP have nothing on this tab.
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const { data: options } = await useManageOptions()
const me = useMe()
const final = computed(() => data.value.regatta.status === 'final')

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
const teamToAdd = ref<number | ''>('')
const teamGroups = computed(() => {
  const groups = new Map<string, ManageOptions['teams']>()
  for (const t of options.value?.teams ?? []) {
    const key = t.conference ?? 'Other'
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  return [...groups].sort((a, b) => a[0].localeCompare(b[0]))
})
async function addEntry() {
  if (teamToAdd.value === '') return
  const teamId = teamToAdd.value
  if (await entries.run(() => addRegattaEntry(key.value, teamId))) {
    teamToAdd.value = ''
    await refresh()
  }
}
async function removeEntry(entry: { id: number; name: string; team: { schoolName: string } }) {
  if (!confirm(`Remove ${entry.team.schoolName} ${entry.name}? Its finishes, penalties and RP are deleted too.`)) return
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
  <div v-if="data.access.score" class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
    <section>
      <SectionHeading>Details</SectionHeading>
      <fieldset v-if="options" :disabled="final">
        <RegattaForm
          :initial="data.details"
          :options="options"
          :format-locked="data.races.length > 0"
          :suggested-host-ids="data.details.hostTeamIds"
          submit-label="Save details"
          :pending="details.pending.value"
          :errors="details.errors.value"
          @submit="saveDetails"
        />
      </fieldset>
      <p v-if="saved && !details.errors.value.length" class="mt-1 text-[13px] text-slate-600">Saved.</p>

      <div v-if="!final" class="mt-6 border-t border-slate-200 pt-2">
        <button type="button" class="btn btn-danger" :disabled="removal.pending.value" @click="deleteRegatta">Delete regatta</button>
        <FormErrors :errors="removal.errors.value" class="mt-1" />
      </div>
    </section>

    <div class="space-y-4">
      <section>
        <SectionHeading>
          Teams <span class="font-normal normal-case">{{ data.entries.length }}</span>
        </SectionHeading>
        <ul v-if="data.entries.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
          <li v-for="e in data.entries" :key="e.id" class="flex items-center gap-2 px-2 py-0.5">
            <TeamLink :team="e.team" :suffix="e.name" />
            <button
              v-if="!final"
              type="button"
              class="ml-auto px-1 text-slate-400 hover:text-red-700"
              :aria-label="`Remove ${e.team.schoolName} ${e.name}`"
              :disabled="entries.pending.value"
              @click="removeEntry(e)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="text-[13px] text-slate-500">No teams yet.</p>
        <form v-if="!final && options" class="mt-1.5 flex gap-1.5" @submit.prevent="addEntry">
          <select v-model="teamToAdd" class="input min-w-0 flex-1" aria-label="Team to add">
            <option value="">Add a team…</option>
            <optgroup v-for="[label, teams] in teamGroups" :key="label" :label="label">
              <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.schoolName }}</option>
            </optgroup>
          </select>
          <button type="submit" class="btn" :disabled="teamToAdd === '' || entries.pending.value">Add</button>
        </form>
        <p class="mt-1 text-xs text-slate-500">Adding a team twice enters a second boat set (Huskies 2).</p>
        <FormErrors :errors="entries.errors.value" class="mt-1" />
      </section>

      <section>
        <SectionHeading>Scorers</SectionHeading>
        <ul v-if="data.scorers.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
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
