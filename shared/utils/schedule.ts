/** The schedule's sheets by name and address, and how report times are said. */
import type { ReportTimes, ScheduleSource, TeamStanding } from '../types/schedule'
import { timeLabel, weekday } from './calendar'
import { dateRange } from './format'

/** Each sheet's id on Google Sheets. PCCSC's isn't in ICSA's list as text: it's behind a link on the Schedule Info tab. */
export const SCHEDULE_SHEETS: Record<ScheduleSource, { name: string; id: string }> = {
  icsa: { name: 'ICSA', id: '1zxiy7tBJlQI53IMDkWUaqp3_x_27WU6mIlMr_-qPqcc' },
  offshore: { name: 'ICSA', id: '1zxiy7tBJlQI53IMDkWUaqp3_x_27WU6mIlMr_-qPqcc' },
  maisa: { name: 'MAISA', id: '1sa6mRZiiwIodxGBuTSGQCoyPXbdj1pl3fq80ySMEvmg' },
  mcsa: { name: 'MCSA', id: '1AJ68tpLoI1nyU-9in7SLViiXEyb-lHy0bOWjQ5vxO8s' },
  neisa: { name: 'NEISA', id: '10utW_jVXx9v_71-GBzmQARZD4GSjFYIZ4cl1cTT3t30' },
  pccsc: { name: 'PCCSC', id: '1e5nFEqbXMoP7fH6AvDoAEiDuLcoVvaYxf0D_WgSxNjM' },
  saisa: { name: 'SAISA', id: '10xbWZhb_Rfsr3ioLNWaPRT_EvVf8uPw9p78wYlvVeAI' },
  seisa: { name: 'SEISA', id: '1m7Gvn6PyJYJD09mIWjhk_HYs6jphpWhIVAswki-3hpU' },
}

/** A tab, for people to open. */
export const scheduleUrl = (source: ScheduleSource, gid: string) =>
  `https://docs.google.com/spreadsheets/d/${SCHEDULE_SHEETS[source].id}/htmlview?gid=${gid}#gid=${gid}`

/** "the ICSA schedule", "SAISA's schedule" */
export const scheduleName = (source: ScheduleSource) =>
  SCHEDULE_SHEETS[source].name === 'ICSA' ? 'the ICSA schedule' : `${SCHEDULE_SHEETS[source].name}'s schedule`

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "10:30 am Sat, 9:30 am Sun" when the days differ, "9 am" when they don't or there's only one, null without a time. */
export function reportLabel(times: Pick<ReportTimes, 'reportTime' | 'reportTimeLater'>, days: { startDate: string; endDate: string }): string | null {
  const { reportTime: first, reportTimeLater: later } = times
  if (!first && !later) return null
  const day = (date: string) => DAYS[weekday(date)]
  if (days.startDate === days.endDate) return timeLabel((first ?? later)!)
  if (first === later) return timeLabel(first!)
  // The days after the first are nearly always one, and share a time when there are more.
  return [first && `${timeLabel(first)} ${day(days.startDate)}`, later && `${timeLabel(later)} ${day(days.endDate)}`].filter(Boolean).join(', ')
}

/** When the sheets were read, where the app runs: "Dec 28, 10:05 am EST". Made on the server, so the browser needn't agree. */
export function readLabel(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).formatToParts(at)
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('month')} ${part('day')}, ${part('hour')}:${part('minute')} ${part('dayPeriod').toLowerCase()} ${part('timeZoneName')}`
}

/** What to know about a team's place at a regatta when it isn't simply going with one boat: "Dropped Jan 5", "Alternate", "2 boats". */
export function standingLabel(s: Pick<TeamStanding, 'standing' | 'boats' | 'droppedOn' | 'cancelled' | 'gone'>): string | null {
  if (s.cancelled) return 'Called off'
  if (s.gone) return 'Not on the schedule any more'
  if (s.standing === 'dropped') return s.droppedOn ? `Dropped ${dateRange(s.droppedOn, s.droppedOn)}` : 'Dropped'
  if (s.standing === 'removed') return 'Not scheduled any more'
  if (s.standing === 'alternate') return 'Alternate'
  return s.boats > 1 ? `${s.boats} boats` : null
}

/** The team isn't going, or the regatta isn't on. */
export const isOff = (s: Pick<TeamStanding, 'standing' | 'cancelled' | 'gone'>) =>
  s.cancelled || s.gone || s.standing === 'dropped' || s.standing === 'removed'
