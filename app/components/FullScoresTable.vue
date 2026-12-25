<script setup lang="ts">
import type { Division } from '~~/shared/scoring/types'
import type { FullScores, RegattaSummary, RpRow, StandingRow } from '~~/shared/types/api'
import { DIVISIONS } from '~~/shared/scoring/types'
import { ordinal, pts, raceRanges } from '~~/shared/utils/format'

/**
 * Every race for every boat in one table. By default each team has one line per division,
 * with the division score and the team total. `?division=A` narrows it to one division,
 * ranked by division place, and there `&sailors=1` lists each boat's sailors under the team name.
 * Hovering (or tapping) a score shows a card with who sailed it.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; rp: RpRow[] } & FullScores>()

const route = useRoute()
const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const multi = computed(() => divisions.value.length > 1)
const selected = computed(() => {
  const d = route.query.division
  return typeof d === 'string' && (divisions.value as string[]).includes(d) ? (d as Division) : null
})
/** All divisions on one table, or just one. */
const combined = computed(() => multi.value && !selected.value)
const shown = computed(() => (selected.value ? [selected.value] : divisions.value))

const raceByKey = computed(() => new Map(props.races.map((r) => [`${r.division}:${r.number}`, r])))
const finishByKey = computed(() => new Map(props.finishes.map((f) => [`${f.raceId}:${f.entryId}`, f])))
const numbers = computed(() => [...new Set(props.races.filter((r) => shown.value.includes(r.division)).map((r) => r.number))].sort((a, b) => a - b))
/** A race number is greyed out in the header when none of the shown divisions count it yet. */
const numberCounted = (n: number) => shown.value.some((d) => raceByKey.value.get(`${d}:${n}`)?.counted)

const teams = computed(() => {
  const d = selected.value
  const place = (s: StandingRow) => (d ? s.divisions[d]?.position : s.position) ?? 999
  return [...props.standings]
    .sort((a, b) => place(a) - place(b) || a.team.schoolName.localeCompare(b.team.schoolName))
    .map((s) => ({
      standing: s,
      position: d ? s.divisions[d]?.position : s.position,
      total: d ? s.divisions[d]?.points : s.points,
      lines: shown.value.map((division) => {
        const penalties = props.penalties.filter((p) => p.entryId === s.entryId && p.division === division)
        return {
          division,
          cells: numbers.value.map((n) => {
            const race = raceByKey.value.get(`${division}:${n}`)
            return { number: n, race, finish: race ? finishByKey.value.get(`${race.id}:${s.entryId}`) : undefined }
          }),
          penalties,
          penaltyTotal: penalties.reduce((sum, p) => sum + p.points, 0),
          points: s.divisions[division]?.points,
        }
      }),
    }))
})
const hasPenalties = computed(() => teams.value.some((t) => t.lines.some((l) => l.penalties.length)))
const hasUncounted = computed(() => props.races.some((r) => !r.counted && shown.value.includes(r.division)))

const filters = computed(() => [{ label: 'All divisions', division: null as Division | null }, ...divisions.value.map((d) => ({ label: `${d} Division`, division: d as Division | null }))])
const td = 'py-0.5'

/** RP rows by boat, so a score can list the sailors in that race. */
const rpByBoat = computed(() => {
  const out = new Map<string, RpRow[]>()
  for (const r of props.rp) {
    const key = `${r.entryId}:${r.division}`
    out.set(key, [...(out.get(key) ?? []), r])
  }
  return out
})
const sailorsIn = (entryId: number, division: Division, race: number) => {
  const rows = (rpByBoat.value.get(`${entryId}:${division}`) ?? []).filter((r) => r.races.includes(race))
  return { skippers: rows.filter((r) => r.role === 'skipper'), crews: rows.filter((r) => r.role === 'crew') }
}

/** The sailor list needs a single division on the table; the setting is kept in the URL meanwhile. */
const canListSailors = computed(() => !combined.value && props.rp.some((r) => shown.value.includes(r.division)))
const listSailors = computed({
  get: () => route.query.sailors === '1',
  set: (on) => navigateTo({ query: { ...route.query, sailors: on ? '1' : undefined } }, { replace: true }),
})
/** Races sailed in the division, so race ranges only show for sailors who missed some. */
const raceCount = computed(() => Math.max(0, ...props.rp.filter((r) => shown.value.includes(r.division)).flatMap((r) => r.races)))
/** A boat's sailors, skippers first, each in the order they sailed. */
const boatSailors = (entryId: number, division: Division) =>
  [...(rpByBoat.value.get(`${entryId}:${division}`) ?? [])].sort((a, b) => Number(a.role === 'crew') - Number(b.role === 'crew') || Math.min(...a.races) - Math.min(...b.races))
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')

type Team = (typeof teams.value)[number]
type Line = Team['lines'][number]
type Cell = Line['cells'][number]

/**
 * The score card. It floats over the page (the table scrolls sideways, so it can't live in a
 * cell), sits under the hovered cell or above it near the bottom of the screen, and stays open
 * while the pointer moves onto it so the sailor links can be clicked. Touch opens it on tap and
 * closes it on a tap elsewhere.
 */
