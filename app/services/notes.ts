/** Private notes on a team's sailors, for its managers (server/db/queries/coachNotes.ts). */
import type { CoachNotes, NotedSailor } from '~~/shared/types/api'
import type { CoachNoteInput } from '~~/shared/validation/schemas'

const notesPath = (team: string, sailor: string) => `/api/manage/teams/${team}/sailors/${sailor}/notes`

export const useCoachNotes = (team: string, sailor: string) => useFetch<CoachNotes>(notesPath(team, sailor))

/** The team's sailors the user can read notes on. */
export const useNotedSailors = (team: string) => useFetch<NotedSailor[]>(`/api/manage/teams/${team}/noted-sailors`)

/** Save a new note, or with an id change one of the user's own. */
export const saveNote = (team: string, sailor: string, id: number | null, body: CoachNoteInput) =>
  id === null ? $fetch(notesPath(team, sailor), { method: 'POST', body }) : $fetch(`${notesPath(team, sailor)}/${id}`, { method: 'PUT', body })

export const deleteNote = (team: string, sailor: string, id: number) => $fetch(`${notesPath(team, sailor)}/${id}`, { method: 'DELETE' })
