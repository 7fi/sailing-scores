import type { ManageRegatta, ManageTeamRace } from '~~/shared/types/api'
import { teamRaceForm, teamRaceInput, teamRaceText, type TeamRaceForm } from '~~/shared/utils/teamRaceForm'
import type { RegattaKey } from '~/services/regattas'
import { saveTeamRace } from '~/services/teamScoring'

/** One team race's result as typed in. The number and teams are for showing it if the race is deleted meanwhile. */
export type TeamRaceDraft = Pick<ManageTeamRace, 'id' | 'number' | 'entryIds'> & { form: TeamRaceForm }

/**
 * Results of team races typed in on this device that aren't saved yet. They're kept by the race's id, since
 * its number changes when races before it are moved.
 */
export function useTeamRaceDrafts(key: Ref<RegattaKey>, data: Ref<ManageRegatta>, refresh: () => Promise<boolean>) {
  const raceOf = (id: number | string) => data.value.teamRacing?.races.find((r) => r.id === Number(id))
  const saved = ({ id }: Pick<TeamRaceDraft, 'id'>) => {
    const race = raceOf(id)
    return race ? teamRaceText(teamRaceForm(race.entered)) : null
  }
  const { keep, save, discard, ...queue } = useQueuedDrafts<TeamRaceDraft>(
    () => `team-races:${key.value.season}/${key.value.slug}`,
    { text: (race) => teamRaceText(race.form), saved, send: (race) => saveTeamRace(key.value, race.id, teamRaceInput(race.form)!) },
    refresh,
  )
  const draft = ({ id, number, entryIds }: Omit<TeamRaceDraft, 'form'>, form: TeamRaceForm): TeamRaceDraft => ({ id, number, entryIds, form })
  return {
    ...queue,
    saved,
    /** Drafts of races that have been deleted since. */
    lost: computed(() => Object.values(queue.drafts.value).filter((d) => !raceOf(d.value.id)).map((d) => d.value)),
    numberOf: (id: string) => String(raceOf(id)?.number ?? queue.drafts.value[id]?.value.number ?? id),
    keep: (race: Omit<TeamRaceDraft, 'form'>, form: TeamRaceForm) => keep(String(race.id), draft(race, form)),
    save: (race: Omit<TeamRaceDraft, 'form'>, form: TeamRaceForm) => save(String(race.id), draft(race, form)),
    discard: (id: number) => discard(String(id)),
  }
}

export type TeamRaceDrafts = ReturnType<typeof useTeamRaceDrafts>
