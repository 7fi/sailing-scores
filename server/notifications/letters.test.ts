import { describe, expect, it } from 'vitest'
import type { ClaimFact, EventFact, FeedbackFact, PlaceFact, RequestFact, ResultFact } from '../db/queries/notifications'
import { letterText } from '../email/letter'
import { claimsLetter, feedbackLetter, names, practicesLetter, resultsLetter, rostersLetter } from './letters'
import { addressed } from './job'
import { readUnsubscribeToken } from './unsubscribe'

const site = 'https://x.org'
const clock = { now: new Date('2026-12-07T15:00:00Z'), timeZone: 'America/New_York' }

const result = (over: Partial<ResultFact> = {}): ResultFact => ({
  regattaId: 1, regatta: 'Admiral Moore Trophy', season: 'f26', slug: 'moore', startDate: '2026-12-05', endDate: '2026-12-06', teamId: 5,
  school: 'Northeastern', entryName: 'Huskies 2', singlehanded: false, of: 18, position: 3, record: null, divisions: [{ division: 'A', position: 1 }], sailors: ['Jane Doe'], ...over,
})

describe('names', () => {
  it('lists a few, and counts the rest', () => {
    expect(names([])).toBe('')
    expect(names(['Ann'])).toBe('Ann')
    expect(names(['Ann', 'Bo'])).toBe('Ann and Bo')
    expect(names(['Ann', 'Bo', 'Cy'])).toBe('Ann, Bo and Cy')
    expect(names(['Ann', 'Bo', 'Cy', 'Di', 'Ed'])).toBe('Ann, Bo and 3 others')
  })
})

describe('results', () => {
  it('say what happened in the subject', () => {
    expect(resultsLetter('followed', [result()], site).subject).toBe('Jane Doe: 3rd of 18 at the Admiral Moore Trophy')
    expect(resultsLetter('own', [result()], site).subject).toBe('Your results: 3rd of 18 at the Admiral Moore Trophy')
    expect(resultsLetter('followed', [result({ regatta: 'The Moody' })], site).subject).toBe('Jane Doe: 3rd of 18 at The Moody')
  })
  it('of two sailors in one boat are one item', () => {
    const letter = resultsLetter('followed', [result({ sailors: ['Jane Doe', 'Bob Lee'] })], site)
    expect(letter.subject).toBe('Jane Doe and Bob Lee: 3rd of 18 at the Admiral Moore Trophy')
    expect(letter.sections).toEqual([
      { heading: 'Admiral Moore Trophy, Dec 5–6', items: [{ title: 'Jane Doe and Bob Lee', url: `${site}/f26/moore`, lines: ['Northeastern 2: 3rd of 18', '1st in A division'] }] },
    ])
  })
  it('of two teams at one regatta are one email', () => {
    const letter = resultsLetter('followed', [result(), result({ teamId: 6, school: 'Brown', entryName: 'Bears', position: 9, sailors: ['Bob Lee'] })], site)
    expect(letter.subject).toBe('Results for Jane Doe and Bob Lee at the Admiral Moore Trophy')
    expect(letter.sections).toHaveLength(1)
    expect(letter.sections![0]!.items.map((i) => i.title)).toEqual(['Jane Doe', 'Bob Lee'])
  })
  it('of a weekend are one digest', () => {
    const letter = resultsLetter('followed', [result(), result({ regattaId: 2, regatta: 'Harvard Open', slug: 'open' })], site)
    expect(letter.subject).toBe('Results for Jane Doe at 2 regattas')
    expect(letter.sections!.map((s) => s.heading)).toEqual(['Admiral Moore Trophy, Dec 5–6', 'Harvard Open, Dec 5–6'])
    expect(letter.button!.url).toBe(`${site}/following`)
  })
  it('in team racing give the record, and leave out what is missing', () => {
    const letter = resultsLetter('own', [result({ divisions: [], record: { wins: 9, losses: 4, ties: 0 }, entryName: 'Huskies' })], site)
    expect(letter.sections![0]!.items[0]).toMatchObject({ title: 'Northeastern: 3rd of 18', lines: ['9–4 in team races'] })
    expect(resultsLetter('own', [result({ position: null })], site).subject).toBe('Your results at the Admiral Moore Trophy')
  })
  it("of a singlehanded regatta leave out which of the school's boats it was", () => {
    const letter = resultsLetter('own', [result({ divisions: [], singlehanded: true, position: 1 })], site)
    expect(letter.sections![0]!.items[0]).toMatchObject({ title: 'Northeastern: 1st of 18', lines: [] })
  })
})

const team = { slug: 'neu', schoolName: 'Northeastern', conference: 'NEISA' }
const practice = (id: number, startDate: string, over: Partial<EventFact> = {}): EventFact => ({
  id, title: 'Practice', startDate, endDate: startDate, startTime: '15:30', endTime: '18:00', location: 'Boathouse', team, ...over,
})

