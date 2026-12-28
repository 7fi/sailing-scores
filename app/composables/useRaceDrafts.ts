import type { Division } from '~~/shared/scoring/types'
import type { ManageRegatta } from '~~/shared/types/api'
import { isBlankFinish, type FinishInput } from '~~/shared/validation/finishes'
import type { RegattaKey } from '~/services/regattas'
import { saveRace } from '~/services/scoring'

/** A race to score: one division's, or every division's in combined scoring (`division` null). */
export interface RaceSlot {
  number: number
  division: Division | null
}
export const raceLabel = (s: RaceSlot) => `${s.division ?? ''}${s.number}`

/** One race's finishes as typed in. Boats left blank aren't listed. */
export type RaceDraft = RaceSlot & { finishes: FinishInput[] }

/** One text for a race's finishes, the same whatever order they're in. */
export const finishesText = (finishes: FinishInput[]) =>
  JSON.stringify(
    finishes
      .filter((f) => !isBlankFinish(f))
      .map((f) => [f.division, f.entryId, f.place, f.code, f.assignedPoints])
      .sort((a, b) => String(a).localeCompare(String(b))),
  )

/** The finishes typed in on this device that aren't saved yet, race by race. */
export function useRaceDrafts(key: Ref<RegattaKey>, data: Ref<ManageRegatta>, refresh: () => Promise<boolean>) {
  const saved = (slot: RaceSlot) =>
    finishesText(data.value.finishes.filter((f) => f.number === slot.number && (!slot.division || f.division === slot.division)))
  const { keep, save, discard, ...queue } = useQueuedDrafts<RaceDraft>(
    () => `races:${key.value.season}/${key.value.slug}`,
    { text: (race) => finishesText(race.finishes), saved, send: (race) => saveRace(key.value, race) },
    refresh,
  )
  const draft = ({ number, division }: RaceSlot, finishes: FinishInput[]): RaceDraft => ({ number, division, finishes: finishes.filter((f) => !isBlankFinish(f)) })
  return {
    ...queue,
    saved,
    keep: (slot: RaceSlot, finishes: FinishInput[]) => keep(raceLabel(slot), draft(slot, finishes)),
    save: (slot: RaceSlot, finishes: FinishInput[]) => save(raceLabel(slot), draft(slot, finishes)),
    discard: (slot: RaceSlot) => discard(raceLabel(slot)),
  }
}

export type RaceDrafts = ReturnType<typeof useRaceDrafts>
