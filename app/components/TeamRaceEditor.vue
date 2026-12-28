<script setup lang="ts">
import { TEAM_RACE_BOATS, TEAM_RACE_CODES, givesPoints, parsePlaces, scoreTeamRace, type TeamRaceCode } from '~~/shared/scoring/teamRace'
import type { ManageTeamRace, StandingRow } from '~~/shared/types/api'
import { ordinal } from '~~/shared/utils/format'
import { placesOf, setPlaces, teamRaceInput, togglePlace, type TeamRaceForm } from '~~/shared/utils/teamRaceForm'

/**
 * One team race's result. Give either team's three places, typed ("125") or tapped, and the other team gets the
 * rest. Codes, points and a winner decided by hand are folded away until there are any. The winner shows as it's typed.
 */
const props = defineProps<{ race: ManageTeamRace; standings: StandingRow[]; disabled: boolean }>()
const form = defineModel<TeamRaceForm>({ required: true })

const SIDES = [0, 1] as const
const places = Array.from({ length: TEAM_RACE_BOATS }, (_, i) => i + 1)
const teamOf = (side: 0 | 1) => props.standings.find((s) => s.entryId === props.race.entryIds[side])?.team
const names = computed(() => SIDES.map((side) => shortTeamName(props.standings, props.race.entryIds[side])))

/** Text in a places box while it isn't three places yet. */
const typing = ref<{ side: 0 | 1; text: string } | null>(null)
watch(() => props.race.id, () => (typing.value = null))
const boxText = (side: 0 | 1) => {
  if (typing.value?.side === side) return typing.value.text
  return placesOf(form.value, side).join('-')
}
function type(side: 0 | 1, text: string) {
  const parsed = parsePlaces(text)
  typing.value = parsed ? null : { side, text }
  if (parsed) form.value = setPlaces(form.value, side, parsed)
  else if (!text.trim()) form.value = setPlaces(setPlaces(form.value, side, []), side ? 0 : 1, [])
}
const badBox = (side: 0 | 1) => typing.value?.side === side && typing.value.text.replace(/\D/g, '').length >= TEAM_RACE_BOATS / 2
function tap(side: 0 | 1, place: number) {
  typing.value = null
  form.value = togglePlace(form.value, side, place)
}

const scored = computed(() => {
  const input = teamRaceInput(form.value)
  return input && scoreTeamRace(input)
})
/** Which side has won, 'tie', or null before every place is in. */
const winner = computed(() => (!scored.value ? null : scored.value.result === 'tie' ? 'tie' : scored.value.result === 'team1' ? 0 : 1))
const outcome = computed(() => {
  const s = scored.value
  if (!s) return 'Enter the three places of either team.'
  const text = winner.value === 'tie' ? 'Tied' : `${names.value[winner.value as 0 | 1]} wins`
  const [mine, theirs] = winner.value === 1 ? [s.totals[1], s.totals[0]] : s.totals
  const points = `${mine} to ${theirs} points`
  if (form.value.decided && s.result !== s.byPoints) return `${text}, decided by hand. It was ${points}.`
  return `${text}, ${points}.${s.brokenByFirst ? ' On equal points, the team without first place wins.' : ''}`
})
/** What each boat scored, by the place it was given. */
const scoreAt = computed(() => new Map(scored.value?.boats.flat().map((b) => [b.place, b]) ?? []))

const codeLabels: Record<TeamRaceCode, string> = {
  DNF: "DNF: didn't finish",
  DNS: "DNS: didn't start",
  RET: 'RET: retired',
  OCS: 'OCS: over early, 10 added',
  NSC: "NSC: didn't sail the course, 6 added",
  DSQ: 'DSQ: broke a rule, 6 added',
  PEN: 'PEN: points added',
  BKD: 'BKD: breakdown, points given',
  RDG: 'RDG: redress, points given',
}
function setBoat(place: number, change: Partial<TeamRaceForm['boats'][number]>) {
  form.value = { ...form.value, boats: form.value.boats.map((b, i) => (i === place - 1 ? { ...b, ...change } : b)) }
}
const number = (e: Event) => {
  const { value } = e.target as HTMLInputElement
  return value.trim() === '' || Number.isNaN(Number(value)) ? null : Number(value)
}
function setAdded(side: 0 | 1, points: number | null) {
  const added: TeamRaceForm['added'] = [...form.value.added]
  added[side] = points
  form.value = { ...form.value, added }
}
const value = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value
const hasMore = () => form.value.boats.some((b) => b.code) || form.value.added.some(Boolean) || !!form.value.decided || !!form.value.note
/** Open where there's something in it, and otherwise as the user leaves it. */
const more = ref(hasMore())
watch(() => props.race.id, () => (more.value = hasMore()), { flush: 'post' })
</script>

