<script setup lang="ts">
import type { Division } from '~~/shared/scoring/types'
import type { FollowedBoat, FullScores, RegattaSummary, RpRow, StandingRow } from '~~/shared/types/api'
import type { LiveChanges } from '~/composables/useLiveChanges'
import { DIVISIONS } from '~~/shared/scoring/types'
import { FINISH_CODES, codeText } from '~~/shared/scoring/codes'
import { ordinal, pts, raceRanges } from '~~/shared/utils/format'

/**
 * Every race for every boat in one table. By default each team has one line per division,
 * with the division score and the team total. `?division=A` narrows it to one division,
 * ranked by division place, and there `&sailors=1` lists each boat's sailors under the team name.
 * Hovering (or tapping) a score shows a card with who sailed it. While it's being sailed (`live`), races and
 * places new to the reader are marked (`changes`), and the boats of sailors the visitor follows are highlighted (`followed`).
 */
const props = withDefaults(
  defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; rp: RpRow[]; live?: boolean; changes?: LiveChanges | null; followed?: FollowedBoat[] } & FullScores>(),
  { changes: null, followed: () => [] },
)
const followedIds = computed(() => new Set(props.live ? props.followed.map((b) => b.entryId) : []))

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

const isNew = (division: Division, n: number) => props.live && !!props.changes?.races[multi.value ? division : '']?.includes(n)
const numberIsNew = (n: number) => shown.value.some((d) => isNew(d, n))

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
/** What each penalty is for, how many points, and the scorer's comment. */
const penaltyNote = (line: { penalties: FullScores['penalties'] }) =>
  line.penalties.map((p) => `${codeText(p.type) ?? `${p.type}.`} ${pts(p.points)} points${p.comment ? ` (${p.comment})` : ''}`).join('\n')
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
const canListSailors = computed(() => !combined.value && !props.regatta.singlehanded && props.rp.some((r) => shown.value.includes(r.division)))
const listSailors = computed({
  get: () => route.query.sailors === '1',
  set: (on) => navigateTo({ query: { ...route.query, sailors: on ? '1' : undefined } }, { replace: true }),
})
const sailorsListed = computed(() => canListSailors.value && listSailors.value)
/** Races sailed in the division, so race ranges only show for sailors who missed some. */
const raceCount = computed(() => Math.max(0, ...props.rp.filter((r) => shown.value.includes(r.division)).flatMap((r) => r.races)))
/** A boat's sailors, skippers first, each in the order they sailed. */
const boatSailors = (entryId: number, division: Division) =>
  [...(rpByBoat.value.get(`${entryId}:${division}`) ?? [])].sort((a, b) => Number(a.role === 'crew') - Number(b.role === 'crew') || Math.min(...a.races) - Math.min(...b.races))
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')

type Team = (typeof teams.value)[number]
type Line = Team['lines'][number]
type Cell = Line['cells'][number]

/** The score card: who sailed the hovered score. */
const { card, hovered, cardStyle, openCard: open, keepCard, scheduleClose, closeCard, focusCard, blurCard } = useHoverCard<{ team: Team; division: Division; cell: Cell }>(
  '[data-score], [data-score-card]',
)
const openCard = (e: PointerEvent, team: Team, line: Line, cell: Cell) => cell.finish && open(e, { team, division: line.division, cell })
/** Skipper and crew lines for the card, leaving out an empty role. */
const hoveredSailors = computed(() => {
  const h = hovered.value
  if (!h) return []
  const { skippers, crews } = sailorsIn(h.team.standing.entryId, h.division, h.cell.number)
  return [
    { label: props.regatta.singlehanded ? 'Sailor' : 'Skipper', people: skippers },
    { label: 'Crew', people: crews },
  ].filter((g) => g.people.length)
})
</script>

