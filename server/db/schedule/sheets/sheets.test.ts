import { describe, expect, it } from 'vitest'
import { parseTabs } from '../fetch'
import { currentTabs, readTab, tabPeriod } from '../sources'

// Laid out as the sheets are, with events and teams made up. Personal data is where the sheets have it, to check it's not read.
const rows = (text: string) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()))
const tab = (source: Parameters<typeof readTab>[0]['source'], name: string) => ({ source, gid: '1', name })
const teams = (e: { teams: { code: string; boat: number; status: string; conference: string | null }[] } | undefined, status: string) =>
  e?.teams.filter((t) => t.status === status).map((t) => `${t.conference} ${t.code} ${t.boat}`)

describe('ICSA', () => {
  const HEAD = '| WEEK | DATE | DROP DEADLINE | EVENT | TYPE | FORMAT | REPORT TIME | NOTES | | BERTHS | | Scheduled | Alternates | Drops | Late | No Show'
  it('reads a block of rows for each event', () => {
    const events = readTab(
      tab('icsa', '2027 Schedule'),
      rows(`2027 INTERCONFERENCE | | | |
${HEAD}
| 10 | Mar 13-14 | 1 Month | Blue Cup | Cross Regional | Open Team Race | 10:30 AM Sat 9:30 AM Sun | FJs | | MA | 2 | KP, NA | GTN | COR 2/20 | |
| | | | RANKING | | | | | | MC | 1 | | | | |
| | | | WA | | | | | | SA | 1 | COC2 | | | ECK |
| | | | USF | | | | | Open Berths: 1 | | | | | | |
| | | | | | | | | | | | | | | |
| 11 | X | 1 Month | Undated Cup | Regional | Open Fleet Race | | | | MA | 4 | COL | | | |
| 11 | Mar 20-21 | 1 Month | Red Trophy @ BC | Regional | Open Fleet Race | 9:00 AM | | CANCELED | NE | 2 | BU | | | |`),
    )
    expect(events.map((e) => [e.name, e.host, e.start, e.cancelled])).toEqual([
      ['Blue Cup', 'USF', '2027-03-13', false],
      ['Red Trophy', 'BC', '2027-03-20', true],
    ])
    const blue = events[0]!
    expect(blue).toMatchObject({ racing: 'team', women: true, report: '10:30', reportLater: '09:30', deadline: '2027-02-13', deadlineText: '1 Month', open: 1, type: 'cross_regional' })
    expect(blue.berths).toEqual([{ conference: 'MAISA', berths: 2 }, { conference: 'MCSA', berths: 1 }, { conference: 'SAISA', berths: 1 }])
    expect(teams(blue, 'scheduled')).toEqual(['MAISA KP 1', 'MAISA NA 1', 'SAISA COC 2'])
    expect(teams(blue, 'alternate')).toEqual(['MAISA GTN 1'])
    expect(teams(blue, 'dropped')).toEqual(['MAISA COR 1', 'SAISA ECK 1'])
    expect(blue.teams.find((t) => t.code === 'COR')?.droppedOn).toBe('2027-02-20')
    // The undated one's teams aren't taken for the event's above or below it.
    expect(teams(events[1], 'scheduled')).toEqual(['NEISA BU 1'])
  })

  it('refuses a sheet with a column gone', () => {
    expect(() => readTab(tab('icsa', '2027 Schedule'), rows(HEAD.replace('REPORT TIME', 'TIME')))).toThrow('no column called REPORT TIME')
  })
})

describe('a row for each event', () => {
  it("reads SAISA's, where merged cells count for the rows below and teams past the last berth wait", () => {
    const events = readTab(
      tab('saisa', '2027 Spring Schedule'),
      rows(`Date(s): | Event: | Host: | CR/R/F: | Grade: | SAISA Berths: | Report Time: | Drop Deadline: | Notes: | Boats: | 1 | 2 | 3 | 4 | | Drops (No Penalty): | Late Drops (Penalty): | No Shows (Penalty):
| WEEKEND 1 | | | | | | | | | | | | | | | |
Feb 20-21 | Palm Bowl | ECK | R | 3 | 2 | 9:00 AM | 2 Weeks | Open Fleet Race. 2 Divisions | FJs | USF | COC | MIA | TUL | | ROL 2/1 | |
| Palm Bowl Women's | | R | 3 | 2 | 9:00 AM | | Women's Fleet Race | FJs | USF | | | | | | |
| WEEKEND 2 | | | | | | | | | | | | | | | |
| No Date Regatta | ROL | F | | 2 | | | | | USF | | | | | | |`),
    )
    expect(events.map((e) => [e.name, e.host, e.start, e.deadline, e.women])).toEqual([
      ['Palm Bowl', 'ECK', '2027-02-20', '2027-02-06', false],
      ["Palm Bowl Women's", 'ECK', '2027-02-20', '2027-02-06', true],
    ])
    expect(teams(events[0], 'scheduled')).toEqual(['SAISA USF 1', 'SAISA COC 1', 'SAISA TUL 1'])
    expect(teams(events[0], 'alternate')).toEqual(['SAISA MIA 1'])
    expect(teams(events[0], 'dropped')).toEqual(['SAISA ROL 1'])
  })

  it("reads NEISA's, with a column of times for each day and the usual ones said above", () => {
    const events = readTab(
      tab('neisa', 'Spring 2027'),
      rows(`Report Times are 10:30am Sat; 9:30am Sunday unless noted | | | | | | | | | |
DATE | REGATTA | HOST | CLASSIFICATION | CSR | SAT | SUN | BOATS | NOTES | BERTHS | 1 | 2 | ALTERNATES | DROPS
Mar 20-21 | Green Trophy | TUF | Regional | 3 | | | Larks | | 2 | BC | BU | H | Y
Mar 27-28 | White Cup | BR | Regional | 3 | 12:00 PM | 9:00 AM | FJs | | 2 | BC | | |`),
    )
    expect(events.map((e) => [e.report, e.reportLater])).toEqual([['10:30', '09:30'], ['12:00', '09:00']])
    expect(teams(events[0], 'alternate')).toEqual(['NEISA H 1'])
    expect(teams(events[0], 'dropped')).toEqual(['NEISA Y 1'])
  })
})

