import { describe, expect, it } from 'vitest'
import type { ClaimFact, EventFact, FeedbackFact, PlaceFact, RequestFact, ResultFact } from '../db/queries/notifications'
import { calledOffNotice, changeNotice, claimsNotice, feedbackNotice, practicesNotice, resultsNotice, rostersNotice, type EventTimes } from './notices'

/** Monday December 7, 10:00 in New York. */
const clock = { now: new Date('2026-12-07T15:00:00Z'), timeZone: 'America/New_York' }
const team = { slug: 'neu', schoolName: 'Northeastern', conference: 'NEISA' }
const practice = (id: number, startDate: string, over: Partial<EventFact> = {}): EventFact => ({
  id, title: 'Practice', startDate, endDate: startDate, startTime: '15:00', endTime: '17:30', location: 'Boathouse', team, ...over,
})

describe('practices', () => {
  it('asks about one, and opens it', () => {
    expect(practicesNotice([practice(7, '2026-12-10')], clock)).toEqual({
      title: 'Are you going?', body: 'Practice, Thu Dec 10 · 3–5:30 pm · Boathouse', url: '/hub/neu/events/7', tag: 'event-7', order: 1796655600,
    })
  })
  it('says it is tomorrow, or that a manager still waits', () => {
    expect(practicesNotice([practice(7, '2026-12-08')], clock).title).toBe('Are you going tomorrow?')
    expect(practicesNotice([practice(7, '2026-12-08')], clock, true).title).toBe('Reminder: are you going tomorrow?')
  })
  it('puts several in one, as many as a phone shows', () => {
    const notice = practicesNotice([10, 12, 14, 16, 18].map((d, i) => practice(i, `2026-12-${d}`, i ? {} : { startTime: null })), clock)
    expect(notice).toMatchObject({ url: '/hub/neu', tag: 'practices' })
    expect(notice.body).toBe('Practice, Thu Dec 10\nPractice, Sat Dec 12 · 3 pm\nPractice, Mon Dec 14 · 3 pm\nand 2 more')
  })
})

describe('lineups and rosters', () => {
  const place = (over: Partial<PlaceFact> = {}): PlaceFact => ({ ...practice(9, '2026-12-12'), title: 'Harvard Open', endDate: '2026-12-13', place: 'A skipper', listed: true, ...over })
  it('say what someone’s place is', () => {
    expect(rostersNotice([place()], clock)).toMatchObject({ title: "You're in the lineup: A skipper", body: 'Harvard Open, Dec 12–13', url: '/hub/neu/events/9' })
    expect(rostersNotice([place({ place: null })], clock).title).toBe("You're on the roster")
    expect(rostersNotice([place({ place: null, listed: false })], clock).title).toBe("You're not in the lineup any more")
  })
  it('for several at once', () => {
    expect(rostersNotice([place(), place({ id: 10, place: null, listed: false })], clock)).toMatchObject({
      title: 'Your place at 2 team events', body: 'Harvard Open, Dec 12–13: A skipper\nHarvard Open, Dec 12–13: not in the lineup any more', url: '/hub/neu', tag: 'rosters',
    })
  })
})

describe('claims and requests', () => {
  const claim = (outcome: ClaimFact['outcome']): ClaimFact => ({ id: 1, outcome, sailor: { slug: 'jo', name: 'Jo Diaz', gradYear: 2028, school: 'Northeastern' }, by: { name: 'Jo D', email: 'jo@x.org' } })
  const request = (outcome: RequestFact['outcome']): RequestFact => ({ id: 2, outcome, team, role: 'coach', note: '', by: { name: 'Pat', email: 'pat@x.org' } })
  it('go to whoever decides, and back to whoever asked', () => {
    expect(claimsNotice([claim(null)], [], clock)).toMatchObject({ title: 'Sailor claim to review', body: "Jo D says they're Jo Diaz.", url: '/profile#claims' })
    expect(claimsNotice([claim('approved')], [], clock)).toMatchObject({ title: 'Your claim was approved', url: '/profile' })
    expect(claimsNotice([], [request(null)], clock)).toMatchObject({ title: 'Request to manage Northeastern', body: 'Pat asks to be a coach.' })
    expect(claimsNotice([], [request('approved')], clock)).toMatchObject({ title: 'You manage Northeastern now', url: '/hub/neu/manage' })
    expect(claimsNotice([claim(null)], [request(null)], clock).title).toBe('2 claims and requests')
  })
})

