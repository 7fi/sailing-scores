/** One team race as it's typed in, place by place, before every place is known. The saved form of it is TeamRaceInput. */
import { TEAM_RACE_BOATS, otherPlaces, type TeamRaceCode, type TeamRaceInput } from '../scoring/teamRace'

export interface TeamRaceForm {
  /** Whose boat took each place, from 1st. */
  boats: { side: 0 | 1 | null; code: TeamRaceCode | null; points: number | null }[]
  /** Points added to each team. */
  added: [number | null, number | null]
  decided: TeamRaceInput['decided']
  note: string
}

const A_TEAM = TEAM_RACE_BOATS / 2

export const blankTeamRace = (): TeamRaceForm => ({
  boats: Array.from({ length: TEAM_RACE_BOATS }, () => ({ side: null, code: null, points: null })),
  added: [null, null],
  decided: null,
  note: '',
})

export function teamRaceForm(entered: TeamRaceInput | null): TeamRaceForm {
  const form = blankTeamRace()
  if (!entered) return form
  entered.sides.forEach((side, i) => {
    for (const b of side.boats) form.boats[b.place - 1] = { side: i as 0 | 1, code: b.code, points: b.points }
    form.added[i as 0 | 1] = side.added
  })
  return { ...form, decided: entered.decided, note: entered.note ?? '' }
}

export const placesOf = (form: TeamRaceForm, side: 0 | 1) => form.boats.flatMap((b, i) => (b.side === side ? [i + 1] : []))

/** Give a team these places. Once it has three, the other team has the rest. Codes stay with their place. */
export function setPlaces(form: TeamRaceForm, side: 0 | 1, places: number[]): TeamRaceForm {
  const other = side ? 0 : 1
  const full = places.length === A_TEAM
  const rest = full ? otherPlaces(places) : placesOf(form, other)
  const boats = form.boats.map((b, i) => ({ ...b, side: places.includes(i + 1) ? side : rest.includes(i + 1) ? (other as 0 | 1) : null }))
  return { ...form, boats }
}

/** Tap a place: the team takes it, or gives it back if it was theirs. A team with three places takes no more. */
export function togglePlace(form: TeamRaceForm, side: 0 | 1, place: number): TeamRaceForm {
  const places = placesOf(form, side)
  if (places.includes(place)) return setPlaces(form, side, places.filter((p) => p !== place))
  return places.length < A_TEAM ? setPlaces(form, side, [...places, place]) : form
}

/** To save; null until every place is given. */
export function teamRaceInput(form: TeamRaceForm): TeamRaceInput | null {
  if (form.boats.some((b) => b.side == null)) return null
  const side = (i: 0 | 1) => ({
    boats: form.boats.flatMap((b, place) => (b.side === i ? [{ place: place + 1, code: b.code, points: b.code ? b.points : null }] : [])),
    added: form.added[i] || null,
  })
  return { sides: [side(0), side(1)], decided: form.decided, note: form.note.trim() || null }
}

/** One text for what's typed in. Things that don't change what would be saved don't change it. */
export const teamRaceText = (form: TeamRaceForm) =>
  JSON.stringify([
    form.boats.map((b) => [b.side, b.code, b.code ? b.points : null]),
    form.added.map((n) => n || null),
    form.decided,
    form.note.trim(),
  ])
