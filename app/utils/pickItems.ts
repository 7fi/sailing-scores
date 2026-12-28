import type { ManageOptions } from '~~/shared/types/api'
import type { PickItem } from '~~/shared/utils/match'
import { otherNames } from '~~/shared/utils/teamNames'

type Team = ManageOptions['teams'][number]

/** Teams for a SearchSelect: burgee, conference beside the name, and the slug and abbreviations searchable too. */
export function teamPickItems<K extends string | number>(teams: Team[], value: (t: Team) => K): PickItem<K>[] {
  return teams.map((t) => ({ value: value(t), label: t.schoolName, detail: t.conference, keywords: t.slug, aliases: otherNames(t.slug), burgee: t.slug }))
}

/** Venues for a SearchSelect, with the city beside the name. */
export function venuePickItems(venues: ManageOptions['venues']): PickItem<number>[] {
  return venues.map((v) => ({ value: v.id, label: v.name, detail: v.city }))
}
