/**
 * The job that sends notifications. It works from what the database says rather than from requests, because the
 * sync writes techscore's results from another machine. Each run notes what's new, then sends what's due.
 *
 * Nobody is told a thing twice: it's recorded once per person (the key of `notifications`), and closed once the
 * email service has taken its email. The one exception is a try whose outcome we never learned, because the
 * connection or this server went down in the middle. It's made again, since a second copy of an email now and
 * then is better than none, and SES can't tell that it's the same one.
 */
import { randomUUID } from 'node:crypto'
import type { NotificationKind } from '../../shared/types/api'
import { NOTIFICATION_LABELS } from '../../shared/utils/notifications'
import {
  claimFacts, claimNews, eventFacts, finish, followedResults, forget, hasStartedBefore, noteError, noteNews, ownResults, placeFacts, recipients, requestFacts, requestNews, resultFacts, rosterPlaces,
  saveFindings, startTry, teamOfEach, unansweredPractices, untry, waitingNotifications, wants, withNotificationLock, type ClaimFact, type Finding, type Recipient, type RequestFact,
} from '../db/queries/notifications'
import { letterEmail, type Letter } from '../email/letter'
import { EmailError, type Email } from '../utils/email'
import { claimsLetter, practicesLetter, resultsLetter, rostersLetter } from './letters'
import {
  clockOf, daysAround, hasStarted, isAboutRequest, isDayBefore, isLineup, isNudge, isResultNews, MAX_ATTEMPTS, newsSince, planEmail, practiceNews, resultsSince, RETRY_MINUTES, thingId, things, today,
  type Clock, type Waiting,
} from './rules'
import { unsubscribeToken } from './unsubscribe'

export interface JobOptions {
  clock: Clock
  site: string
  siteName: string
  /** Signs unsubscribe links. */
  secret: string
  send: (email: Email) => Promise<void>
}

export interface JobResult {
  sent: number
  failed: number
}

/** One run. Does nothing if another server is in the middle of one. */
export async function runNotifications({ clock, ...rest }: JobOptions): Promise<JobResult> {
  // The database keeps whole seconds and rounds up, so something found just now would look like it's from the future.
  const now = new Date(Math.floor(clock.now.getTime() / 1000) * 1000)
  const options: JobOptions = { ...rest, clock: { ...clock, now } }
  const result = { sent: 0, failed: 0 }
  await withNotificationLock(async () => {
    await findNews(options.clock)
    await sendWaiting(options, result)
  })
  return result
}

// ---------------------------------------------------------------- finding

/** Record everything there is to tell anyone. The very first time, only so that it's known: all of it is from before. */
async function findNews(clock: Clock) {
  const first = !(await hasStartedBefore())
  // Each team's own day is looked at below.
  const { from, to } = daysAround(clock)
  const [ended, since] = [resultsSince(clock), newsSince(clock)]
  await noteNews({ endedSince: ended, practicesFrom: from, now: clock.now, silent: first })

  const [own, followed, practices, places, claims, requests] = await Promise.all([
    ownResults(ended), followedResults(ended), unansweredPractices(from, to, since), rosterPlaces(from, since), claimNews(since), requestNews(since),
  ])
  const found: { userId: string; kind: NotificationKind; thing: string }[] = [
    ...own.filter((r) => isResultNews(r, clock)).map((r) => ({ userId: r.userId, kind: 'my_results' as const, thing: things.result(r.regattaId) })),
    ...followed.filter((r) => isResultNews(r, clock)).map((r) => ({ userId: r.userId, kind: 'followed_results' as const, thing: things.teamResult(r.regattaId, r.teamId) })),
    ...practices.flatMap((p) => {
      const { ask, remind } = practiceNews(p, clockOf(p.team, clock))
      return [...(ask ? [things.event(p.eventId)] : []), ...(remind ? [things.reminder(p.eventId)] : [])].map((thing) => ({ userId: p.userId, kind: 'practices' as const, thing }))
    }),
    ...places.filter((p) => p.endDate >= today(clockOf(p.team, clock))).map((p) => ({ userId: p.userId, kind: 'rosters' as const, thing: things.event(p.eventId) })),
    ...claims.map((c) => ({ userId: c.userId, kind: 'claims' as const, thing: c.toReview ? things.toReview(c.claimId) : things.decided(c.claimId) })),
    ...requests.map((r) => ({ userId: r.userId, kind: 'claims' as const, thing: r.toReview ? things.requestToReview(r.requestId) : things.requestDecided(r.requestId) })),
  ]
  if (!found.length && !first) return

  const people = await recipients([...new Set(found.map((f) => f.userId))])
  // A practice that asks them who's coming has its own email, unless they've turned those off.
  const askedAnyway = new Set(places.filter((p) => p.asked && wants(people.get(p.userId), 'practices')).map((p) => `${p.userId}/${things.event(p.eventId)}`))
  await saveFindings(
    found.map((f): Finding => ({
      ...f,
      tell: !first && wants(people.get(f.userId), f.kind) && !(f.kind === 'rosters' && askedAnyway.has(`${f.userId}/${f.thing}`)),
    })),
    clock.now,
    first,
  )
}

