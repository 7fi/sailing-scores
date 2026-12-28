<script setup lang="ts">
import { setEntrySailor, useEntrySailors } from '~/services/scoring'

/** Who each boat at a singlehanded regatta is. Every choice is saved at once, and the RP follows from it. */
const { data, key, base, refresh, locked } = useManageRegatta()
if (!data.value.details.singlehanded) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const { data: sailors, error, refresh: reload } = await useEntrySailors(key)
const me = useMe()

const entries = computed(() => sailors.value?.entries ?? [])
/** A team's roster, without those who are another of its boats. */
const choices = (entry: (typeof entries.value)[number]) => {
  const taken = new Set(entries.value.filter((e) => e.id !== entry.id).map((e) => e.sailorId))
  return (sailors.value?.rosters[entry.team.slug] ?? [])
    .filter((s) => !taken.has(s.id))
    .map((s) => ({ value: s.id, label: s.name, detail: s.gradYear ? String(s.gradYear) : undefined }))
}
const unnamed = computed(() => entries.value.filter((e) => e.sailorId == null).length)
/** Teams whose roster this user can change. */
const managed = computed(() => me.value.teams.filter((t) => entries.value.some((e) => e.team.slug === t.slug)))

const action = useAction()
async function choose(entryId: number, sailorId: number | null) {
  await action.run(() => setEntrySailor(key.value, entryId, sailorId))
  await Promise.all([reload(), refresh()])
}
</script>

<template>
  <div>
    <SectionHeading>
      Sailors <span v-if="unnamed" class="font-normal normal-case">{{ unnamed }} of {{ entries.length }} not named yet</span>
    </SectionHeading>
    <FormErrors v-if="error" :errors="apiErrors(error)" />
    <p v-else-if="!entries.length" class="text-[13px] text-slate-600">
      {{ data.access.score ? 'Add teams on the Details tab first.' : 'None of the teams you manage are in this regatta.' }}
    </p>
    <template v-else>
      <fieldset :disabled="locked || action.pending.value">
        <ul class="w-fit max-w-full divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="e in entries" :key="e.id" class="grid items-center gap-x-3 px-2 py-1 sm:grid-cols-[16rem_16rem]">
            <TeamLink :team="e.team" :suffix="e.name" plain />
            <span v-if="locked">{{ choices(e).find((s) => s.value === e.sailorId)?.label ?? 'Not named' }}</span>
            <SearchSelect
              v-else
              :key="`${e.id}:${e.sailorId}`"
              :model-value="e.sailorId"
              :items="choices(e)"
              :label="`Sailor for ${e.team.schoolName} ${e.name}`"
              clearable
              placeholder="Choose a sailor…"
              @update:model-value="choose(e.id, $event ?? null)"
            />
          </li>
        </ul>
      </fieldset>
      <FormErrors :errors="action.errors.value" class="mt-1" />
      <p v-if="!locked" class="mt-1 text-xs text-slate-500">
        Each choice is saved right away, and counts for every race. Someone missing? They have to be on their team's roster first<template
          v-for="(t, i) in managed"
          :key="t.slug"
          >{{ i ? ', ' : ': ' }}<NuxtLink :to="`/hub/${t.slug}/manage?season=${data.regatta.season}`">edit {{ t.schoolName }}'s</NuxtLink></template
        >.
      </p>
    </template>
  </div>
</template>
