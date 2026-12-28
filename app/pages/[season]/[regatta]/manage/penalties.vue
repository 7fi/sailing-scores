<script setup lang="ts">
import { DIVISIONS, TEAM_PENALTY_POINTS, type Division } from '~~/shared/scoring/types'
import { pts } from '~~/shared/utils/format'
import { TEAM_PENALTY_TYPES } from '~~/shared/validation/constants'
import { addPenalty, removePenalty } from '~/services/scoring'

const { data, key, base, refresh, locked } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const divisions = computed(() => DIVISIONS.slice(0, data.value.details.divisionCount) as Division[])
const multi = computed(() => divisions.value.length > 1)
const entryById = computed(() => new Map(data.value.entries.map((e) => [e.id, e])))

const form = reactive({
  entryId: null as number | null,
  division: 'A' as Division,
  type: 'MRP' as (typeof TEAM_PENALTY_TYPES)[number],
  points: TEAM_PENALTY_POINTS,
  comment: '',
})
const action = useAction()
async function add() {
  if (form.entryId == null) return
  const body = { ...form, entryId: form.entryId, comment: form.comment.trim() || null }
  if (await action.run(() => addPenalty(key.value, body))) {
    Object.assign(form, { entryId: null, comment: '', points: TEAM_PENALTY_POINTS })
    await refresh()
  }
}
async function remove(id: number) {
  if (!confirm('Remove this penalty?')) return
  if (await action.run(() => removePenalty(key.value, id))) await refresh()
}
</script>

<template>
  <div v-if="data.access.score">
    <SectionHeading>Team penalties <span class="font-normal normal-case">PR 33(a): points added to {{ multi ? 'one division' : 'the total' }}</span></SectionHeading>
    <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Team</th>
            <th v-if="multi" scope="col" class="px-2 py-1 text-left">Div</th>
            <th scope="col" class="px-2 py-1 text-left">Type</th>
            <th scope="col" class="px-2 py-1 text-right">Points</th>
            <th scope="col" class="px-2 py-1 text-left">Comment</th>
            <th scope="col" class="px-2 py-1"><span class="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="p in data.penalties" :key="p.id">
            <td class="px-2 py-0.5 whitespace-nowrap">
              <EntryLink
                v-if="entryById.get(p.entryId)"
                :team="entryById.get(p.entryId)!.team"
                :name="entryById.get(p.entryId)!.name"
                :sailor="entryById.get(p.entryId)!.sailor"
              />
            </td>
            <td v-if="multi" class="px-2 py-0.5"><DivisionTag :division="p.division" /></td>
            <td class="px-2 py-0.5">{{ p.type }}</td>
            <td class="px-2 py-0.5 text-right tabular-nums">{{ pts(p.points) }}</td>
            <td class="max-w-64 truncate px-2 py-0.5 text-slate-600">{{ p.comment }}</td>
            <td class="px-2 py-0.5">
              <button
                v-if="!locked"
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
          <tr v-if="!data.penalties.length">
            <td :colspan="multi ? 6 : 5" class="px-2 py-3 text-center text-slate-500">No penalties.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <form v-if="!locked" class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="add">
      <div>
        <label for="pen-entry" class="field-label">Team</label>
        <select id="pen-entry" v-model="form.entryId" required class="input max-w-64">
          <option :value="null" disabled>Choose…</option>
          <option v-for="e in data.entries" :key="e.id" :value="e.id">{{ entryText(e) }}</option>
        </select>
      </div>
      <div v-if="multi">
        <label for="pen-div" class="field-label">Division</label>
        <select id="pen-div" v-model="form.division" class="input">
          <option v-for="d in divisions" :key="d" :value="d">{{ d }}</option>
        </select>
      </div>
      <div>
        <label for="pen-type" class="field-label">Type</label>
        <select id="pen-type" v-model="form.type" class="input">
          <option v-for="t in TEAM_PENALTY_TYPES" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
      <div>
        <label for="pen-points" class="field-label">Points</label>
        <input id="pen-points" v-model.number="form.points" type="number" min="0.1" step="0.1" required placeholder="20" class="input w-16 tabular-nums" />
      </div>
      <div>
        <label for="pen-comment" class="field-label">Comment</label>
        <input id="pen-comment" v-model="form.comment" maxlength="255" placeholder="Optional, e.g. RP late" class="input w-56" />
      </div>
      <button type="submit" class="btn btn-primary" :disabled="action.pending.value || form.entryId == null">Add penalty</button>
    </form>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </div>
</template>