describe('MCSA', () => {
  it('reads nine rows for each event, but not who to write to', () => {
    const events = readTab(
      tab('mcsa', '2027 Schedule'),
      rows(`Weekend | EVENT/HOST | DROP DEADLINE | TYPE | Host Contact | Location | BERTHS | | | | WAITLIST | LATE ENTRY | LATE DROP | NO SHOW
10 | Lake Cup @ WIS | 3/21 | REGIONAL | Pat Example pat@example.edu | Hoofers, Madison | Berth 1 | MICH | Berth 10 | OSU2 | PUR | | ND |
| | | | | | Berth 2 | MICH | Berth 11 | | | | |
| DATE | RANKING | FORMAT | NOR & SI | | Berth 3 | | | | | | |
| April 3-4 | 4 | Open Fleet; 420 | NOR | | Berth 4 | MSU | | | | | |`),
    )
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ name: 'Lake Cup', host: 'WIS', start: '2027-04-03', deadline: '2027-03-21', racing: 'fleet', type: 'regional', berths: [{ conference: 'MCSA', berths: 6 }] })
    expect(teams(events[0], 'scheduled')).toEqual(['MCSA MICH 1', 'MCSA MICH 2', 'MCSA MSU 1', 'MCSA OSU 2'])
    expect(teams(events[0], 'alternate')).toEqual(['MCSA PUR 1'])
    expect(teams(events[0], 'dropped')).toEqual(['MCSA ND 1'])
    expect(JSON.stringify(events)).not.toContain('example')
  })
})

describe('PCCSC', () => {
  it('reads a column for each event, with how many boats each school has in', () => {
    const events = readTab(
      tab('pccsc', 'SPRING 2027'),
      rows(`Date | | Jan 23-24 | | Feb 6-7
Host | | UCSD @ MBYC | | UW
Event | | Surf Open | Surf JV | Rain Cup
Grade | | 3 | |
Boats/Notes | | BYOB - FJ. Open FR. 2 Div. | | Provided. Open TR.
Drop Deadline | | 1/9 | |
UC Santa Barbara | PCCSC South | 2 | 1 | 2nd Alternate
Stanford | PCCSC North | 1 | Declined | 0 - Dropped
Names / Sail #'s | | Pat Example 12 | |`),
    )
    expect(events.map((e) => [e.name, e.host, e.place, e.start, e.racing])).toEqual([
      ['Surf Open', 'UCSD', 'MBYC', '2027-01-23', 'fleet'],
      ['Surf JV', 'UCSD', 'MBYC', '2027-01-23', 'fleet'],
      ['Rain Cup', 'UW', null, '2027-02-06', 'team'],
    ])
    expect(teams(events[0], 'scheduled')).toEqual(['PCCSC UCSB 1', 'PCCSC UCSB 2', 'PCCSC STAN 1'])
    expect(teams(events[2], 'alternate')).toEqual(['PCCSC UCSB 1'])
    expect(teams(events[2], 'dropped')).toEqual(['PCCSC STAN 1'])
    expect(JSON.stringify(events)).not.toContain('Example')
  })
})

describe('tabs', () => {
  it('finds them in the page of a sheet', () => {
    const page = String.raw`items.push({name: "2027 Schedule", pageUrl: "https:\/\/docs.google.com\/x\/htmlview\/sheet?headers\x3dtrue&gid=12", gid: "12"});
items.push({name: "2027 Sloop\/Offshore Schedule", pageUrl: "https:\/\/docs.google.com\/x?gid\x3d34", gid: "34"});`
    expect(parseTabs(page)).toEqual([{ gid: '12', name: '2027 Schedule' }, { gid: '34', name: '2027 Sloop/Offshore Schedule' }])
  })

  it('knows which are schedules, and when each is over', () => {
    expect(tabPeriod({ source: 'icsa', name: '2027 Schedule' })).toMatchObject({ from: '2027-01-01', to: '2028-01-31' })
    expect(tabPeriod({ source: 'maisa', name: 'FALL 2027 MAISA Schedule 3rd Draft' })).toMatchObject({ from: '2027-08-01', to: '2027-12-31', fall: true })
    expect(tabPeriod({ source: 'icsa', name: 'Team Contact Master' })).toBeNull()
    const tabs = ['SPRING 2027', 'FALL 2026', 'Fall 2025'].map((name) => tab('pccsc', name))
    expect(currentTabs(tabs, '2027-01-02').map((t) => t.name)).toEqual(['SPRING 2027', 'FALL 2026'])
    expect(currentTabs(tabs, '2027-02-02').map((t) => t.name)).toEqual(['SPRING 2027'])
  })
})
