<script setup lang="ts">
import { PENALTY_CODES, REDRESS_CODES, isRedressCode, type FinishCode } from '~~/shared/scoring/types'
import { ordinal } from '~~/shared/utils/format'

/**
 * Scoring a race on a phone: a button for every boat, big enough for cold, wet hands. Tapping one gives it the next
 * place, or the code picked above first. Tapping a boat that has a place or code opens it to change.
 */
const props = defineProps<{ rows: RaceRow[]; finishing: Finishing; fleet: number; label: (r: RaceRow) => string; combined: boolean; locked: boolean }>()

const codes = [...PENALTY_CODES, ...REDRESS_CODES]
/** The code for the next boat tapped. */
const armed = ref<FinishCode | null>(null)
const place = (r: RaceRow) => toNumber(r.place)
const next = computed(() => props.finishing.highest.value + 1)

const openKey = ref<string | null>(null)
const boat = computed(() => props.rows.find((r) => r.key === openKey.value))
const isOpen = computed({ get: () => !!boat.value, set: (value) => !value && (openKey.value = null) })

/** A second tap on a boat straight after the first is a slip, not a wish to change it. */
const SLIP_MS = 700
let last = { key: '', at: 0 }
function tap(r: RaceRow) {
  const slip = last.key === r.key && Date.now() - last.at < SLIP_MS
  last = { key: r.key, at: Date.now() }
  if (slip) return
  if (armed.value) {
    props.finishing.give(r, armed.value)
    armed.value = null
  } else if (props.finishing.canFinish(r)) props.finishing.finish(r)
  else openKey.value = r.key
}

/** Sails like "7" fit five across. Longer ones, and names where there's no rotation, need more room. */
const columns = computed(() => {
  const longest = Math.max(0, ...props.rows.map((r) => r.sail.length))
  return !longest ? 'grid-cols-3' : longest > 3 ? 'grid-cols-4' : 'grid-cols-5'
})
const KEY = 'touch-manipulation select-none rounded border font-semibold disabled:cursor-default'
</script>

<template>
  <div>
    <!-- Stays in reach while scrolling through a combined fleet. -->
    <div v-if="!locked" class="sticky top-11 z-10 -mx-3 bg-page px-3 py-1.5">
      <div class="grid grid-cols-7 gap-1" role="group" aria-label="Code for the next boat">
        <button type="button" class="h-11 text-[13px]" :class="[KEY, armed ? 'border-slate-300 bg-surface text-slate-700' : 'border-brand bg-brand text-white']" :aria-pressed="!armed" @click="armed = null">
          Finish
        </button>
        <button
          v-for="c in codes"
          :key="c"
          type="button"
          class="h-11 text-[13px]"
          :class="[KEY, armed === c ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-surface text-slate-700']"
          :aria-pressed="armed === c"
          @click="armed = armed === c ? null : c"
        >
          {{ c }}
        </button>
      </div>
      <p class="mt-1.5 text-[13px] text-slate-600" role="status">
        <template v-if="armed">Tap the boat that gets <b>{{ armed }}</b>.</template>
        <template v-else-if="next > fleet">Every place is taken. Tap a boat to change it.</template>
        <template v-else>Tap the boat that finishes <b>{{ ordinal(next) }}</b>. Blank means DNC.</template>
      </p>
    </div>

    <div class="grid gap-1" :class="[columns, locked && 'mt-1.5']">
      <button
        v-for="r in rows"
        :key="r.key"
        type="button"
        class="relative h-17 min-w-0 px-0.5"
        :class="[KEY, r.sail && 'pt-3.5', place(r) != null || r.code ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-slate-300 bg-surface text-slate-900']"
        :disabled="locked"
        :aria-label="`${r.sail ? `Sail ${r.sail}, ` : ''}${label(r)}${combined ? ` ${r.division}` : ''}${place(r) != null ? `, ${ordinal(place(r)!)}` : ''}${r.code ? `, ${r.code}` : ''}`"
        @click="tap(r)"
      >
        <span v-if="r.sail" class="block truncate leading-6 tabular-nums" :class="r.sail.length > 5 ? 'text-base' : 'text-xl'">{{ r.sail }}</span>
        <span class="line-clamp-2 font-normal wrap-anywhere" :class="r.sail ? 'h-6 text-[10px] leading-3 tracking-tight' : 'text-[13px] leading-4'">{{ label(r) }}</span>
        <DivisionTag v-if="combined" :division="r.division" class="absolute top-0.5 left-0.5" />
        <span v-if="r.code || place(r) != null" class="absolute top-0.5 right-0.5 rounded-sm px-1 text-xs leading-4 text-white tabular-nums" :class="r.code ? 'bg-red-800' : 'bg-brand'">
          {{ r.code || place(r) }}
        </span>
      </button>
    </div>

    <AppDialog v-model="isOpen" :title="boat ? `${boat.sail ? `Sail ${boat.sail}: ` : ''}${label(boat)}${combined ? ` ${boat.division}` : ''}` : ''">
      <template v-if="boat">
        <div class="flex items-center gap-2">
          <button type="button" class="h-12 flex-1 border-slate-300 bg-surface disabled:opacity-50" :class="KEY" :disabled="(place(boat) ?? next) <= 1" @click="finishing.move(boat, (place(boat) ?? next) - 1)">Earlier</button>
          <span class="w-16 text-center text-xl font-semibold tabular-nums" aria-live="polite">{{ place(boat) != null ? ordinal(place(boat)!) : '–' }}</span>
          <button type="button" class="h-12 flex-1 border-slate-300 bg-surface disabled:opacity-50" :class="KEY" :disabled="place(boat) == null || place(boat)! >= finishing.highest.value" @click="finishing.move(boat, place(boat)! + 1)">Later</button>
        </div>
        <p class="mt-1 text-xs text-slate-500">The boats it passes move too.</p>
        <button v-if="place(boat) != null" type="button" class="mt-2 h-12 w-full border-slate-300 bg-surface" :class="KEY" @click="finishing.takeOut(boat)">
          Take out, and move up everyone behind
        </button>
        <div class="mt-3 grid grid-cols-7 gap-1" role="group" aria-label="Code">
          <button type="button" class="h-11 text-[13px]" :class="[KEY, boat.code ? 'border-slate-300 bg-surface text-slate-700' : 'border-brand bg-brand text-white']" :aria-pressed="!boat.code" @click="finishing.give(boat, '')">None</button>
          <button
            v-for="c in codes"
            :key="c"
            type="button"
            class="h-11 text-[13px]"
            :class="[KEY, boat.code === c ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-surface text-slate-700']"
            :aria-pressed="boat.code === c"
            @click="finishing.give(boat, c)"
          >
            {{ c }}
          </button>
        </div>
        <p v-if="boat.code && place(boat) != null" class="mt-1 text-xs text-slate-500">
          {{ isRedressCode(boat.code) ? 'The boats behind keep their places.' : 'When you save, the boats behind move up a place.' }}
        </p>
        <label v-if="boat.code" class="mt-3 flex items-center gap-2 text-[13px]">
          <input
            :key="boat.code"
            :value="boat.assigned"
            type="number"
            min="0.1"
            step="0.1"
            inputmode="decimal"
            :placeholder="isRedressCode(boat.code) ? 'avg' : String(fleet + 1)"
            class="input h-11 w-20 text-base tabular-nums"
            @change="finishing.assign(boat, ($event.target as HTMLInputElement).value)"
          />
          Points, if they're set by hand
        </label>
      </template>
    </AppDialog>
  </div>
</template>
