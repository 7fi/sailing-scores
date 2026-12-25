<script setup lang="ts">
import type { MergePreview } from '~~/shared/types/api'
import { mergeSailors, previewMerge, undoMerge, useSailorMerges } from '~/services/admin'

/**
 * Sailors with more than one techscore profile, from a transfer or a duplicate account, made into one.
 * Any two can be compared and merged (?keep=slug&merge=slug); likely ones are suggested below.
 */
definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Sailors · Admin' })

const route = useRoute()
const param = (name: string) => (typeof route.query[name] === 'string' ? (route.query[name] as string) : null)
const go = (query: Record<string, string | null>) =>
  navigateTo({ query: Object.fromEntries(Object.entries({ ...route.query, ...query }).filter(([, v]) => v)) }, { replace: true })
const keep = computed({ get: () => param('keep'), set: (slug) => go({ keep: slug }) })
const merge = computed({ get: () => param('merge'), set: (slug) => go({ merge: slug }) })
const swap = () => go({ keep: merge.value, merge: keep.value })

const { data: merges, refresh: refreshMerges } = await useSailorMerges()
const view = computed(() => (param('view') === 'merged' ? 'merged' : 'possible'))
const duplicates = ref<{ refresh: () => Promise<void> } | null>(null)

// ---------------------------------------------------------------- the two chosen
const preview = ref<MergePreview | null>(null)
const loading = useAction()
const top = ref<HTMLElement>()
async function load() {
  const [k, m] = [keep.value, merge.value]
  preview.value = null
  loading.errors.value = []
  if (!k || !m) return
  let found: MergePreview | undefined
  await loading.run(async () => (found = await previewMerge(k, m)))
  if (keep.value === k && merge.value === m) preview.value = found ?? null
}
onMounted(load)
watch([keep, merge], async () => {
  if (keep.value && merge.value) {
    done.value = null
    top.value?.scrollIntoView({ block: 'nearest' })
  }
  await load()
})

const action = useAction()
/** What was just merged; `undo` when it was one pair. */
const done = ref<{ text: string; slug?: string; undo?: number } | null>(null)
async function mergeChosen() {
  const p = preview.value
  if (!p) return
  const ok = await action.run(async () => {
    const { failed } = await mergeSailors([{ keep: p.keep.id, merge: p.merge.id }])
    if (failed[0]) throw { data: { message: failed[0].error } }
  })
  if (!ok) return
  await go({ keep: null, merge: null })
  done.value = { text: `Merged ${p.merge.slug} into ${p.keep.slug}.`, slug: p.keep.slug, undo: p.merge.id }
  await Promise.all([refreshMerges(), duplicates.value?.refresh()])
}
async function undoLast(id: number) {
  if (!(await action.run(() => undoMerge(id)))) return
  done.value = { text: 'Undone.' }
  await Promise.all([refreshMerges(), duplicates.value?.refresh()])
}
async function onMerged(count: number) {
  done.value = { text: `Merged ${count} ${count === 1 ? 'profile' : 'profiles'}. Undo any of them under Merged.` }
  await refreshMerges()
}
</script>

