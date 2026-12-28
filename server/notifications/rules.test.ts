import { describe, expect, it } from 'vitest'
import { addDays } from '../../shared/utils/weekend'
import { clockOf, daysAround, goesOut, hasStarted, isDayBefore, isNudge, isQuiet, isResultNews, localTime, MAX_ATTEMPTS, planEmail, practiceNews, resultsSince, thingId, things, today, type Clock, type Waiting } from './rules'

const HOUR = 60 * 60_000
/** A moment in New York, which is on standard time (UTC-5) in December. */
const at = (local: string): Clock => ({ now: new Date(`${local}:00-05:00`), timeZone: 'America/New_York' })
const before = (clock: Clock, hours: number) => new Date(clock.now.getTime() - hours * HOUR)

const monday = at('2026-12-07T10:00')

describe('quiet hours', () => {
  it('are 22:00 to 8:00 where the site is', () => {
    expect(isQuiet(at('2026-12-07T21:59'))).toBe(false)
    expect(isQuiet(at('2026-12-07T22:00'))).toBe(true)
    expect(isQuiet(at('2026-12-07T00:00'))).toBe(true)
    expect(isQuiet(at('2026-12-07T07:59'))).toBe(true)
    expect(isQuiet(at('2026-12-07T08:00'))).toBe(false)
  })
  it('follow the zone through daylight saving', () => {
    // 11:30 UTC is 7:30 in summer and 6:30 in winter; 12:30 UTC is 8:30 and 7:30.
    expect(isQuiet({ now: new Date('2026-07-01T12:30:00Z'), timeZone: 'America/New_York' })).toBe(false)
    expect(isQuiet({ now: new Date('2026-12-01T12:30:00Z'), timeZone: 'America/New_York' })).toBe(true)
    expect(isQuiet({ now: new Date('2026-12-01T12:30:00Z'), timeZone: 'America/Los_Angeles' })).toBe(true)
  })
  it('take the date from the zone too', () => {
    expect(today(at('2026-12-07T23:30'))).toBe('2026-12-07')
  })
})

describe("a team's own time", () => {
  const stanford = { slug: 'stanford', conference: 'PCCSC' }
  const practice = { startDate: '2026-12-07', startTime: '15:30:00' }
  it('decides when a practice has started, and what tomorrow is', () => {
    // 16:00 in New York is 13:00 in California.
    expect(hasStarted(practice, at('2026-12-07T16:00'))).toBe(true)
    expect(hasStarted(practice, clockOf(stanford, at('2026-12-07T16:00')))).toBe(false)
    expect(hasStarted(practice, clockOf(stanford, at('2026-12-07T18:30')))).toBe(true)
    // Just after midnight in New York it's still the day before.
    const late = clockOf(stanford, at('2026-12-07T00:30'))
    expect(today(late)).toBe('2026-12-06')
    expect(isDayBefore('2026-12-07', late)).toBe(true)
  })
  it('decides when their night is', () => {
    expect(isQuiet(clockOf(stanford, at('2026-12-07T10:59')))).toBe(true)
    expect(isQuiet(clockOf(stanford, at('2026-12-07T11:00')))).toBe(false)
  })
  it('is at most a day off, for which the job looks further than its own today and tomorrow', () => {
    for (const team of [{ slug: 'hawaii', conference: 'PCCSC' }, { slug: 'dalhousie', conference: 'MAISA' }, stanford, { slug: 'new-one', conference: null }]) {
      for (const hour of ['00', '05', '12', '23']) {
        const site = at(`2026-12-07T${hour}:30`)
        const { from, to } = daysAround(site)
        const theirs = today(clockOf(team, site))
        expect(theirs >= from && addDays(theirs, 1) <= to).toBe(true)
      }
    }
  })
})

