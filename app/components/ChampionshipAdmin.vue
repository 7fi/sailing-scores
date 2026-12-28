<script setup lang="ts">
import { CHAMPIONSHIPS, type ChampionshipKey } from '~~/shared/championships/names'
import { personName } from '~~/shared/championships/text'
import type { ManageChampionships } from '~~/shared/types/api'
import { manageChampionships, removeChampionshipCorrection, saveChampionshipCorrection } from '~/services/championships'
import { useManageOptions } from '~/services/scoring'

/**
 * Site admins: say who's in a championship before it's here, who turned a place down, or how someone got in
 * when the page has it wrong. Gives the page the year as it is after each change.
 */
const props = defineProps<{ year: number }>()
const emit = defineEmits<{ loaded: [year: ManageChampionships] }>()

const managed = ref<ManageChampionships | null>(null)
async function load() {
  managed.value = await manageChampionships(props.year)
  emit('loaded', managed.value)
}
const { pending, errors, run } = useAction()
onMounted(() => run(load))

const { data: options } = useManageOptions()
const teams = computed(() => (options.value?.teams ?? []).map((t) => ({ value: t.id, label: t.schoolName, detail: t.conference ?? undefined, keywords: t.slug, burgee: t.slug })))

const form = reactive({ championship: 'open-team-race' as ChampionshipKey, teamId: null as number | null, sailor: null as string | null, isIn: true, note: '' })
const alone = computed(() => form.championship.endsWith('singlehanded'))
const nameOf = (key: ChampionshipKey) => CHAMPIONSHIPS.find((c) => c.key === key)!.name

async function save() {
  const saved = await run(async () => {
    await saveChampionshipCorrection({ ...form, year: props.year, teamId: alone.value ? null : form.teamId, sailor: alone.value ? form.sailor : null })
    await load()
  })
  if (saved) Object.assign(form, { teamId: null, sailor: null, note: '' })
}
const remove = (id: number) =>
  run(async () => {
    await removeChampionshipCorrection(id)
    await load()
  })
</script>

<template>
  <section class="border-t border-slate-200 pt-3">
    <SectionHeading>Put something right <span class="font-normal normal-case">only site admins see this</span></SectionHeading>
    <form class="mb-2 flex flex-wrap items-end gap-2" @submit.prevent="save">
      <div>
        <label for="correction-championship" class="field-label">Championship</label>
        <select id="correction-championship" v-model="form.championship" class="input">
          <option v-for="c in CHAMPIONSHIPS" :key="c.key" :value="c.key">{{ c.name }}</option>
        </select>
      </div>
      <div class="w-56">
        <label for="correction-who" class="field-label">{{ alone ? 'Sailor' : 'Team' }}</label>
        <SailorPicker v-if="alone" v-model="form.sailor" input-id="correction-who" />
        <SearchSelect v-else v-model="form.teamId" :items="teams" input-id="correction-who" clearable placeholder="Type a school…" />
      </div>
      <div>
        <label for="correction-in" class="field-label">Is</label>
        <select id="correction-in" v-model="form.isIn" class="input">
          <option :value="true">In</option>
          <option :value="false">Not going</option>
        </select>
      </div>
      <div class="w-56">
        <label for="correction-note" class="field-label">{{ form.isIn ? 'How they got in' : 'Why' }}</label>
        <input id="correction-note" v-model="form.note" maxlength="120" :placeholder="form.isIn ? 'At-large' : 'Turned it down'" class="input w-full" />
      </div>
      <button type="submit" class="btn btn-primary" :disabled="pending || !(alone ? form.sailor : form.teamId)">Save</button>
    </form>
    <FormErrors :errors="errors" class="mb-2" />
    <ul v-if="managed?.corrections.length" class="w-fit max-w-full divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <li v-for="c in managed.corrections" :key="c.id" class="flex flex-wrap items-baseline gap-x-2 px-2 py-1">
        <span class="font-medium">{{ personName(c) }}</span>
        <span class="text-slate-600">{{ nameOf(c.key) }} · {{ c.isIn ? 'in' : 'not going' }}<template v-if="c.note"> · {{ c.note }}</template></span>
        <button type="button" class="btn-link ml-auto" :disabled="pending" :aria-label="`Remove what's said about ${personName(c)}`" @click="remove(c.id)">Remove</button>
      </li>
    </ul>
  </section>
</template>