// ---------------------------------------------------------------- sending

async function sendWaiting(options: JobOptions, result: JobResult) {
  const waiting = await waitingNotifications()
  const teams = await teamOfEach([...new Set(waiting.map(([first]) => first!.userId))])
  for (const group of waiting) {
    // The quiet hours are those of where they are.
    const team = teams.get(group[0]!.userId)
    const theirs = team ? clockOf(team, options.clock) : options.clock
    let rows = group
    while (rows.length) {
      const plan = planEmail(rows, theirs)
      if (plan.do === 'drop') {
        await finish(rows[0]!, plan.rows.map((r) => r.thing), plan.status, plan.why)
        rows = rows.filter((r) => !plan.rows.includes(r))
        continue
      }
      if (plan.do === 'send') {
        // Something odd about one person's email mustn't keep everyone after them from getting theirs.
        const outcome = await sendOne(plan.rows, plan.batch, options, result).catch((err) => {
          result.failed++
          console.error(`Could not write a notification (${plan.rows[0]!.kind}):`, err)
        })
        if (outcome === 'outage') return
      }
      break
    }
  }
}

/** One email. `outage` when there's no point in trying anyone else's now. */
async function sendOne(rows: Waiting[], batch: string | null, options: JobOptions, result: JobResult): Promise<'done' | 'outage'> {
  const who = rows[0]!
  const { clock } = options
  const person = (await recipients([who.userId])).get(who.userId)
  if (!person || !wants(person, who.kind)) {
    await finish(who, rows.map((r) => r.thing), 'skipped', 'Turned off before it could be sent.')
    return 'done'
  }
  const { letter, told } = await write(who.kind, person, rows.map((r) => r.thing), options)
  await forget(who, rows.map((r) => r.thing).filter((t) => !told.includes(t)))
  if (!letter) return 'done'

  const email = addressed(letter, person, who.kind, options)
  const attempts = who.attempts + 1
  const tryAfter = new Date(clock.now.getTime() + (RETRY_MINUTES[attempts - 1] ?? RETRY_MINUTES.at(-1)!) * 60_000)
  if (!(await startTry(who, told, { batch: batch ?? randomUUID(), attempts, now: clock.now, tryAfter }))) return 'done'
  try {
    await options.send(email)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const problem = err instanceof EmailError ? err.problem : 'service'
    result.failed++
    console.error(`Could not send a notification (${who.kind}, try ${attempts} of ${MAX_ATTEMPTS}): ${message}`)
    if (problem === 'email' || attempts >= MAX_ATTEMPTS) await finish(who, told, 'failed', message)
    // A full quota or a wrong key isn't this email's fault: it waits for that to be fixed, for as long as it's news.
    // Not if an earlier try may have gone out: then its tries go on being counted.
    else if (problem === 'account' && attempts === 1) await untry(who, told, message)
    else await noteError(who, told, message)
    return problem === 'email' ? 'done' : 'outage'
  }
  await finish(who, told, 'sent')
  result.sent++
  return 'done'
}

