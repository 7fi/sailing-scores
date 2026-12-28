import type { Championship, ChampionshipHow, ChampionshipPerson } from '../types/api'

/** "2026–27" */
export const yearLabel = (year: number) => `${year}–${String((year + 1) % 100).padStart(2, '0')}`

export const personName = (p: ChampionshipPerson) => p.sailor?.name ?? p.team.schoolName

/** Where a championship stands, in a few words. A finished one's winner is `winner`. */
export function stateText(c: Pick<Championship, 'state' | 'total' | 'rows' | 'winner'>): string {
  const places = c.total ? `${c.total} places` : null
  switch (c.state) {
    case 'upcoming':
      return places ? `${places}, none taken yet` : 'Nobody has qualified yet'
    case 'qualifying':
      return !c.rows.length ? 'Qualifying has started' : places ? `${c.rows.length} of ${places} taken` : `${c.rows.length} in so far`
    case 'field':
      return 'Field set'
    case 'racing':
      return 'Being sailed'
    case 'final':
      return c.winner ? `${personName(c.winner)} won` : 'Final'
    case 'cancelled':
      return 'Called off'
    case 'missing':
      return 'No results here'
  }
}

/** "won the NEISA championship", for the middle of a sentence. */
export const howText = (how: ChampionshipHow[]) => how.map((h) => h.text).join(', ').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())
