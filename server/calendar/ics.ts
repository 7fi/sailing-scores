/** Writing a calendar other programs can subscribe to (iCalendar, RFC 5545). Everything people typed is escaped here. */

/** `start` and `end` are both moments, or both days ("2027-03-13") with `end` the last of them. */
export type CalendarTime = { start: Date; end: Date | null } | { start: string; end: string }

export interface CalendarEntry {
  /** The same every time for the same event. */
  uid: string
  /** When anything about it last changed. */
  changed: Date
  title: string
  when: CalendarTime
  location: string | null
  position: { latitude: number; longitude: number } | null
  about: string
  url: string
  /** `off`: it isn't happening, or not for them. `maybe`: they may not be going. */
  status: 'on' | 'maybe' | 'off'
}

export interface Calendar {
  name: string
  about: string
  entries: CalendarEntry[]
}

const LINE_BYTES = 75
const bytes = new TextEncoder()

/** Lines of at most 75 bytes, never split inside a character. What continues a line starts with a space. */
function fold(line: string): string {
  let out = ''
  let used = 0
  for (const char of line) {
    const size = bytes.encode(char).length
    if (used + size > LINE_BYTES) {
      out += '\r\n '
      used = 1
    }
    out += char
    used += size
  }
  return out
}

const text = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\n/g, '\\n')

const moment = (at: Date) => at.toISOString().replace(/[-:]|\.\d+/g, '')
const day = (iso: string) => iso.replaceAll('-', '')
const dayAfter = (iso: string) => day(new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10))

/** Programs that keep an event go by this to tell a newer version. Seconds since 2026, as it has to fit 31 bits. */
const sequence = (changed: Date) => Math.max(0, Math.floor((changed.getTime() - Date.UTC(2026, 0, 1)) / 1000))

const STATUS = { on: 'CONFIRMED', maybe: 'TENTATIVE', off: 'CANCELLED' } as const

function event(e: CalendarEntry): string[] {
  const { when } = e
  const times =
    typeof when.start === 'string'
      ? [`DTSTART;VALUE=DATE:${day(when.start)}`, `DTEND;VALUE=DATE:${dayAfter(when.end as string)}`]
      : [`DTSTART:${moment(when.start)}`, ...(when.end ? [`DTEND:${moment(when.end as Date)}`] : [])]
  return [
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    // In a calendar that's published, the stamp is when the event last changed.
    `DTSTAMP:${moment(e.changed)}`,
    `LAST-MODIFIED:${moment(e.changed)}`,
    `SEQUENCE:${sequence(e.changed)}`,
    ...times,
    `SUMMARY:${text(e.title)}`,
    ...(e.about ? [`DESCRIPTION:${text(e.about)}`] : []),
    ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
    ...(e.position ? [`GEO:${e.position.latitude};${e.position.longitude}`] : []),
    `URL:${e.url}`,
    `STATUS:${STATUS[e.status]}`,
    // Only what they're going to makes them look busy.
    `TRANSP:${e.status === 'on' ? 'OPAQUE' : 'TRANSPARENT'}`,
    'END:VEVENT',
  ]
}

/** How often programs that ask are told to look again. Google and Outlook decide for themselves. */
const REFRESH = 'PT2H'

export function icsCalendar({ name, about, entries }: Calendar): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sailing Scores//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `NAME:${text(name)}`,
    `X-WR-CALNAME:${text(name)}`,
    `DESCRIPTION:${text(about)}`,
    `X-WR-CALDESC:${text(about)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${REFRESH}`,
    `X-PUBLISHED-TTL:${REFRESH}`,
    ...entries.flatMap(event),
    'END:VCALENDAR',
  ]
    .map((line) => `${fold(line)}\r\n`)
    .join('')
}