/** The letter about these things, and which of them are in it: some may not be true any more, or not theirs to see. */
async function write(kind: NotificationKind, person: Recipient, about: string[], { site, clock }: JobOptions): Promise<{ letter: Letter | null; told: string[] }> {
  const ids = [...new Set(about.map(thingId))]
  const letterFor = <T>(facts: T[], letter: (facts: T[]) => Letter, thingsOf: (fact: T) => string[]) => {
    const told = new Set(facts.flatMap(thingsOf))
    const shown = facts.filter((f) => thingsOf(f).some((t) => about.includes(t)))
    return { letter: shown.length ? letter(shown) : null, told: about.filter((t) => told.has(t)) }
  }
  switch (kind) {
    case 'my_results':
      return letterFor(await resultFacts('own', person.id, ids), (f) => resultsLetter('own', f, site), (r) => [things.result(r.regattaId)])
    case 'followed_results':
      return letterFor(await resultFacts('followed', person.id, ids), (f) => resultsLetter('followed', f, site), (r) => [things.teamResult(r.regattaId, r.teamId)])
    case 'practices':
      return letterFor(
        (await eventFacts('practices', person.id, ids)).filter((e) => !hasStarted(e, clockOf(e.team, clock))),
        (f) => practicesLetter(f, site, clock, about.every(isNudge)),
        (e) => [things.event(e.id), ...(isDayBefore(e.startDate, clockOf(e.team, clock)) ? [things.reminder(e.id)] : []), ...about.filter((t) => isNudge(t) && thingId(t) === e.id)],
      )
    case 'rosters':
      return letterFor(
        (await placeFacts(person.id, ids)).filter((e) => e.endDate >= today(clockOf(e.team, clock))),
        (f) => rostersLetter(f, site, clock),
        (e) => [...(e.listed ? [things.event(e.id)] : []), ...about.filter((t) => isLineup(t) && thingId(t) === e.id)],
      )
    case 'claims': {
      const [requestThings, claimThings] = [about.filter(isAboutRequest), about.filter((t) => !isAboutRequest(t))]
      const [claims, requests] = await Promise.all([claimFacts(person.id, claimThings.map(thingId)), requestFacts(person.id, requestThings.map(thingId))])
      const isClaim = (f: ClaimFact | RequestFact): f is ClaimFact => 'sailor' in f
      return letterFor(
        [...claims, ...requests],
        (f) => claimsLetter(f.filter(isClaim), site, f.filter((x) => !isClaim(x)) as RequestFact[]),
        (f) => [isClaim(f) ? (f.outcome ? things.decided(f.id) : things.toReview(f.id)) : f.outcome ? things.requestDecided(f.id) : things.requestToReview(f.id)],
      )
    }
  }
}

/** The email, with why they got it and how to stop it, for people and for mail programs with an Unsubscribe button (RFC 8058). */
export function addressed(letter: Letter, person: Pick<Recipient, 'id' | 'email'>, kind: NotificationKind, { site, siteName, secret, clock }: JobOptions): Email {
  const stop = `${site}/unsubscribe?token=${unsubscribeToken(person.id, kind, secret, clock.now)}`
  return {
    to: person.email,
    ...letterEmail(
      {
        ...letter,
        footer: {
          text: `You get this because “${NOTIFICATION_LABELS[kind].name}” emails are on for your account.`,
          links: [{ label: 'Stop these emails', url: stop }, { label: 'Choose what you get', url: `${site}/profile#notifications` }],
        },
      },
      siteName,
    ),
    headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}
