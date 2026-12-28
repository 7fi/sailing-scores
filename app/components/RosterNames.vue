<script setup lang="ts">
import type { RosterMatch, RosterReview } from '~~/shared/types/api'
import type { RosterAddInput } from '~~/shared/validation/schemas'
import { seasonName } from '~~/shared/utils/format'
import { readRoster } from '~~/shared/utils/rosterPaste'
import { ROSTER_MAX } from '~~/shared/validation/constants'
import { addToRoster, reviewRoster } from '~/services/teams'

/**
 * Add people to a roster by name: one, or a pasted list. Names are looked up first, and nobody is added until the
 * manager has seen who each one is, because a second record for someone splits their results.
 */
const props = defineProps<{ team: string; season: { slug: string; name: string } }>()
/** The roster has changed, here or by someone else. */
const emit = defineEmits<{ changed: [] }>()

type Person = RosterReview['people'][number]
/** A line of the review. `pick` is a sailor's id, or what to do without one. */
interface Row extends Omit<Person, 'pick'> {
  key: number
  /** The name as it was typed, since a new sailor's can be corrected. */
  typed: string
  pick: number | 'new' | 'skip' | null
  gender: 'M' | 'F' | 'X' | null
}

const text = ref('')
const rows = ref<Row[] | null>(null)
const unread = ref<string[]>([])
const done = ref('')
const action = useAction()
let nextKey = 0

async function lookUp(people: { firstName: string; lastName: string; gradYear: number | null }[], eitherOrder: boolean) {
  const review = await reviewRoster(props.team, { season: props.season.slug, people, eitherOrder })
  return review.people.map((p): Row => ({ ...p, key: nextKey++, typed: `${p.firstName} ${p.lastName}`, gender: null }))
}
async function check() {
  done.value = ''
  const read = readRoster(text.value, props.season.slug)
  unread.value = read.unread
  if (!read.people.length) return void (action.errors.value = ['Give a first and last name on each line.'])
  if (read.people.length > ROSTER_MAX) return void (action.errors.value = [`That's ${read.people.length} people. Add at most ${ROSTER_MAX} at a time.`])
  await action.run(async () => (rows.value = await lookUp(read.people, read.eitherOrder)))
}

const undecided = computed(() => rows.value?.filter((r) => r.pick === null).length ?? 0)
const fresh = computed(() => rows.value?.filter((r) => r.pick === 'new') ?? [])
const chosen = computed(() => rows.value?.flatMap((r) => (typeof r.pick === 'number' ? [r.pick] : [])) ?? [])
const count = computed(() => new Set(chosen.value).size + fresh.value.length)

async function save() {
  const people = rows.value!
  const body: RosterAddInput = {
    season: props.season.slug,
    sailorIds: [...new Set(chosen.value)],
    newSailors: fresh.value.map((r) => ({
      firstName: r.firstName, lastName: r.lastName, gradYear: r.gradYear || null, gender: r.gender, not: r.matches.map((m) => m.id),
    })),
  }
  const ok = await action.run(async () => {
    const { added, created } = await addToRoster(props.team, body)
    done.value = `Added ${added}${created ? `, ${created} of them new to the site` : ''}.`
  })
  if (ok) {
    rows.value = null
    text.value = ''
    unread.value = []
    emit('changed')
    return
  }
  // Someone may have turned up since, or a corrected name may be somebody's: look the new ones up again, and keep the rest.
  const errors = action.errors.value
  emit('changed')
  const again = await lookUp(fresh.value.map(({ firstName, lastName, gradYear }) => ({ firstName, lastName, gradYear: gradYear || null })), false).catch(() => null)
  if (!again) return
  let i = 0
  rows.value = people.map((r) => {
    if (r.pick !== 'new') return r
    const now = again[i++]!
    const seen = now.matches.every((m) => r.matches.some((x) => x.id === m.id))
    return { ...r, matches: now.matches, pick: seen ? 'new' : now.pick }
  })
  action.errors.value = errors
}
function back() {
  rows.value = null
  action.errors.value = []
}

const describe = (m: RosterMatch) =>
  [m.name, m.gradYear, m.team?.slug === props.team ? null : (m.team?.schoolName ?? 'no team'), m.lastSeason ? seasonName(m.lastSeason) : 'not sailed yet', m.onRoster ? 'on this roster already' : null]
    .filter(Boolean)
    .join(' · ')