describe('practices', () => {
  it('ask about one by name', () => {
    const letter = practicesLetter([practice(7, '2026-12-10')], site, clock)
    expect(letter.subject).toBe('Are you going? Practice, Thu Dec 10')
    expect(letter.sections![0]!.items).toEqual([{ title: 'Practice', url: `${site}/hub/neu/events/7`, lines: ['Thu Dec 10 · 3:30–6 pm · Boathouse'] }])
    expect(letter.button).toEqual({ label: 'Answer', url: `${site}/hub/neu/events/7` })
  })
  it('remind about tomorrow', () => {
    const letter = practicesLetter([practice(7, '2026-12-08')], site, clock)
    expect(letter.subject).toBe('Are you going tomorrow? Practice, Tue Dec 8')
    expect(letterText(letter)).toContain('Tomorrow, Tue Dec 8 · 3:30–6 pm')
  })
  it('go by the day it is for the team', () => {
    // 1:00 on the 8th in New York is still the 7th in California.
    const night = { ...clock, now: new Date('2026-12-08T06:00:00Z') }
    const west = { slug: 'stanford', schoolName: 'Stanford', conference: 'PCCSC' }
    expect(practicesLetter([practice(7, '2026-12-08', { team: west })], site, night).subject).toBe('Are you going tomorrow? Practice, Tue Dec 8')
    expect(practicesLetter([practice(7, '2026-12-08')], site, night).subject).toBe('Are you going? Practice, Tue Dec 8')
  })
  it('say so when a manager is asking again', () => {
    const letter = practicesLetter([practice(7, '2026-12-08')], site, clock, true)
    expect(letter.subject).toBe('Reminder: are you going tomorrow? Practice, Tue Dec 8')
    expect(letter.intro).toEqual(["Northeastern is still waiting to hear if you're going."])
  })
  it('repeated 20 times are one email', () => {
    const letter = practicesLetter(Array.from({ length: 20 }, (_, i) => practice(i + 1, `2026-12-${String(i + 10)}`)), site, clock)
    expect(letter.subject).toBe('Are you going? 20 practices, Dec 10–29')
    expect(letter.sections![0]!.items).toHaveLength(13)
    expect(letter.sections![0]!.items.at(-1)!.title).toBe('And 8 more practices')
    expect(letter.button!.url).toBe(`${site}/hub/neu`)
  })
  it('of two teams are kept apart', () => {
    const letter = practicesLetter([practice(1, '2026-12-10'), practice(2, '2026-12-11', { team: { slug: 'bu', schoolName: 'BU', conference: 'NEISA' } })], site, clock)
    expect(letter.sections!.map((s) => s.heading)).toEqual(['Northeastern', 'BU'])
    expect(letter.button).toBeUndefined()
  })
})

const rostered = (id: number, startDate: string, over: Partial<PlaceFact> = {}): PlaceFact => ({ ...practice(id, startDate), place: null, listed: true, ...over })
const open = { title: 'Harvard Open', endDate: '2026-12-13' }

it('rosters name the event', () => {
  expect(rostersLetter([rostered(3, '2026-12-12', open)], site, clock).subject).toBe("You're on the roster: Harvard Open, Dec 12–13")
  expect(rostersLetter([rostered(3, '2026-12-12'), rostered(4, '2026-12-19')], site, clock).subject).toBe("You're on the roster for 2 team events, Dec 12–19")
})

describe('lineups', () => {
  it('say which seat', () => {
    const letter = rostersLetter([rostered(3, '2026-12-12', { ...open, place: 'A skipper' })], site, clock)
    expect(letter.subject).toBe("You're in the lineup: A skipper, Harvard Open, Dec 12–13")
    expect(letter.intro).toEqual(['Northeastern put you in the lineup of:'])
    expect(letter.sections![0]!.items[0]!.lines!.at(-1)).toBe('A skipper')
  })
  it('count when there are several', () => {
    const letter = rostersLetter([rostered(3, '2026-12-12', { place: 'A crew' }), rostered(4, '2026-12-19', { place: 'Reserve' })], site, clock)
    expect(letter.subject).toBe("You're in 2 lineups, Dec 12–19")
  })
  it('say when someone was taken out', () => {
    const letter = rostersLetter([rostered(3, '2026-12-12', { ...open, listed: false })], site, clock)
    expect(letter.subject).toBe("You're not in the lineup any more: Harvard Open, Dec 12–13")
    expect(letter.intro).toEqual(['Northeastern changed the lineup of:'])
  })
  it('are one email when several change', () => {
    const letter = rostersLetter([rostered(3, '2026-12-12', { place: 'Reserve' }), rostered(4, '2026-12-19', { listed: false })], site, clock)
    expect(letter.subject).toBe('Your place has changed at 2 team events, Dec 12–19')
    expect(letter.sections![0]!.items.map((i) => i.lines!.at(-1))).toEqual(['Reserve', "You're not in the lineup any more"])
  })
})

