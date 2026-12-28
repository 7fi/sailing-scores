/** Who came to practices: what a manager's list starts from, and what a season of marks adds up to. */
import type { AttendanceMark, RsvpAnswer } from '../types/hub'

/** Before anyone has marked a practice: whoever said they're going was there. When nobody was asked, everyone was. */
export const startingMark = (asked: boolean, answer: RsvpAnswer | undefined): AttendanceMark => (!asked || answer === 'going' ? 'there' : 'missed')

export interface Tally extends Record<AttendanceMark, number> {
  /** On time or late. */
  came: number
  /** Practices that count: all but the excused ones. */
  of: number
}

export function tallyMarks(marks: Iterable<AttendanceMark>): Tally {
  const n: Record<AttendanceMark, number> = { there: 0, late: 0, missed: 0, excused: 0 }
  for (const mark of marks) n[mark]++
  const came = n.there + n.late
  return { ...n, came, of: came + n.missed }
}

/** The share of practices someone came to, or null if none counts. */
export const cameShare = (t: Tally) => (t.of ? t.came / t.of : null)
/** "88%". Only every one of them is 100%. */
export const cameText = (t: Tally) => (t.of ? `${Math.min(Math.round((100 * t.came) / t.of), t.missed ? 99 : 100)}%` : '–')