describe('results', () => {
  const sunday = { endDate: '2026-12-06', seenAt: before(monday, 12), silent: false, since: null }
  it('are news for a week after the last day', () => {
    expect(resultsSince(monday)).toBe('2026-11-30')
    expect(isResultNews(sunday, monday)).toBe(true)
    expect(isResultNews({ ...sunday, endDate: '2026-11-30' }, monday)).toBe(true)
    expect(isResultNews({ ...sunday, endDate: '2026-11-29' }, monday)).toBe(false)
  })
  it('of an old regatta that has only now been added are not', () => {
    expect(isResultNews({ ...sunday, endDate: '2019-10-06', seenAt: monday.now }, monday)).toBe(false)
  })
  it('that were final before notifications started are not', () => {
    expect(isResultNews({ ...sunday, silent: true }, monday)).toBe(false)
  })
  it('are not news to someone who followed or linked the sailor afterwards', () => {
    expect(isResultNews({ ...sunday, since: before(monday, 24) }, monday)).toBe(true)
    expect(isResultNews({ ...sunday, since: before(monday, 1) }, monday)).toBe(false)
  })
})

describe('practices', () => {
  const thursday = { startDate: '2026-12-10', startTime: '15:30:00', seenAt: before(monday, 1), silent: false, addedAt: null, nudgedAt: null }
  const nothing = { ask: false, remind: false }

  it('are asked about when they are added, and not days later', () => {
    expect(practiceNews(thursday, monday)).toEqual({ ask: true, remind: false })
    expect(practiceNews({ ...thursday, seenAt: before(monday, 49) }, monday)).toEqual(nothing)
  })
  it('are asked about when someone is put on the roster later', () => {
    expect(practiceNews({ ...thursday, seenAt: before(monday, 200), addedAt: before(monday, 1) }, monday)).toEqual({ ask: true, remind: false })
    expect(practiceNews({ ...thursday, seenAt: before(monday, 200), addedAt: before(monday, 100) }, monday)).toEqual(nothing)
  })
  it('from before notifications started only get the reminder', () => {
    expect(practiceNews({ ...thursday, silent: true }, monday)).toEqual(nothing)
    expect(practiceNews({ ...thursday, silent: true }, at('2026-12-09T08:00'))).toEqual({ ask: false, remind: true })
  })
  it('get a reminder the day before, unless they were only just asked about', () => {
    const wednesday = at('2026-12-09T14:00')
    expect(practiceNews({ ...thursday, seenAt: before(wednesday, 100) }, wednesday)).toEqual({ ask: false, remind: true })
    expect(practiceNews({ ...thursday, seenAt: before(wednesday, 1) }, wednesday)).toEqual({ ask: true, remind: false })
    expect(practiceNews({ ...thursday, seenAt: before(wednesday, 13) }, wednesday)).toEqual({ ask: true, remind: true })
  })
  it('get no reminder the day before to someone a manager has only just reminded', () => {
    const wednesday = at('2026-12-09T14:00')
    const old = { ...thursday, seenAt: before(wednesday, 100) }
    expect(practiceNews({ ...old, nudgedAt: before(wednesday, 11) }, wednesday)).toEqual(nothing)
    expect(practiceNews({ ...old, nudgedAt: before(wednesday, 13) }, wednesday)).toEqual({ ask: false, remind: true })
  })
  it('are not asked about again because a manager reminded someone', () => {
    expect(practiceNews({ ...thursday, seenAt: before(monday, 100), nudgedAt: before(monday, 1) }, monday)).toEqual(nothing)
  })
  it('get no reminder on the day, and nothing once they have started', () => {
    const seenAt = new Date('2026-12-01T12:00:00Z')
    expect(practiceNews({ ...thursday, seenAt }, at('2026-12-10T09:00'))).toEqual(nothing)
    expect(hasStarted(thursday, at('2026-12-10T15:29'))).toBe(false)
    expect(hasStarted(thursday, at('2026-12-10T15:30'))).toBe(true)
    expect(hasStarted({ ...thursday, startTime: null }, at('2026-12-10T18:00'))).toBe(false)
    expect(practiceNews({ ...thursday, seenAt: at('2026-12-10T15:00').now }, at('2026-12-10T16:00'))).toEqual(nothing)
  })
})

it('names what a notification is about', () => {
  for (const thing of [things.result(12), things.teamResult(12, 3), things.event(12), things.reminder(12), things.nudge(12, 3), things.decided(12), things.toReview(12)]) {
    expect(thingId(thing)).toBe(12)
  }
  expect(things.event(12)).not.toBe(things.reminder(12))
  expect([things.nudge(12, 3), things.reminder(12), things.event(12)].map(isNudge)).toEqual([true, false, false])
})