<template>
  <div>
    <p v-if="!races.length" class="text-slate-500">No races sailed yet.</p>
    <template v-else>
      <div v-if="multi || canListSailors" class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <nav v-if="multi" class="inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Division">
          <NuxtLink v-for="f in filters" :key="f.label" :to="{ query: { ...route.query, division: f.division ?? undefined } }" replace class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline" :class="f.division === selected ? 'bg-brand !text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'" :aria-current="f.division === selected ? 'true' : undefined">{{ f.label }}</NuxtLink>
        </nav>
        <label v-if="canListSailors" class="flex items-center gap-1.5 text-[13px] text-slate-700">
          <input v-model="listSailors" type="checkbox" class="accent-navy-700" />
          Show sailors
        </label>
      </div>

      <!-- Relative, so that text for screen readers in its cells scrolls with it instead of widening the page. -->
      <div class="relative w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface" @scroll="closeCard">
        <table class="text-[13px] leading-5 tabular-nums">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
            <tr>
              <th scope="col" class="w-8 px-1.5 py-1 text-right">#</th>
              <th scope="col" class="sticky left-0 z-10 bg-slate-50 px-2 py-1 text-left">{{ regatta.singlehanded ? 'Sailor' : 'Team' }}</th>
              <th v-if="combined" scope="col" class="px-1.5 py-1 text-center"><span class="sr-only">Division</span></th>
              <th v-for="n in numbers" :key="n" scope="col" class="min-w-9 px-0.5 py-1 text-center" :class="{ 'text-faint': !numberCounted(n), 'bg-navy-100 !text-navy-900': numberIsNew(n) }" :title="numberCounted(n) ? `Race ${n}` : `Race ${n}: not counted yet (PR 22(c))`">
                {{ n }}<span v-if="numberIsNew(n)" class="sr-only"> new</span>
              </th>
              <th v-if="hasPenalties" scope="col" class="px-1.5 py-1 text-center">Pen</th>
              <th v-if="combined" scope="col" class="px-2 py-1 pl-3 text-right">Div</th>
              <th scope="col" class="px-2 py-1 pl-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody v-for="(team, ti) in teams" :key="team.standing.entryId" class="border-t border-slate-200 first-of-type:border-t-0">
            <tr v-for="(line, li) in team.lines" :key="line.division" class="align-top" :class="followedIds.has(team.standing.entryId) ? 'bg-navy-50' : ti % 2 ? 'bg-slate-50' : 'bg-surface'">
              <template v-if="li === 0">
                <td :rowspan="team.lines.length" :class="td" class="px-1.5 text-right align-top font-semibold whitespace-nowrap">
                  <!-- Moves are overall, so not beside a division's places. -->
                  <PlacesMoved v-if="live && !(multi && selected)" :position="team.position ?? null" :moved="changes?.moved[team.standing.entryId]" />{{ team.position ?? '–' }}
                </td>
                <td :rowspan="team.lines.length" :class="[td, { 'font-semibold': followedIds.has(team.standing.entryId) }]" class="sticky left-0 z-10 bg-inherit px-2 align-top max-sm:max-w-36 max-sm:leading-4 sm:pr-4 sm:whitespace-nowrap">
                  <EntryLink :team="team.standing.team" :name="team.standing.entryName" :sailor="team.standing.sailor" stack :class="{ 'font-semibold': sailorsListed }" />
                  <ul v-if="sailorsListed" class="text-xs leading-4 font-normal">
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
              <td v-for="cell in line.cells" :key="cell.number" :class="[td, { 'text-faint': cell.race && !cell.race.counted }, cell.finish && 'cursor-default hover:bg-navy-100', isNew(line.division, cell.number) && 'fade-new', hovered?.cell === cell && 'bg-navy-100']" class="min-w-9 px-0.5 text-center whitespace-nowrap" :data-score="cell.finish ? '' : undefined" @pointerenter="openCard($event, team, line, cell)" @pointerleave="scheduleClose">
                <template v-if="cell.finish">
                  <!-- A button, so that the keyboard gets to what a code means. The pointer has the cell. -->
                  <button v-if="cell.finish.code" type="button" class="cursor-default" :class="{ 'text-red-700': cell.race!.counted }" @focus="focusCard($event, { team, division: line.division, cell })" @blur="blurCard">
                    {{ pts(cell.finish.points) }}<sup class="ml-px text-[8px] font-medium">{{ cell.finish.code }}</sup>
                    <span class="sr-only">{{ FINISH_CODES[cell.finish.code].stands }}</span>
                  </button>
                  <span v-else :class="{ 'font-semibold': cell.finish.points === 1 }">{{ pts(cell.finish.points) }}</span>
                </template>
                <span v-else class="text-faint">·</span>
              </td>
              <td v-if="hasPenalties" :class="td" class="px-1.5 text-center text-red-700">
                <Hint v-if="line.penalties.length" :text="penaltyNote(line)" mark
                  >{{ pts(line.penaltyTotal) }}<sup class="ml-px text-[9px]">{{ line.penalties.map((p) => p.type).join(',') }}</sup></Hint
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
        <template v-if="!regatta.singlehanded">Hover or tap a score to see who sailed it. </template>
        <NuxtLink to="/scoring#codes">What the codes mean</NuxtLink>
      </p>
      <FollowedNote v-if="live" :boats="followed" :singlehanded="regatta.singlehanded" />

      <ClientOnly>
        <Teleport to="body">
          <div v-if="hovered" ref="card" data-score-card role="tooltip" class="absolute z-50 w-max max-w-64 rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-[13px] leading-5 shadow-lg" :style="cardStyle" @pointerenter="keepCard" @pointerleave="scheduleClose">
            <div class="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <DivisionTag v-if="multi" :division="hovered.division" />
              <span>Race {{ hovered.cell.number }}</span>
              <span v-if="hovered.cell.race && !hovered.cell.race.counted" class="font-normal">· not counted yet</span>
            </div>
            <div v-if="hovered.cell.finish" class="tabular-nums">
              <span class="font-semibold" :class="{ 'text-red-700': hovered.cell.finish.code }">{{ hovered.cell.finish.code ?? (hovered.cell.finish.place ? ordinal(hovered.cell.finish.place) : '–') }}</span>
              <span class="text-slate-500"> · {{ pts(hovered.cell.finish.points) }} {{ hovered.cell.finish.points === 1 ? 'pt' : 'pts' }}</span>
              <div v-if="hovered.cell.finish.code" class="text-xs text-slate-700">{{ FINISH_CODES[hovered.cell.finish.code].stands }}. {{ FINISH_CODES[hovered.cell.finish.code].text }}</div>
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