it('gives messages from the contact page', () => {
  const message = (over: Partial<FeedbackFact> = {}): FeedbackFact => ({ id: 1, kind: 'question', message: 'Who won?', email: null, page: null, from: { name: 'Jo', email: 'jo@x.org' }, ...over })
  expect(feedbackNotice([message()], clock)).toMatchObject({ title: 'Question from Jo', body: 'Who won?', url: '/admin/feedback' })
  expect(feedbackNotice([message(), message({ kind: 'bug', message: 'Broken' })], clock)).toMatchObject({ title: '2 messages from the contact page', body: 'Question: Who won?\nBug: Broken' })
})

it('gives results', () => {
  const result = (over: Partial<ResultFact> = {}): ResultFact => ({
    regattaId: 1, regatta: 'Harvard Open', season: 'f26', slug: 'harvard-open', startDate: '2026-12-05', endDate: '2026-12-06', teamId: 1, school: 'Northeastern', entryName: '', singlehanded: false,
    of: 18, position: 3, record: null, divisions: [], sailors: ['Jo Diaz'], ...over,
  })
  expect(resultsNotice('own', [result()], clock)).toMatchObject({ title: 'Your results at Harvard Open', body: '3rd of 18', url: '/f26/harvard-open/full-scores' })
  expect(resultsNotice('followed', [result(), result({ regattaId: 2, regatta: 'Brown Cup', position: null })], clock)).toMatchObject({
    title: 'Results at 2 regattas', body: 'Jo Diaz: 3rd of 18 at Harvard Open\nJo Diaz: final at Brown Cup', url: '/following',
  })
})

describe('a change to an event', () => {
  const event = { id: 7, team: 'neu' }
  const was: EventTimes = { title: 'Practice', startDate: '2026-12-10', endDate: '2026-12-10', startTime: '15:00', endTime: '17:30', location: 'Boathouse', regatta: false }
  const change = (over: Partial<EventTimes>, from: Partial<EventTimes> = {}) => changeNotice(event, { ...was, ...from }, { ...was, ...from, ...over }, clock)
  it('says when or where it is now, and was', () => {
    expect(change({ startTime: '16:00', endTime: '18:30' })).toMatchObject({
      title: 'Practice moved', body: 'Thu Dec 10 · 4–6:30 pm · Boathouse\nIt was 3–5:30 pm.', url: '/hub/neu/events/7', tag: 'event-7',
    })
    expect(change({ startDate: '2026-12-11', endDate: '2026-12-11' })?.body).toBe('Fri Dec 11 · 3–5:30 pm · Boathouse\nIt was Thu Dec 10 · 3–5:30 pm.')
    expect(change({ location: 'Gym' })).toMatchObject({ title: 'Practice has another place', body: 'Thu Dec 10 · 3–5:30 pm · Gym\nIt was Boathouse.' })
    expect(change({ location: 'Gym' }, { location: null })?.body).toBe('Thu Dec 10 · 3–5:30 pm · Gym')
    expect(change({ startTime: null, endTime: null })?.body).toBe('Thu Dec 10 · Boathouse\nIt was 3–5:30 pm.')
  })
  it('is about meeting for a regatta', () => {
    const regatta = { title: 'Harvard Open', regatta: true, startTime: '07:00', endTime: null }
    expect(change({ startTime: '06:30' }, regatta)).toMatchObject({ title: 'Harvard Open meets at another time', body: 'Meet 6:30 am at Boathouse\nIt was 7 am.' })
    expect(change({ startTime: '06:30' }, { ...regatta, startTime: null })?.body).toBe('Meet 6:30 am at Boathouse')
  })
  it('is nothing when only its name, notes or end changed', () => {
    expect(change({ title: 'Boat work', endTime: '18:00' })).toBe(null)
  })
  it('can be that it is off', () => {
    expect(calledOffNotice(event, was, clock)).toMatchObject({ title: 'Practice is called off', body: 'Thu Dec 10 · 3–5:30 pm · Boathouse', url: '/hub/neu' })
    expect(calledOffNotice(event, { ...was, title: 'Harvard Open', regatta: true }, clock)).toMatchObject({ title: "Harvard Open is off the team's calendar", body: 'Thu Dec 10' })
  })
})