describe('goesOut', () => {
  const local = (clock: Clock) => {
    const { now, timeZone, morning } = goesOut('practices', clock)
    return { ...localTime(now, timeZone), morning }
  }
  it('is a quarter of an hour from now by day', () => {
    expect(local(at('2026-12-07T10:00'))).toEqual({ date: '2026-12-07', time: '10:15', morning: false })
  })
  it('is when the night is over otherwise', () => {
    const morning = { date: '2026-12-08', time: '08:00', morning: true }
    expect(local(at('2026-12-07T21:50'))).toEqual(morning)
    expect(local(at('2026-12-08T02:07'))).toEqual(morning)
    expect(local(at('2026-12-08T07:50'))).toEqual({ date: '2026-12-08', time: '08:05', morning: false })
  })
  it('does not wait for the morning with claims', () => {
    expect(goesOut('claims', at('2026-12-07T23:00')).morning).toBe(false)
  })
})

describe('planEmail', () => {
  const row = (kind: Waiting['kind'], thing: string, foundAt: Date, more: Partial<Waiting> = {}): Waiting => ({
    userId: 'ann', kind, thing, foundAt, batch: null, attempts: 0, firstTryAt: null, tryAfter: null, ...more,
  })
  const wait = { do: 'wait' }

  it('puts everything of a kind in one email', () => {
    const rows = [row('my_results', 'regatta:1', before(monday, 1)), row('my_results', 'regatta:2', monday.now)]
    expect(planEmail(rows, monday)).toEqual({ do: 'send', rows, batch: null })
  })
  it('holds followed results until an hour has passed without another', () => {
    const first = row('followed_results', 'regatta:1', before(monday, 1.5))
    const second = row('followed_results', 'regatta:2', before(monday, 0.5))
    expect(planEmail([second], monday)).toEqual(wait)
    expect(planEmail([first, second], monday)).toEqual(wait)
    expect(planEmail([first], monday)).toMatchObject({ do: 'send' })
  })
  it("doesn't let a trickle hold them for longer than four hours", () => {
    const rows = [row('followed_results', 'regatta:1', before(monday, 4)), row('followed_results', 'regatta:2', monday.now)]
    expect(planEmail(rows, monday)).toMatchObject({ do: 'send', rows })
  })
  it('waits out the quiet hours, except about claims', () => {
    const night = at('2026-12-07T23:00')
    expect(planEmail([row('my_results', 'regatta:1', before(night, 2))], night)).toEqual(wait)
    expect(planEmail([row('claims', 'claim:1', before(night, 2))], night)).toMatchObject({ do: 'send' })
    expect(planEmail([row('my_results', 'regatta:1', before(night, 2))], at('2026-12-08T08:00'))).toMatchObject({ do: 'send' })
  })
  it('drops what has waited too long, and only that', () => {
    const old = row('my_results', 'regatta:1', before(monday, 49))
    const recent = row('my_results', 'regatta:2', before(monday, 1))
    expect(planEmail([old, recent], monday)).toMatchObject({ do: 'drop', rows: [old], status: 'skipped' })
  })

  describe('after a failed try', () => {
    const tried = row('my_results', 'regatta:1', before(monday, 2), { batch: 'b1', attempts: 1, firstTryAt: before(monday, 1), tryAfter: before(monday, 0.5) })
    it('repeats the same email, and keeps newer things for the next', () => {
      expect(planEmail([tried, row('my_results', 'regatta:2', monday.now)], monday)).toEqual({ do: 'send', rows: [tried], batch: 'b1' })
    })
    it('waits before trying again, and so does everything newer', () => {
      const soon = { ...tried, tryAfter: new Date(monday.now.getTime() + 1) }
      expect(planEmail([soon, row('my_results', 'regatta:2', before(monday, 1))], monday)).toEqual(wait)
    })
    it('gives up after the last try', () => {
      expect(planEmail([{ ...tried, attempts: MAX_ATTEMPTS - 1 }], monday)).toMatchObject({ do: 'send' })
      expect(planEmail([{ ...tried, attempts: MAX_ATTEMPTS }], monday)).toMatchObject({ do: 'drop', status: 'failed' })
    })
    it("gives up a day after the first try, which may have arrived", () => {
      expect(planEmail([{ ...tried, firstTryAt: before(monday, 21) }], monday)).toMatchObject({ do: 'drop', status: 'failed' })
    })
  })
})