<template>
  <fieldset :disabled="disabled" class="min-w-0">
    <div class="grid gap-2 sm:grid-cols-2">
      <section
        v-for="side in SIDES"
        :key="side"
        class="min-w-0 rounded border bg-surface p-2"
        :class="winner === side ? 'border-emerald-800' : 'border-slate-200'"
        :aria-label="names[side]"
      >
        <div class="flex items-center gap-2">
          <TeamBurgee v-if="teamOf(side)" :slug="teamOf(side)!.slug" size="sm" />
          <span class="min-w-0 leading-4 font-semibold">{{ names[side] }}</span>
          <span v-if="winner === side" class="rounded-sm bg-emerald-100 px-1.5 text-xs font-semibold text-emerald-800">Won</span>
          <input
            :value="boxText(side)"
            inputmode="numeric"
            autocomplete="off"
            maxlength="9"
            placeholder="1-2-5"
            class="input ml-auto w-16 shrink-0 text-center tabular-nums"
            :class="badBox(side) && 'border-red-700'"
            :aria-label="`Places for ${names[side]}`"
            :aria-invalid="badBox(side)"
            @input="type(side, value($event))"
          />
        </div>
        <p v-if="race.boats?.[side]?.some((b) => b.sail)" class="mt-0.5 flex gap-2 text-xs text-slate-500">
          Boats <SailNumber v-for="(b, i) in race.boats[side]" :key="i" :sail="b.sail" :color="b.color" />
        </p>
        <div class="mt-1.5 grid grid-cols-6 gap-1">
          <button
            v-for="p in places"
            :key="p"
            type="button"
            class="h-12 touch-manipulation rounded border text-base font-semibold tabular-nums disabled:cursor-default sm:h-8"
            :class="
              form.boats[p - 1]!.side === side
                ? 'border-brand bg-brand text-white'
                : form.boats[p - 1]!.side != null
                  ? 'border-slate-200 text-faint'
                  : 'border-slate-300 text-slate-700 enabled:hover:bg-navy-50'
            "
            :aria-pressed="form.boats[p - 1]!.side === side"
            :aria-label="`${names[side]} ${p}`"
            @click="tap(side, p)"
          >
            {{ p }}
          </button>
        </div>
      </section>
    </div>
    <p class="mt-1.5 text-[13px]" :class="winner == null ? 'text-slate-500' : 'font-medium'" role="status">{{ outcome }}</p>

    <details :open="more" class="mt-1.5" @toggle="more = ($event.target as HTMLDetailsElement).open">
      <summary class="btn-link w-fit cursor-pointer">Codes, penalties and notes</summary>
      <div class="mt-1.5 space-y-2">
        <div v-if="scored" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1 text-right">#</th>
                <th scope="col" class="px-2 py-1 text-left">Team</th>
                <th scope="col" class="px-1 py-1 text-left">Code</th>
                <th scope="col" class="px-1 py-1 text-left"><span class="sm:hidden">+</span><span class="max-sm:hidden">Points</span></th>
                <th scope="col" class="px-2 py-1 text-right"><span class="sm:hidden">Pts</span><span class="max-sm:hidden">Scores</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="p in places" :key="p">
                <td class="px-2 py-0.5 text-right tabular-nums">{{ p }}</td>
                <td class="max-w-28 truncate px-2 py-0.5 sm:max-w-none">{{ names[form.boats[p - 1]!.side!] }}</td>
                <td class="px-1 py-0.5">
                  <select
                    :value="form.boats[p - 1]!.code ?? ''"
                    class="input w-20 sm:w-auto"
                    :aria-label="`Code for ${p}`"
                    @change="setBoat(p, { code: (value($event) || null) as TeamRaceCode | null, points: null })"
                  >
                    <option value="">–</option>
                    <option v-for="c in TEAM_RACE_CODES" :key="c" :value="c">{{ codeLabels[c] }}</option>
                  </select>
                </td>
                <td class="px-1 py-0.5">
                  <input
                    v-if="form.boats[p - 1]!.code"
                    :value="form.boats[p - 1]!.points ?? ''"
                    type="number"
                    step="0.1"
                    :placeholder="givesPoints(form.boats[p - 1]!.code) ? 'given' : form.boats[p - 1]!.code === 'PEN' ? 'added' : 'more'"
                    class="input w-12 tabular-nums sm:w-16"
                    :aria-label="givesPoints(form.boats[p - 1]!.code) ? `Points given to ${p}` : `Points added to ${p}`"
                    @input="setBoat(p, { points: number($event) })"
                  />
                </td>
                <td class="px-2 py-0.5 text-right tabular-nums">
                  {{ scoreAt.get(p)?.score }}<span v-if="scoreAt.get(p) && scoreAt.get(p)!.finish !== p" class="text-slate-500"> ({{ ordinal(scoreAt.get(p)!.finish) }})</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="scored" class="max-w-xl text-xs text-slate-500">
          A boat that didn't finish or retired scores 6, and the boats behind it move up one. Give it whichever place is left.
        </p>
        <div class="flex flex-wrap gap-2">
          <div v-for="side in SIDES" :key="side">
            <label :for="`added-${side}`" class="field-label normal-case">Points added to {{ names[side] }}</label>
            <input :id="`added-${side}`" :value="form.added[side] ?? ''" type="number" step="0.1" placeholder="0" class="input w-16 tabular-nums" @input="setAdded(side, number($event))" />
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <div class="max-w-full">
            <label for="decided" class="field-label">Winner</label>
            <select id="decided" :value="form.decided ?? ''" class="input max-w-full" @change="form = { ...form, decided: (value($event) || null) as TeamRaceForm['decided'] }">
              <option value="">By the points</option>
              <option value="team1">{{ names[0] }}, decided by hand</option>
              <option value="team2">{{ names[1] }}, decided by hand</option>
              <option value="tie">Tied, decided by hand</option>
            </select>
          </div>
          <div class="min-w-48 flex-1">
            <label for="race-note" class="field-label">Note</label>
            <input
              id="race-note"
              :value="form.note"
              maxlength="255"
              :placeholder="form.decided ? 'Why, for everyone to see' : 'Optional, for everyone to see'"
              class="input w-full max-w-md"
              @input="form = { ...form, note: value($event) }"
            />
          </div>
        </div>
      </div>
    </details>
  </fieldset>
</template>