<template>
  <div>
    <AdminTabs />
    <section ref="top" class="mb-4 scroll-mt-4">
      <SectionHeading>Merge two profiles</SectionHeading>
      <div class="flex flex-wrap items-end gap-2">
        <div class="w-full sm:w-72">
          <label for="merge-keep" class="field-label">Keep</label>
          <SailorPicker v-model="keep" input-id="merge-keep" />
        </div>
        <button type="button" class="btn" :disabled="!keep && !merge" aria-label="Swap which one is kept" @click="swap">⇄</button>
        <div class="w-full sm:w-72">
          <label for="merge-other" class="field-label">Merge into it</label>
          <SailorPicker v-model="merge" input-id="merge-other" />
        </div>
      </div>
      <FormErrors :errors="loading.errors.value" class="mt-2" />

      <div v-if="preview" class="mt-2 w-fit max-w-full rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <div class="relative overflow-x-auto">
          <table class="min-w-full">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1"><span class="sr-only">Role</span></th>
                <th scope="col" class="px-2 py-1 text-left">Sailor</th>
                <th scope="col" class="px-2 py-1 text-left">Team</th>
                <th scope="col" class="px-2 py-1 text-left">Raced</th>
                <th scope="col" class="px-2 py-1 text-right">Regattas</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="[role, r] in [['Keep', preview.keep], ['Merge', preview.merge]] as const" :key="role">
                <th scope="row" class="px-2 py-1 text-left font-normal text-slate-500">{{ role }}</th>
                <td class="px-2 py-1 whitespace-nowrap">
                  <NuxtLink :to="`/profile/${r.slug}`" target="_blank" class="font-medium">{{ r.name }}</NuxtLink>
                  <span class="ml-1 text-xs text-slate-400">{{ r.gradYear ?? 'no class year' }}</span>
                  <span v-if="r.claimed" class="ml-1 text-xs text-slate-500">has account</span>
                </td>
                <td class="px-2 py-1 whitespace-nowrap">
                  <TeamLink v-if="r.team" :team="r.team" size="xs" />
                  <span v-else class="text-slate-400">–</span>
                </td>
                <td class="px-2 py-1 whitespace-nowrap text-slate-600">{{ careerSpan(r) }}</td>
                <td class="px-2 py-1 text-right tabular-nums">{{ r.regattaCount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="border-t border-slate-200 px-2 py-1.5">
          <template v-if="!preview.problems.length">
            <p>
              Becomes <span class="font-medium">{{ preview.result.name }}</span
              ><template v-if="preview.result.gradYear">, class of {{ preview.result.gradYear }}</template
              >, at /profile/{{ preview.keep.slug }}.
            </p>
            <p class="text-slate-600">
              /profile/{{ preview.merge.slug }} leads there. Results, rosters, followers and any linked account move over, and
              new techscore results under either profile show there too.
            </p>
            <p v-for="w in preview.warnings" :key="w" class="font-medium text-amber-800">{{ w }}</p>
          </template>
          <p v-for="p in preview.problems" :key="p" class="text-red-700">{{ p }}</p>
          <FormErrors :errors="action.errors.value" class="mt-1" />
          <div class="mt-1.5 flex gap-1.5">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="!!preview.problems.length || action.pending.value"
              @click="mergeChosen"
            >
              Merge
            </button>
            <button type="button" class="btn" @click="go({ keep: null, merge: null })">Cancel</button>
          </div>
        </div>
      </div>
      <p v-if="done" class="mt-2 text-[13px] text-slate-700" role="status">
        {{ done.text }}
        <NuxtLink v-if="done.slug" :to="`/profile/${done.slug}`">View profile</NuxtLink>
        <template v-if="done.undo">
          · <button type="button" class="btn-link" :disabled="action.pending.value" @click="undoLast(done.undo)">Undo</button>
        </template>
      </p>
      <FormErrors v-if="!preview" :errors="action.errors.value" class="mt-1" />
    </section>

    <SectionHeading>
      <button type="button" class="uppercase" :class="view === 'possible' ? 'text-slate-900' : 'hover:underline'" :aria-pressed="view === 'possible'" @click="go({ view: null })">
        Possible duplicates
      </button>
      <span aria-hidden="true">·</span>
      <button type="button" class="uppercase" :class="view === 'merged' ? 'text-slate-900' : 'hover:underline'" :aria-pressed="view === 'merged'" @click="go({ view: 'merged' })">
        Merged {{ merges?.length || '' }}
      </button>
    </SectionHeading>
    <DuplicateSailors v-if="view === 'possible'" ref="duplicates" @merged="onMerged" />
    <MergedSailors v-else :merges="merges ?? []" @undone="refreshMerges" />
  </div>
</template>
