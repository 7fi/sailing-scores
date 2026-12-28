/**
 * How teams and sailors get into the ICSA national championships, year by year, and where each rule was read.
 * A school year goes by its fall: 2026 is fall 2026 and spring 2027. For a new year, add it to RULES below.
 *
 * Two systems so far:
 * - Through fall 2019, every place belonged to a conference, in proportion to its schools, and went down the
 *   order of finish at its championship.
 * - Since fall 2021, conference champions (and runners-up, in fleet racing) have places of their own, and a
 *   selection committee picks the rest.
 *
 * Nothing here is worked out from who sailed. Where no source was found the year is left out, or the conference
 * is, and the page then says who was there without saying how they got in.
 */
import { CONFERENCES, type ChampionshipKey, type Conference, type ConferencePlaces } from './names'

export interface Source {
  title: string
  url: string
}

export interface ChampionshipRule {
  /** Places that go down the order of finish at each conference's championship. */
  places: ConferencePlaces
  /** Places a selection committee gives out. */
  atLarge?: number
  /** The day the committee's choices come out. */
  announced?: string
  /** A regatta for several conferences that also gives places to its first finishers. */
  cup?: { name: string; places: number }
  /** One place for each conference, which decides itself who gets it. */
  conferencesChoose?: boolean
  /** Anyone could enter. */
  openEntry?: boolean
  /** Places in the final for each semifinal's first finishers. */
  through?: number
  sources: Source[]
}

const DOCS = 'https://collegesailing.org/documents'
const allocation = (year: number, file: string): Source => ({ title: `${year} championship allocations`, url: `${DOCS}/ICSA_Documentation/${file}` })
const ALLOCATIONS = {
  2012: allocation(2012, '2012_ICSA_Championship_Allocations-revised.pdf'),
  2013: allocation(2013, '2013_ICSA_Allocations.pdf'),
  2014: allocation(2014, '2014_ICSA_Championship_Allocations.pdf'),
  2015: allocation(2015, '2015_ICSA_Championship_Allocations.pdf'),
  2016: allocation(2016, '2016_Allocations.pdf'),
  2017: allocation(2017, '2017_ICSA_Championship_Allocations_amended_3.30.pdf'),
  2018: allocation(2018, 'ALLOCATION_FOR_2018_ICSA_CHAMPIONSHIP.pdf'),
}
const news = (title: string, slug: string): Source => ({ title, url: `https://collegesailing.org/news/article/${slug}` })
const SELECTION_GUIDE: Source = { title: 'Selection criteria, 2021–22', url: `${DOCS}/ICSA-Nationals-Selection-Criteria-Guide.pdf` }
const CONDITIONS_2023: Source = { title: 'Championship conditions, May 2023', url: `${DOCS}/2023-ICSA-Conditions.pdf` }
const CONDITIONS_2025: Source = { title: 'Championship conditions, May 2025', url: `${DOCS}/05-2025-ICSA-Championship-Conditions.pdf` }
const KENNEDY_2026: Source = { title: '2026 Kennedy Cup notice of race', url: 'https://scores.collegesailing.org/f26/kennedy-cup/notices/notice-race.pdf' }

/** The allocations list the conferences in this order. */
const each = (...n: [number, number, number, number, number, number, number]): ConferencePlaces =>
  Object.fromEntries(CONFERENCES.map((c, i) => [c, n[i]]))
const allotted = (source: Source, places: ConferencePlaces, more: Partial<ChampionshipRule> = {}): ChampionshipRule => ({ places, sources: [source], ...more })
/** `n` places for each conference's top finishers, and the committee picks the rest. */
const selected = (conferences: readonly Conference[], n: number, atLarge: number, sources: Source[], more: Partial<ChampionshipRule> = {}): ChampionshipRule => ({
  places: Object.fromEntries(conferences.map((c) => [c, n])),
  atLarge,
  sources,
  ...more,
})

/** Two more places go to the biggest conferences, which were the same three every year (the 2015 conditions). */
const MATCH_RACE = each(2, 1, 2, 1, 1, 2, 1)
/** NWICSA's schools sail in PCCSC's championships from 2021, and SEISA's champions had no place of their own at first. */
const FIVE = ['MAISA', 'MCSA', 'NEISA', 'PCCSC', 'SAISA'] as const
const SIX = [...FIVE, 'SEISA'] as const
const semifinals = { through: 9 }

