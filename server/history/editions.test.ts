import { describe, expect, it } from 'vitest'
import { eventsAmong, type Edition } from './editions'

let id = 0
/** `hosts` by slug, which here is also how they're written. */
const made = (season: string, name: string, r: Partial<Omit<Edition, 'hosts'>> & { hosts?: string[] } = {}): Edition => ({
  id: ++id, season, slug: `r${id}`, name, type: 'intersectional', status: 'final', scoring: 'standard', singlehanded: false, participant: 'coed',
  startDate: `20${season.slice(1)}-${season[0] === 'f' ? '10-01' : '04-01'}`, keelboats: false, conferences: { NEISA: 5, MAISA: 5 }, ...r,
  hosts: (r.hosts ?? []).map((slug) => ({ slug, names: [slug] })),
})
/** Whether the second is found from the first, and the first from the second. */
const same = (a: Edition, b: Edition) => {
  const { others: of } = eventsAmong([a, b])
  expect(of(a.id).length).toBe(of(b.id).length)
  return of(a.id).length === 1
}
const brown = { hosts: ['brown'] }
const mit = { hosts: ['mit'] }

describe('eventsAmong', () => {
  it('follows a trophy whatever it was called', () => {
    expect(same(made('f27', 'Hoyt Trophy', brown), made('f12', 'Sherman Hoyt Trophy', brown))).toBe(true)
    expect(same(made('f27', 'Schell Trophy'), made('f19', '78th Professor Erwin Schell Trophy', mit))).toBe(true)
    expect(same(made('f26', 'The Victorian Urn Trophy', { participant: 'women' }), made('f11', 'Victorian Coffee Urn', { participant: 'women' }))).toBe(true)
    expect(same(made('f19', 'Emma Biagioni', { hosts: ['hope'] }), made('f14', 'Emma Biagoni Memorial Regatta', { hosts: ['hope'] }))).toBe(true)
    expect(same(made('f27', 'Harvard Invite', { hosts: ['harvard'] }), made('f22', 'Harvard Invitational', { hosts: ['harvard'] }))).toBe(true)
    expect(same(made('s19', 'Central Series Two'), made('s22', 'Central Series 2'))).toBe(true)
  })

  it('keeps apart what only sounds alike', () => {
    expect(same(made('f27', 'Jefferson Cup', { hosts: ['virginia'] }), made('f23', 'Jeff Simon Open', { hosts: ['uc-san-diego'] }))).toBe(false)
    expect(same(made('f26', 'Gavin D. Memorial', brown), made('f22', 'Savin Hill Invite', mit))).toBe(false)
    expect(same(made('f27', 'Mrs. Hurst', { hosts: ['dartmouth'] }), made('f26', 'Captain Hurst Bowl', { hosts: ['dartmouth'] }))).toBe(false)
    expect(same(made('f27', 'Lake Virginia Invitational', { hosts: ['rollins'] }), made('f13', 'Virginia Open', { hosts: ['virginia'] }))).toBe(false)
    expect(same(made('s27', "Women's Team Race", { scoring: 'team' }), made('s24', "Jen Harris Women's Team Race", { scoring: 'team' }))).toBe(false)
  })

  it('keeps apart the numbers, sides, days, boats and kinds of one name', () => {
    expect(same(made('f22', 'SAISA North Points #2'), made('f21', 'SAISA North Points #3'))).toBe(false)
    expect(same(made('f22', 'SAISA North Points #2'), made('f21', 'SAISA South Points #2'))).toBe(false)
    expect(same(made('s27', 'Rainier Cup JV'), made('s25', 'Rainier Cup'))).toBe(false)
    expect(same(made('s27', 'Buckeye IOR', { keelboats: true }), made('s23', 'Buckeye Invitational'))).toBe(false)
    expect(same(made('f27', 'Sugar Bowl'), made('f26', "Sugar Bowl Women's", { participant: 'women' }))).toBe(false)
    expect(same(made('s27', 'Yale Invite', { scoring: 'team' }), made('s26', 'Yale Invite'))).toBe(false)
    expect(same(made('f27', 'Stony Brook Fall', { hosts: ['stony-brook'] }), made('s23', 'Stony Brook Cup', { hosts: ['stony-brook'] }))).toBe(false)
  })

  it('takes more than a name several events a year go by', () => {
    const central = made('s27', 'Central 4 Fleet Race', { hosts: ['new-hampshire'] })
    expect(same(central, made('s22', 'Central Series Four', { hosts: ['tufts'] }))).toBe(true)
    // Another number, another time of year, and another conference's.
    expect(same(central, made('s25', 'Central Series Tufts', { hosts: ['tufts'] }))).toBe(false)
    expect(same(made('s26', 'Central Series', { hosts: ['bc'] }), made('f17', 'Central Series', { hosts: ['bc'] }))).toBe(false)
    expect(same(made('s26', 'Central Series', { conferences: { NEISA: 9 } }), made('s17', 'Central Series', { conferences: { MAISA: 9 } }))).toBe(false)
    expect(same(made('f26', 'SAISA Open', { hosts: ['eckerd'] }), made('s26', 'SAISA Open', { hosts: ['rollins'] }))).toBe(false)
  })

  it('goes from one name to the next', () => {
    // Boston College had it once, which alone says little about a "Hoyt Trophy" at Brown.
    const all = [made('f27', 'Hoyt Trophy', brown), made('f26', 'Sherman Hoyt Trophy', brown), made('f11', 'Sherman Hoyt Trophy', { hosts: ['bc'] })]
    expect(eventsAmong(all).others(all[0]!.id).map((e) => e.season)).toEqual(['f26', 'f11'])
    expect(same(all[0]!, all[2]!)).toBe(false)
  })

  it("doesn't mind when a coming one's boats aren't known yet", () => {
    expect(same(made('f27', 'Shields Trophy', { keelboats: null, status: 'scheduled' }), made('f26', 'Shields', { keelboats: true }))).toBe(true)
  })

  it('tells championships and the ACCs by what they are', () => {
    const spring = { type: 'conference_championship', conferences: { NEISA: 16 } } as const
    expect(same(made('s26', 'NEISA Open Team Race Championship/Fowle Trophy', { ...spring, scoring: 'team' }), made('s25', 'Fowle Trophy', { ...spring, scoring: 'team' }))).toBe(true)
    expect(same(made('s26', 'NEISA Open Fleet Race Championship', spring), made('s26'.replace('6', '5'), 'MAISA Open Fleet Race Championship', { ...spring, conferences: { MAISA: 16 } }))).toBe(false)
    expect(same(made('f26', 'Open Atlantic Coast Championship'), made('f10', 'Atlantic Coast Dinghies'))).toBe(true)
    expect(same(made('f26', 'Open Atlantic Coast Championship'), made('f24', 'Open Atlantic Coast Championship Round 1A'))).toBe(false)
    expect(same(made('f26', 'Open Atlantic Coast Championship'), made('f24', 'Atlantic Coast Tournament'))).toBe(false)
    expect(same(made('f26', 'Open Atlantic Coast Championship'), made('f24', "Women's Accs", { participant: 'women' }))).toBe(false)
  })

  it('picks one from each season, the best by name and then by time of year, newest first', () => {
    const now = made('s27', 'Oberg Trophy', mit)
    const exact = made('f26', 'Oberg Trophy', mit)
    const others = [made('f26', 'Rudolph Oberg Trophy', mit), made('s27', 'Oberg Trophy (Sunday)', mit), made('s24', 'Oberg', mit)]
    const early = made('s25', 'Oberg Trophy', { ...mit, startDate: '2025-02-20' })
    const near = made('s25', 'Oberg Trophy', { ...mit, startDate: '2025-04-05' })
    expect(eventsAmong([now, exact, ...others, early, near]).others(now.id).map((e) => e.id)).toEqual([exact.id, near.id, others[2]!.id])
  })

  it('knows a big event', () => {
    const all = [made('f26', 'Open Atlantic Coast Championship'), made('s26', 'SAISA Open Fleet Race Championship', { type: 'conference_championship' }), made('f26', 'Danmark Trophy')]
    expect(all.map((e) => eventsAmong(all).isBig(e.id))).toEqual([true, true, false])
  })
})
