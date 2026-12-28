<script setup lang="ts">
import { TEAM_RECORD_PENALTY_TYPES } from '~~/shared/validation/constants'
import { addTeamPenalty, removeTeamPenalty } from '~/services/teamScoring'

/** Penalties on a team's record. Those on a boat in a race are part of its result, and only listed here. */
const { data, key, base, refresh, locked } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

type PenaltyType = (typeof TEAM_RECORD_PENALTY_TYPES)[number]
const penalties = computed(() => data.value.teamRacing!.penalties)
const nameOf = (id: number) => shortTeamName(data.value.standings, id)
const typeLabels: Partial<Record<PenaltyType, string>> = { Discretionary: 'Discretionary (RRS D3.3)', OTHER: 'Other' }

// PR 33(b) takes two wins off and adds two losses. RRS D3.3(a) takes off half a win or more, and gives it to nobody.
const usual = (type: PenaltyType) => (type === 'Discretionary' ? { winsOff: 0.5, lossesAdded: 0 } : { winsOff: 2, lossesAdded: 2 })
const form = reactive({ entryId: null as number | null, type: 'MRP' as PenaltyType, ...usual('MRP'), race: null as number | null, comment: '' })
watch(() => form.type, (type) => Object.assign(form, usual(type)))
/** The races it could be from. */
const races = computed(() => data.value.teamRacing!.races.filter((r) => r.result && form.entryId != null && r.entryIds.includes(form.entryId)))
watch(() => form.entryId, () => (form.race = null))

const action = useAction()
async function add() {
  if (form.entryId == null) return
  const body = { ...form, entryId: form.entryId, winsOff: Number(form.winsOff), lossesAdded: Number(form.lossesAdded), comment: form.comment.trim() || null }
  if (await action.run(() => addTeamPenalty(key.value, body))) {
    Object.assign(form, { entryId: null, comment: '', ...usual(form.type) })
    await refresh()
  }
}
async function remove(id: number) {
  if (!confirm('Remove this penalty?')) return
  if (await action.run(() => removeTeamPenalty(key.value, id))) await refresh()
}
</script>

<template>
  <div v-if="data.access.score && data.teamRacing">
    <SectionHeading>Penalties <span class="font-normal normal-case">PR 33(b): wins taken off a record and losses added</span></SectionHeading>
    <div class="relative w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Team</th>
            <th scope="col" class="px-2 py-1 text-left">For</th>
            <th scope="col" class="px-2 py-1 text-left">Type</th>
            <th scope="col" class="px-2 py-1 text-left">Penalty</th>
            <th scope="col" class="px-2 py-1"><span class="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="p in penalties" :key="p.id" class="align-top">
            <td class="px-2 py-0.5 sm:whitespace-nowrap">{{ nameOf(p.entryId) }}</td>
            <td class="px-2 py-0.5 sm:whitespace-nowrap">
              <template v-if="p.race === 'All'">Whole regatta</template>
              <NuxtLink v-else :to="{ path: `${base}/manage/team-races`, query: { race: p.race } }">Race {{ p.race }}</NuxtLink>
            </td>
            <td class="px-2 py-0.5">{{ p.type }}</td>
            <td class="px-2 py-0.5">
              {{ penaltyText(p.amount) }}<span v-if="p.comment" class="block max-w-64 text-xs text-slate-500">{{ p.comment }}</span>
            </td>
            <td class="px-2 py-0.5">
              <button
                v-if="!locked && onRecord(p)"
                type="button"
                class="px-1 text-slate-400 hover:text-red-700"
                aria-label="Remove penalty"
                :disabled="action.pending.value"
                @click="remove(p.id)"
              >
                ×
              </button>
            </td>
          </tr>
          <tr v-if="!penalties.length">
            <td colspan="5" class="px-2 py-3 text-center text-slate-500">No penalties.</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="mt-1 text-xs text-slate-500">Penalties on a boat in a race are entered with the race's result.</p>

    <form v-if="!locked" class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="add">
      <div>
        <label for="tpen-entry" class="field-label">Team</label>
        <select id="tpen-entry" v-model="form.entryId" required class="input max-w-64">
          <option :value="null" disabled>Choose…</option>
          <option v-for="e in data.entries" :key="e.id" :value="e.id">{{ e.team.schoolName }} {{ e.name }}</option>
        </select>
      </div>
      <div>
        <label for="tpen-type" class="field-label">Type</label>
        <select id="tpen-type" v-model="form.type" class="input">
          <option v-for="t in TEAM_RECORD_PENALTY_TYPES" :key="t" :value="t">{{ typeLabels[t] ?? t }}</option>
        </select>
      </div>
      <div>
        <label for="tpen-wins" class="field-label">Wins off</label>
        <input id="tpen-wins" v-model="form.winsOff" type="number" min="0" step="0.5" required class="input w-16 tabular-nums" />
      </div>
      <div>
        <label for="tpen-losses" class="field-label">Losses added</label>
        <input id="tpen-losses" v-model="form.lossesAdded" type="number" min="0" step="0.5" required class="input w-16 tabular-nums" />
      </div>
      <div>
        <label for="tpen-race" class="field-label">For</label>
        <select id="tpen-race" v-model="form.race" class="input">
          <option :value="null">Whole regatta</option>
          <option v-for="r in races" :key="r.id" :value="r.number">Race {{ r.number }}</option>
        </select>
      </div>
      <div>
        <label for="tpen-comment" class="field-label">Comment</label>
        <input id="tpen-comment" v-model="form.comment" maxlength="255" placeholder="Optional, e.g. RP late" class="input w-56 max-w-full" />
      </div>
      <button type="submit" class="btn btn-primary" :disabled="action.pending.value || form.entryId == null">Add penalty</button>
    </form>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </div>
</template>