/** The rules of the May 2023 and May 2025 conditions, which give the same places. */
const fall = (sources: Source[]) => ({
  'open-singlehanded': selected(SIX, 1, 12, sources),
  'womens-singlehanded': selected(SIX, 1, 12, sources),
  'match-race': selected(SIX, 1, 4, sources),
})
const spring = (sources: Source[], announced: { team?: string; fleet?: string } = {}) => ({
  'open-team-race': selected(SIX, 1, 10, sources, { announced: announced.team }),
  'womens-team-race': selected(SIX, 1, 6, sources, { announced: announced.team }),
  'womens-fleet-race': selected(SIX, 2, 24, sources, { announced: announced.fleet, ...semifinals }),
  'open-fleet-race': selected(SIX, 2, 24, sources, { announced: announced.fleet, ...semifinals }),
})

export const RULES: Record<number, Partial<Record<ChampionshipKey, ChampionshipRule>>> = {
  // In women's fleet racing in 2012 and 2013, nine of these places were straight into the final.
  2011: {
    'open-fleet-race': allotted(ALLOCATIONS[2012], each(8, 5, 8, 2, 4, 5, 4), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2012], each(3, 2, 3, 1, 1, 2, 2)),
    'womens-fleet-race': allotted(ALLOCATIONS[2012], each(7, 4, 7, 2, 3, 2, 2), semifinals),
  },
  2012: {
    'open-singlehanded': allotted(ALLOCATIONS[2012], each(4, 2, 4, 1, 2, 3, 2)),
    'womens-singlehanded': allotted(ALLOCATIONS[2012], each(5, 3, 4, 1, 2, 1, 2)),
    'match-race': allotted(ALLOCATIONS[2012], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2013], each(8, 6, 8, 2, 3, 6, 3), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2013], each(3, 2, 3, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2013], each(6, 3, 9, 2, 3, 2, 2), semifinals),
  },
  2013: {
    'open-singlehanded': allotted(ALLOCATIONS[2013], each(4, 2, 4, 1, 2, 3, 2)),
    'womens-singlehanded': allotted(ALLOCATIONS[2013], each(4, 2, 6, 1, 2, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2013], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2014], each(8, 5, 9, 2, 4, 6, 2), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2014], each(4, 2, 4, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2014], each(6, 3, 8, 2, 3, 4, 2), semifinals),
  },
  2014: {
    'open-singlehanded': allotted(ALLOCATIONS[2014], each(4, 3, 4, 1, 2, 3, 1)),
    'womens-singlehanded': allotted(ALLOCATIONS[2014], each(4, 2, 6, 1, 2, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2014], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2015], each(9, 5, 8, 2, 4, 5, 3), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2015], each(4, 2, 4, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2015], each(6, 4, 8, 2, 4, 3, 1), semifinals),
  },
  2015: {
    'open-singlehanded': allotted(ALLOCATIONS[2015], each(4, 3, 4, 1, 2, 3, 1)),
    'womens-singlehanded': allotted(ALLOCATIONS[2015], each(4, 2, 5, 1, 3, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2015], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2016], each(9, 5, 9, 2, 4, 5, 2), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2016], each(4, 2, 4, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2016], each(9, 3, 11, 2, 5, 4, 2), semifinals),
  },
  2016: {
    'open-singlehanded': allotted(ALLOCATIONS[2016], each(4, 3, 4, 1, 2, 3, 1)),
    'womens-singlehanded': allotted(ALLOCATIONS[2016], each(5, 1, 5, 1, 3, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2016], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2017], each(9, 5, 9, 2, 4, 5, 2), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2017], each(4, 2, 4, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2017], each(9, 4, 10, 2, 4, 5, 2), semifinals),
  },
  2017: {
    'open-singlehanded': allotted(ALLOCATIONS[2017], each(4, 3, 4, 1, 2, 3, 1)),
    'womens-singlehanded': allotted(ALLOCATIONS[2017], each(5, 2, 5, 1, 2, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2017], MATCH_RACE),
    'open-fleet-race': allotted(ALLOCATIONS[2018], each(9, 5, 8, 2, 4, 5, 3), semifinals),
    'open-team-race': allotted(ALLOCATIONS[2018], each(4, 2, 4, 1, 2, 2, 1)),
    'womens-fleet-race': allotted(ALLOCATIONS[2018], each(9, 4, 11, 2, 4, 4, 2), semifinals),
  },
  2018: {
    'open-singlehanded': allotted(ALLOCATIONS[2018], each(5, 2, 4, 1, 2, 3, 1)),
    'womens-singlehanded': allotted(ALLOCATIONS[2018], each(4, 2, 6, 1, 2, 2, 1)),
    'match-race': allotted(ALLOCATIONS[2018], MATCH_RACE),
    'open-fleet-race': allotted(news('2019 coed allocations', 'the-final-countdown'), each(9, 5, 9, 2, 4, 5, 2), semifinals),
    'womens-fleet-race': allotted(
      news("2019 women's allocations", 'womens-semifinals-is-mostly-set-with-coed-qualifiers-looming'),
      each(9, 3, 11, 2, 4, 4, 3),
      semifinals,
    ),
  },
  2020: {
    'open-singlehanded': {
      places: {},
      openEntry: true,
      sources: [{ title: 'College nationals in spring 2021', url: 'https://www.sailingscuttlebutt.com/2021/04/13/five-college-nationals-set-for-spring-2021/' }],
    },
    'womens-singlehanded': {
      places: {},
      openEntry: true,
      sources: [{ title: 'College nationals in spring 2021', url: 'https://www.sailingscuttlebutt.com/2021/04/13/five-college-nationals-set-for-spring-2021/' }],
    },
  },
  2021: {
    'open-singlehanded': selected(FIVE, 1, 13, [SELECTION_GUIDE]),
    'womens-singlehanded': selected(FIVE, 1, 13, [SELECTION_GUIDE]),
    'match-race': selected(FIVE, 1, 5, [SELECTION_GUIDE]),
    'open-team-race': selected(FIVE, 1, 11, [SELECTION_GUIDE]),
    'womens-team-race': selected(FIVE, 1, 7, [SELECTION_GUIDE]),
    'womens-fleet-race': selected(FIVE, 2, 26, [SELECTION_GUIDE], semifinals),
    'open-fleet-race': selected(FIVE, 2, 26, [SELECTION_GUIDE], semifinals),
  },
  2022: {
    'open-singlehanded': selected(FIVE, 1, 13, [news('Fall 2022 fields', '2022-fall-national-championship-fields-are-set')]),
    'womens-singlehanded': selected(FIVE, 1, 13, [news('Fall 2022 fields', '2022-fall-national-championship-fields-are-set')]),
    'match-race': selected(FIVE, 1, 5, [news('Fall 2022 fields', '2022-fall-national-championship-fields-are-set')]),
    ...spring([CONDITIONS_2023]),
  },
  2023: { ...fall([CONDITIONS_2023]), ...spring([CONDITIONS_2023]) },
  2024: { ...fall([CONDITIONS_2023]), ...spring([CONDITIONS_2025]) },
  2025: { ...fall([CONDITIONS_2025]), ...spring([CONDITIONS_2025]) },
  2026: {
    ...fall([CONDITIONS_2025]),
    sloop: { places: {}, conferencesChoose: true, cup: { name: 'McMillan Cup', places: 2 }, sources: [KENNEDY_2026] },
    // The Tuesdays after spring weekends 11 and 13 (the conditions' appendix A, 1.14 to 1.16).
    ...spring([CONDITIONS_2025], { team: '2027-04-20', fleet: '2027-05-04' }),
  },
}

/** Championships that were called off, which otherwise look like ones this site has no results for. */
export const CANCELLED: { year: number; keys: ChampionshipKey[]; why: string; source: Source }[] = [
  {
    year: 2019,
    keys: ['open-team-race', 'womens-fleet-race', 'open-fleet-race'],
    why: 'Called off with the rest of spring 2020 because of COVID-19.',
    source: { title: 'College nationals in spring 2021', url: 'https://www.sailingscuttlebutt.com/2021/04/13/five-college-nationals-set-for-spring-2021/' },
  },
  { year: 2020, keys: ['match-race'], why: 'Not sailed that year.', source: { title: 'Match race championships', url: 'https://collegesailing.org/championships/match-race' } },
]
