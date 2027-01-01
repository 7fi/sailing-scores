/** A team's events and regattas as calendar entries: what the title, the text and the times say. */
import type { RegattaSummary } from '../../shared/types/api'
import type { HubEvent } from '../../shared/types/hub'
import type { TeamStanding } from '../../shared/types/schedule'
import { timeLabel } from '../../shared/utils/calendar'
import { isOff, reportLabel, standingLabel } from '../../shared/utils/schedule'
import { momentIn } from '../../shared/utils/teamZone'
import type { CalendarEntry, CalendarTime } from './ics'

/** Never changes, not even when the site moves or has another name: programs know an event again by it. */
const uid = (kind: string, id: number) => `${kind}-${id}@sailing-scores`

interface Context {
  /** The site's address, for links. */
  site: string
  /** Put before titles, for someone with several teams. */
  team: string | null
}

const title = (team: string | null, text: string) => (team ? `${team}: ${text}` : text)
const lines = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('\n')

/** A regatta takes the whole day, so the time to be there goes in its title. */
function regattaEntry(regatta: RegattaSummary, standing: TeamStanding | null, meet: { time: string | null; place: string | null }) {
  const off = !!standing && isOff(standing)
  const label = standing && standingLabel(standing)
  const time = meet.time ? `meet ${timeLabel(meet.time)}` : standing?.reportTime ? `report ${timeLabel(standing.reportTime)}` : null
  const report = standing && reportLabel(standing, regatta)
  return {
    title: off ? `${label}: ${regatta.name}` : regatta.name + (time ? ` (${time})` : ''),
    about: off
      ? ''
      : lines(
          label,
          (meet.time || meet.place) && `Meet ${[meet.time && timeLabel(meet.time), meet.place && `at ${meet.place}`].filter(Boolean).join(' ')}`,
          report ? `Report ${report}, local time` : regatta.status === 'scheduled' && "When to report isn't known yet",
          standing?.startTime && `First race ${timeLabel(standing.startTime)}`,
        ),
    when: { start: regatta.startDate, end: regatta.endDate },
    location: regatta.venue?.name ?? null,
    position:
      regatta.venue?.latitude != null && regatta.venue.longitude != null
        ? { latitude: regatta.venue.latitude, longitude: regatta.venue.longitude }
        : null,
    off,
  }
}

/** One day, or several with both ends known, is from one time to another. Anything else takes up whole days, with the time it starts in the title. */
function eventTimes(e: HubEvent, zone: string): { when: CalendarTime; from: string | null } {
  if (e.startTime && (e.startDate === e.endDate || e.endTime)) {
    return { when: { start: momentIn(e.startDate, e.startTime, zone), end: e.endTime ? momentIn(e.endDate, e.endTime, zone) : null }, from: null }
  }
  return { when: { start: e.startDate, end: e.endDate }, from: e.startTime }
}

/** An event in the team's hub. `zone` is the team's: its times are said as people there do. */
export function hubEntry(e: HubEvent, { notes, changed }: { notes: string | null; changed: Date }, hub: string, zone: string, { site, team }: Context): CalendarEntry {
  const url = `${site}/hub/${hub}/events/${e.id}`
  const same = { uid: uid('hub-event', e.id), changed, url }
  if (e.regatta) {
    const { off, ...regatta } = regattaEntry(e.regatta, e.standing ?? null, { time: e.startTime, place: e.location })
    const undecided = !e.everyone && !e.rosterCount && !e.place && e.regatta.status === 'scheduled'
    return {
      ...same,
      ...regatta,
      title: title(team, regatta.title),
      about: lines(regatta.about, !off && e.place && `You're in the lineup: ${e.place}`, !off && undecided && "Who's going hasn't been picked yet", notes, url),
      status: off ? 'off' : e.onRoster || e.place ? 'on' : 'maybe',
    }
  }
  const { when, from } = eventTimes(e, zone)
  return {
    ...same,
    title: title(team, e.title + (from ? ` (from ${timeLabel(from)})` : '')),
    when,
    location: e.location,
    position: null,
    about: lines(notes, e.asksRsvp ? `Say if you're going: ${url}` : url),
    // It stays in the calendar of someone who isn't going, without making them look busy.
    status: e.onRoster && (!e.answer || e.answer === 'going') ? 'on' : 'maybe',
  }
}

/** A regatta of a team without a hub, from the public schedule. */
export function publicEntry(regatta: RegattaSummary, standing: TeamStanding | null, changed: Date, { site, team }: Context): CalendarEntry {
  const url = `${site}/${regatta.season}/${regatta.slug}`
  const { off, ...entry } = regattaEntry(regatta, standing, { time: null, place: null })
  return { uid: uid('regatta', regatta.id), changed, url, ...entry, title: title(team, entry.title), about: lines(entry.about, url), status: off ? 'off' : 'maybe' }
}