describe('claims', () => {
  const claim = (id: number, outcome: ClaimFact['outcome'], name = 'Jane Doe'): ClaimFact => ({
    id, outcome, sailor: { slug: 'jane', name, gradYear: 2027, school: 'Northeastern' }, by: { name: 'Janie\nDoe', email: 'jane@x.org' },
  })
  it('say what was decided', () => {
    expect(claimsLetter([claim(1, 'approved')], site).subject).toBe('Your claim on Jane Doe was approved')
    expect(claimsLetter([claim(1, 'rejected')], site).subject).toBe('Your claim on Jane Doe was declined')
  })
  it('say who is waiting', () => {
    const letter = claimsLetter([claim(1, null)], site)
    expect(letter.subject).toBe('Sailor claim to review: Jane Doe')
    expect(letterText(letter)).toContain('- Jane Doe (Northeastern, class of 2027)\n  Claimed by Janie Doe, jane@x.org\n')
  })
  it('of both sorts are one email', () => {
    const letter = claimsLetter([claim(1, 'approved'), claim(2, null, 'Bob Lee'), claim(3, null, 'Cy Orr')], site)
    expect(letter.subject).toBe('Your claim on Jane Doe was approved. 2 sailor claims to review')
    expect(letter.sections![0]!.items).toHaveLength(2)
  })
})

it('every notification can be stopped, from the email and from the mail program', () => {
  const options = { clock, site, siteName: 'Scores', secret: 's3cret', send: async () => {}, push: null }
  const email = addressed(resultsLetter('followed', [result()], site), { id: 'ann', email: 'ann@x.org' }, 'followed_results', options)
  const url = email.headers!['List-Unsubscribe']!.slice(1, -1)
  expect(email.headers).toEqual({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
  expect(email.text).toContain(`Stop these emails: ${url}`)
  expect(email.html).toContain(`href="${url}"`)
  expect(readUnsubscribeToken(new URL(url).searchParams.get('token'), 's3cret', clock.now)).toEqual({ userId: 'ann', kind: 'followed_results' })
})

describe('requests to manage a team', () => {
  const request = (id: number, outcome: RequestFact['outcome'], note = ''): RequestFact => ({
    id, outcome, role: 'coach', note, team: { slug: 'brown', schoolName: 'Brown' }, by: { name: 'Ann Lee', email: 'ann@brown.edu' },
  })
  it('says what was decided, and where to go', () => {
    const yes = claimsLetter([], site, [request(1, 'approved')])
    expect(yes.subject).toBe('Your request to manage Brown was approved')
    expect(yes.button?.url).toBe(`${site}/hub/brown/manage`)
    const no = claimsLetter([], site, [request(1, 'rejected')])
    expect(no.subject).toBe('Your request to manage Brown was turned down')
    expect(no.button).toBeUndefined()
  })
  it('shows who asks, with their address and what they wrote', () => {
    const letter = claimsLetter([], site, [request(1, null, 'Head coach since 2019')])
    expect(letter.subject).toBe('Request to manage Brown')
    expect(letter.sections?.[0]?.items[0]).toMatchObject({ title: 'Ann Lee, as a coach of Brown', lines: ['ann@brown.edu', '“Head coach since 2019”'] })
    expect(letter.button?.url).toBe(`${site}/profile#requests`)
  })
})

describe('messages from the contact page', () => {
  const message = (id: number, over: Partial<FeedbackFact> = {}): FeedbackFact => ({ id, kind: 'bug', message: 'The chart\nis empty', email: 'ann@x.org', page: '/rankings', from: null, ...over })
  it('say what it is, who wrote and where to read it', () => {
    const letter = feedbackLetter([message(1)], site)
    expect(letter.subject).toBe('Bug from ann@x.org')
    expect(letter.sections![0]!.items).toEqual([{ title: 'Bug from ann@x.org', lines: ['“The chart is empty”', 'Came from /rankings'] }])
    expect(letter.button?.url).toBe(`${site}/admin/feedback`)
  })
  it('name whoever has an account, with the address to answer', () => {
    const [item] = feedbackLetter([message(1, { from: { name: 'Ann', email: 'ann@school.edu' } })], site).sections![0]!.items
    expect(item).toMatchObject({ title: 'Bug from Ann', lines: ['“The chart is empty”', 'ann@x.org', 'Came from /rankings'] })
  })
  it('work without an address or a page, and come together', () => {
    expect(feedbackLetter([message(1, { kind: 'idea', email: null, page: null })], site).subject).toBe('Idea from someone without an account')
    expect(feedbackLetter([message(1), message(2)], site).subject).toBe('2 messages from the contact page')
  })
})