const match = (r: Row) => r.matches.find((m) => m.id === r.pick)
/** What to notice about the sailor chosen. */
function caution(r: Row): string | null {
  const m = match(r)
  if (!m) return null
  if (m.team?.slug !== props.team) return `On ${m.team?.schoolName ?? 'no team'} until now. Choose them only if they've transferred.`
  if (r.gradYear && m.gradYear && r.gradYear !== m.gradYear) return `You have class of ${r.gradYear}, their record says ${m.gradYear}.`
  return null
}
</script>

<template>
  <div :class="{ 'order-first md:col-span-2': rows }">
    <form v-if="!rows" @submit.prevent="check">
      <SectionHeading>Add by name <span class="font-normal normal-case">one, or a whole list</span></SectionHeading>
      <textarea
        v-model="text"
        rows="6"
        required
        spellcheck="false"
        aria-label="Names to add"
        placeholder="Jane Doe, 2030&#10;Bob Lee, 2029"
        class="input block w-full"
      />
      <button type="submit" class="btn mt-1.5" :disabled="!text.trim() || action.pending.value">{{ action.pending.value ? 'Looking them up…' : 'Look them up' }}</button>
      <span v-if="done" class="ml-2 text-[13px] text-slate-600" role="status">{{ done }}</span>
      <p class="mt-1 text-xs text-slate-500">
        One person a line, or paste from a spreadsheet. Only names and class years are used; anything else, such as emails,
        stays on your device. You see who everyone is before they're added.
      </p>
      <FormErrors :errors="action.errors.value" class="mt-1" />
    </form>

    <form v-else @submit.prevent="save">
      <SectionHeading>Check who they are <span class="font-normal normal-case">{{ rows.length }} {{ rows.length === 1 ? 'name' : 'names' }}</span></SectionHeading>
      <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <li v-for="r in rows" :key="r.key" class="px-2 py-1 sm:flex sm:gap-3" :class="{ 'bg-amber-50': r.pick === null }">
          <span class="block sm:w-44 sm:shrink-0 sm:py-0.5">{{ r.typed }} <span class="text-xs text-slate-500">{{ r.gradYear }}</span></span>
          <div class="flex min-w-0 flex-1 flex-wrap items-start gap-1">
            <select v-model="r.pick" class="input w-full md:w-72" :aria-label="`Who ${r.typed} is`">
              <option v-if="r.pick === null" :value="null" disabled>Choose who this is…</option>
              <option v-for="m in r.matches" :key="m.id" :value="m.id">{{ describe(m) }}</option>
              <option value="new">{{ r.matches.length ? 'None of these: new to the site' : 'New to the site' }}</option>
              <option value="skip">Leave out</option>
            </select>
            <p v-if="caution(r)" class="w-full text-xs text-amber-800">{{ caution(r) }}</p>
            <div v-if="r.pick === 'new'" class="flex min-w-64 flex-1 flex-wrap items-start gap-1">
              <input v-model="r.firstName" required maxlength="64" class="input min-w-0 flex-1 basis-20" aria-label="First name" />
              <input v-model="r.lastName" required maxlength="64" class="input min-w-0 flex-1 basis-20" aria-label="Last name" />
              <input v-model.number="r.gradYear" type="number" min="1950" max="2100" placeholder="Class of" class="input w-20 tabular-nums" aria-label="Class year" />
              <select v-model="r.gender" class="input" aria-label="Gender">
                <option :value="null">Gender</option>
                <option value="F">F</option>
                <option value="M">M</option>
                <option value="X">X</option>
              </select>
            </div>
          </div>
        </li>
      </ul>
      <p v-if="unread.length" class="mt-1 text-[13px] text-amber-800">
        Left out, because {{ unread.length === 1 ? "it isn't" : "they aren't" }} a first and last name: {{ unread.slice(0, 5).join(', ') }}{{ unread.length > 5 ? ` and ${unread.length - 5} more` : '' }}.
      </p>
      <FormErrors :errors="action.errors.value" class="mt-1" />
      <div class="mt-1.5 flex flex-wrap items-center gap-2">
        <button type="submit" class="btn btn-primary" :disabled="!count || !!undecided || action.pending.value">Add {{ count || '' }} to the roster</button>
        <button type="button" class="btn" :disabled="action.pending.value" @click="back">Back</button>
        <span v-if="undecided" class="text-[13px] text-slate-600">Choose who {{ undecided === 1 ? 'one' : undecided }} of them {{ undecided === 1 ? 'is' : 'are' }}.</span>
        <span v-else-if="fresh.length" class="text-[13px] text-slate-600">{{ fresh.length }} new {{ fresh.length === 1 ? 'sailor' : 'sailors' }}, whose name and class year everyone can see.</span>
      </div>
    </form>
  </div>
</template>