const card = ref<HTMLElement>()
const hovered = shallowRef<{ el: HTMLElement; team: Team; division: Division; cell: Cell } | null>(null)
const cardPos = ref<{ top: number; left: number } | null>(null)
/** Skipper and crew lines for the card, leaving out an empty role. */
const hoveredSailors = computed(() => {
  const h = hovered.value
  if (!h) return []
  const { skippers, crews } = sailorsIn(h.team.standing.entryId, h.division, h.cell.number)
  return [
    { label: 'Skipper', people: skippers },
    { label: 'Crew', people: crews },
  ].filter((g) => g.people.length)
})
let closeTimer: ReturnType<typeof setTimeout> | undefined

function openCard(e: PointerEvent, team: Team, line: Line, cell: Cell) {
  if (!cell.finish) return
  clearTimeout(closeTimer)
  hovered.value = { el: e.currentTarget as HTMLElement, team, division: line.division, cell }
  cardPos.value = null
  nextTick(placeCard)
}
function placeCard() {
  const h = hovered.value
  if (!h || !card.value) return
  const gap = 4
  const margin = 8
  const r = h.el.getBoundingClientRect()
  const c = card.value.getBoundingClientRect()
  const left = Math.min(Math.max(r.left + r.width / 2 - c.width / 2, margin), window.innerWidth - c.width - margin)
  const below = r.bottom + gap
  const above = r.top - gap - c.height
  const top = below + c.height > window.innerHeight - margin && above > margin ? above : below
  cardPos.value = { top: top + window.scrollY, left: left + window.scrollX }
}
function keepCard() {
  clearTimeout(closeTimer)
}
function scheduleClose(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  clearTimeout(closeTimer)
  closeTimer = setTimeout(closeCard, 120)
}
function closeCard() {
  clearTimeout(closeTimer)
  hovered.value = null
}
/** A tap outside the card and the scores closes it. */
function onDocPointerDown(e: PointerEvent) {
  const target = e.target as Element | null
  if (target?.closest('[data-score], [data-score-card]')) return
  closeCard()
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocPointerDown)
  window.addEventListener('resize', closeCard)
})
onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  document.removeEventListener('pointerdown', onDocPointerDown)
  window.removeEventListener('resize', closeCard)
})
</script>

