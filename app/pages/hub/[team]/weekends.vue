<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { addDays } from '~~/shared/utils/weekend'
import { saveWeekends, useWeekends } from '~/services/hub'

/** Which coming weekends someone can't make: the user's own, or with `?person=` a sailor's, for a manager. */
const { data: hub, team, base, onUpdate } = useHub()
const route = useRoute()
const me = useMe()
const person = computed(() => (typeof route.query.person === 'string' ? route.query.person : undefined))
const { data, error, refresh } = await useWeekends(team, person)
if (error.value || !data.value) {
  throw createError({ statusCode: error.value?.statusCode ?? 404, statusMessage: error.value?.statusCode === 403 ? 'Only the managers can see that.' : 'Sailor not found', fatal: true })
}
const own = computed(() => hub.value.people.find((p) => p.key === data.value?.person.key)?.userId === me.value.user?.id)
const title = computed(() => (own.value ? "Weekends you can't make" : `Weekends ${data.value?.person.name} can't make`))
useSeoMeta({ title: () => `${title.value} · ${hub.value.team.schoolName}` })

// ---------------------------------------------------------------- the answers being given
interface Answer {
  cant: boolean
  reason: string
}
const form = ref<Record<string, Answer>>({})
const weekends = computed(() => data.value?.weekends ?? [])
const load = () => (form.value = Object.fromEntries(weekends.value.map((w) => [w.saturday, { cant: w.answer?.free === false, reason: w.answer?.reason ?? '' }])))
load()
/** What saving would send. A weekend nobody has answered yet counts as free unless it's ticked. */
const changes = computed(() =>
  weekends.value.flatMap(({ saturday, answer }) => {
    const { cant, reason } = form.value[saturday] ?? { cant: false, reason: '' }
    const said = cant ? reason.trim() || null : null
    return answer && answer.free === !cant && answer.reason === said ? [] : [{ saturday, free: !cant, reason: said, was: answer?.free ?? null }]
  }),
)
const touched = computed(() => changes.value.some((c) => c.was !== null || !c.free))
const saved = ref(false)
watch([form, person], () => (saved.value = false), { deep: true })
watch(data, () => touched.value || load())
watch(person, load)
onUpdate((e) => {
  if ((e.type === 'weekends' || e.type === 'events' || e.type === 'ready') && !touched.value && !action.pending.value) refresh()
})

const action = useAction()
async function save() {
  if (await action.run(() => saveWeekends(team.value, person.value, { weekends: changes.value }))) {
    await refresh()
    load()
    await nextTick()
    saved.value = true
  } else await refresh()
}
const unanswered = computed(() => weekends.value.filter((w) => !w.answer).length)
</script>

<template>
  <div class="max-w-2xl">
    <h2 class="text-lg font-bold tracking-tight">{{ title }}</h2>
    <p class="mb-2 text-[13px] text-slate-600">
      Tick the ones {{ own ? "you" : 'they' }} can't sail, and save. The rest count as free.
      The team's coaches, captains and managers see this and the reasons. {{ own ? 'Your teammates' : 'Teammates' }} don't.
    </p>
    <p v-if="!weekends.length" class="text-[13px] text-slate-500">The team has no regattas coming up.</p>
    <form v-else @submit.prevent="save">
      <ul class="divide-y divide-slate-200 rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <li v-for="w in weekends" :key="w.saturday" class="px-2 py-1.5">
          <label class="flex gap-2">
            <input v-model="form[w.saturday]!.cant" type="checkbox" class="mt-1" />
            <span class="min-w-0">
              <span class="font-medium tabular-nums">{{ dateRange(w.saturday, addDays(w.saturday, 1)) }}</span>
              <span v-if="form[w.saturday]!.cant" class="ml-2 font-medium text-amber-800">can't come</span>
              <span v-else-if="!w.answer" class="ml-2 text-slate-500">no answer yet</span>
              <span class="block text-xs text-slate-500">{{ w.regattas.map((r) => r.title).join(', ') }}</span>
            </span>
          </label>
          <input v-if="form[w.saturday]!.cant" v-model="form[w.saturday]!.reason" type="text" maxlength="200" class="input mt-1 ml-5 w-[calc(100%-1.25rem)] max-w-sm max-sm:h-9 max-sm:text-base" placeholder="Reason, if you like" :aria-label="`Reason for ${dateRange(w.saturday, addDays(w.saturday, 1))}`" />
        </li>
      </ul>
      <FormErrors :errors="action.errors.value" class="mt-1" />
      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <button type="submit" class="btn btn-primary max-sm:h-9" :disabled="action.pending.value || !changes.length">Save</button>
        <span v-if="saved" class="text-slate-600" role="status">Saved. Change it here whenever something comes up.</span>
        <span v-else-if="unanswered && !touched" class="text-slate-600">{{ unanswered }} {{ unanswered === 1 ? 'weekend has' : 'weekends have' }} no answer yet.</span>
        <NuxtLink :to="hub.manager && !own ? `${base}?view=season` : base" class="ml-auto">{{ hub.manager && !own ? 'Back to the season' : 'All events' }}</NuxtLink>
      </div>
    </form>
  </div>
</template>