<template>
  <div>
    <p v-if="!races.length" class="text-slate-500">No races sailed yet.</p>
    <template v-else>
      <div v-if="multi || canListSailors" class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <nav v-if="multi" class="inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Division">
          <NuxtLink v-for="f in filters" :key="f.label" :to="{ query: { ...route.query, division: f.division ?? undefined } }" replace class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline" :class="f.division === selected ? 'bg-navy-700 !text-white' : 'bg-white text-slate-700 hover:bg-slate-50'" :aria-current="f.division === selected ? 'true' : undefined">{{ f.label }}</NuxtLink>
        </nav>
        <label v-if="canListSailors" class="flex items-center gap-1.5 text-[13px] text-slate-700">
          <input v-model="listSailors" type="checkbox" class="accent-navy-700" />
          Show sailors
        </label>
      </div>

      <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white" @scroll="closeCard">
        <table class="text-[13px] leading-5 tabular-nums">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
            <tr>
              <th scope="col" class="w-8 px-1.5 py-1 text-right">#</th>
              <th scope="col" class="sticky left-0 z-10 bg-slate-50 px-2 py-1 text-left">Team</th>
              <th v-if="combined" scope="col" class="px-1.5 py-1 text-center"><span class="sr-only">Division</span></th>
              <th v-for="n in numbers" :key="n" scope="col" class="min-w-9 px-0.5 py-1 text-center" :class="{ 'text-slate-300': !numberCounted(n) }" :title="numberCounted(n) ? `Race ${n}` : `Race ${n}: not counted yet (PR 22(c))`">
                {{ n }}
              </th>
              <th v-if="hasPenalties" scope="col" class="px-1.5 py-1 text-center">Pen</th>
              <th v-if="combined" scope="col" class="px-2 py-1 pl-3 text-right">Div</th>
              <th scope="col" class="px-2 py-1 pl-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody v-for="(team, ti) in teams" :key="team.standing.entryId" class="border-t border-slate-200 first-of-type:border-t-0">
            <tr v-for="(line, li) in team.lines" :key="line.division" class="align-top" :class="ti % 2 ? 'bg-slate-50' : 'bg-white'">
              <template v-if="li === 0">
                <td :rowspan="team.lines.length" :class="td" class="px-1.5 text-right align-top font-semibold">
                  {{ team.position ?? '–' }}
                </td>
                <td :rowspan="team.lines.length" :class="td" class="sticky left-0 z-10 bg-inherit px-2 pr-4 align-top whitespace-nowrap">
                  <TeamLink :team="team.standing.team" :suffix="team.standing.entryName" />
                  <ul v-if="canListSailors && listSailors" class="text-xs leading-4">
                    <li v-for="p in boatSailors(team.standing.entryId, line.division)" :key="`${p.role}:${p.sailor.slug}`">
                      <NuxtLink :to="`/profile/${p.sailor.slug}`">{{ p.sailor.name }}</NuxtLink>
                      <span class="ml-1 text-slate-400">{{ year(p.sailor.gradYear) }}</span>
                      <span class="ml-1 text-slate-500">{{ p.role }}<template v-if="p.races.length < raceCount">, races {{ raceRanges(p.races) }}</template></span>
                    </li>
                  </ul>
                </td>
              </template>
              <td v-if="combined" :class="td" class="px-1.5 text-center text-[11px] font-semibold text-slate-500">
                {{ line.division }}
              </td>
              <td v-for="cell in line.cells" :key="cell.number" :class="[td, { 'text-slate-300': cell.race && !cell.race.counted }, cell.finish && 'cursor-default hover:bg-navy-100', hovered?.cell === cell && 'bg-navy-100']" class="min-w-9 px-0.5 text-center whitespace-nowrap" :data-score="cell.finish ? '' : undefined" @pointerenter="openCard($event, team, line, cell)" @pointerleave="scheduleClose">
                <template v-if="cell.finish">
                  <span v-if="cell.finish.code" :class="cell.race!.counted ? 'text-red-700' : ''">
                    {{ pts(cell.finish.points) }}<sup class="ml-px text-[8px] font-medium">{{ cell.finish.code }}</sup>
                  </span>
                  <span v-else :class="{ 'font-semibold': cell.finish.points === 1 }">{{ pts(cell.finish.points) }}</span>
                </template>
                <span v-else class="text-slate-300">·</span>
              </td>
              <td v-if="hasPenalties" :class="td" class="px-1.5 text-center text-red-700">
                <span v-if="line.penalties.length" :title="line.penalties.map((p) => `${p.type}: ${pts(p.points)}${p.comment ? ` (${p.comment})` : ''}`).join('\n')"
                  >{{ pts(line.penaltyTotal) }}<sup class="ml-px text-[9px]">{{ line.penalties.map((p) => p.type).join(',') }}</sup></span
                >
              </td>
              <td v-if="combined" :class="td" class="px-2 pl-3 text-right text-slate-600">{{ pts(line.points) || '–' }}</td>
              <td v-if="li === 0" :rowspan="team.lines.length" :class="td" class="px-2 pl-3 text-right align-top font-semibold">
                {{ pts(team.total) || '–' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-1.5 text-xs text-slate-500">
        <template v-if="hasUncounted">Grey races don't count yet: only races every division has completed count (PR 22(c)). </template>
        Hover a score to see who sailed it.
      </p>

      <ClientOnly>
        <Teleport to="body">
          <div v-if="hovered" ref="card" data-score-card role="tooltip" class="absolute z-50 w-max max-w-64 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] leading-5 shadow-lg" :class="{ invisible: !cardPos }" :style="cardPos ? { top: `${cardPos.top}px`, left: `${cardPos.left}px` } : { top: '0', left: '0' }" @pointerenter="keepCard" @pointerleave="scheduleClose">
            <div class="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <DivisionTag v-if="multi" :division="hovered.division" />
              <span>Race {{ hovered.cell.number }}</span>
              <span v-if="hovered.cell.race && !hovered.cell.race.counted" class="font-normal">· not counted yet</span>
            </div>
            <div v-if="hovered.cell.finish" class="tabular-nums">
              <span class="font-semibold" :class="{ 'text-red-700': hovered.cell.finish.code }">{{ hovered.cell.finish.code ?? (hovered.cell.finish.place ? ordinal(hovered.cell.finish.place) : '–') }}</span>
              <span class="text-slate-500"> · {{ pts(hovered.cell.finish.points) }} {{ hovered.cell.finish.points === 1 ? 'pt' : 'pts' }}</span>
              <div v-if="hovered.cell.finish.explanation" class="text-xs text-slate-500">{{ hovered.cell.finish.explanation }}</div>
            </div>
            <dl v-if="hoveredSailors.length" class="mt-1 grid grid-cols-[auto_1fr] gap-x-2 border-t border-slate-100 pt-1">
              <template v-for="g in hoveredSailors" :key="g.label">
                <dt class="text-[11px] leading-5 font-semibold text-slate-500">{{ g.label }}</dt>
                <dd class="whitespace-nowrap">
                  <div v-for="p in g.people" :key="p.sailor.slug">
                    <NuxtLink :to="`/profile/${p.sailor.slug}`">{{ p.sailor.name }}</NuxtLink>
                    <span class="ml-1 text-xs text-slate-400">{{ year(p.sailor.gradYear) }}</span>
                  </div>
                </dd>
              </template>
            </dl>
            <p v-else class="mt-1 border-t border-slate-100 pt-1 text-xs text-slate-400">No sailors entered for this race.</p>
          </div>
        </Teleport>
      </ClientOnly>
    </template>
  </div>
</template>
