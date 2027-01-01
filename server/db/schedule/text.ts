/** Reading what people type into a schedule: dates, times, deadlines and notes. */
import { addDays } from '../../../shared/utils/weekend'
import { addMonths, isIsoDate, weekday } from '../../../shared/utils/calendar'

export const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

/** All capitals because it's short for something. */
const SHORT_FOR = /^(?:MAISA|MCSA|NEISA|PCCSC|SAISA|SEISA|ICSA|NWICSA|ILCA|SNETR|LEIOR|GLIOR|SCOR|USNA|USCGA|USMMA|USSCMC|UNCW|SDSU|UCSB|UCSD|NYYC|MBYC|PCCS?|ACCS?|II|III|IV)$/

/** "THE WEBB/WOOLUM REGATTA" -> "The Webb/Woolum Regatta". Only names written that way: "BDC" and "SNETR" stay. */
export function unshout(name: string): string {
  const loud = (name.match(/[A-Z][A-Z']{3,}/g) ?? []).filter((w) => !SHORT_FOR.test(w))
  if (loud.length < 2 && !loud.some((w) => w.length >= 6)) return name
  return name.replace(/[A-Z][A-Z']{2,}/g, (w) => (SHORT_FOR.test(w) || (w.length === 3 && !/^(?:THE|AND|FOR|CUP|VAN|WAR|DAY|MEN|SUN|SAT|TOP)$/.test(w)) ? w : w[0] + w.slice(1).toLowerCase()))
    .replace(/\bMc([a-z])/g, (_, c: string) => `Mc${c.toUpperCase()}`)
    .replace(/(?<=\S\s)(?:The|And|For)(?=\s)/g, (w) => w.toLowerCase())
}

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g
/** Also with an extension, and without separators when it's ten digits in a row. */
const PHONE = /(?:\+?1[-. ]?)?(?:\(\d{3}\)\s?|\d{3}[-. ])\d{3}[-. ]?\d{4}(?:\s?(?:x|ext\.?)\s?\d+)?|\b\d{10}\b/g
/** "Contact Jane Doe", "Email Jane Doe or John Roe:" name someone, with or without the address. Ends where the names do. */
const PERSON =
  /\b(?:[Pp]lease\s+)?(?:[Cc]ontact|CONTACT|[Ee]-?[Mm]ail|EMAIL|[Cc]all|CALL|[Tt]ext|[Nn]otify)\s*:?\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}(?:\s*(?:,|&|\band\b|\bor\b)\s*[A-Z][\w'’-]+\s+[A-Z][\w'’-]+(?=\s*(?:[,;.:(&]|$|at\b|and\b|or\b)))*(?:\s*(?:\bat\b|\bor\b|:))*/g
const HOST_WORDS = /\b(?:host|the|your|icsa|maisa|neisa|saisa|seisa|mcsa|pccsc)\b/i

/** Notes as they can be shown: one line per point, and nobody's name, email address or phone number. Null if nothing's left. */
export function cleanNotes(...parts: (string | null | undefined)[]): string | null {
  const lines = parts
    .flatMap((p) => (p ?? '').split(/\n+/))
    .map((line) =>
      squash(
        line
          .replace(PERSON, (found) => (HOST_WORDS.test(found) ? found : ''))
          .replace(EMAIL, '')
          .replace(PHONE, ''),
      )
        .replace(/\(\s*\)/g, '')
        .replace(/\s+([,;.])/g, '$1')
        .replace(/[,;.:]*\.[,;.:]*(?=\s|$)/g, '.')
        .replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, ''),
    )
    .filter((line) => /[a-z0-9]/i.test(line))
  return [...new Set(lines)].join('\n').slice(0, 2000) || null
}

/** "$35 entry fee", "No entry fee", "Pay Entry Fee", or "$300 entry includes dinner" with what it includes. */
const ENTRY_FEE = /(?:\b(?:no|pay)\s+)?(?:\$\d+\s+)?\bentry fees?\b|\$\d+ entry\b[^.\n]*/gi

/** Notes without what it costs to enter, which is for whoever pays and not for a regatta's page. Null if nothing's left. */
export function withoutEntryFee(notes: string | null): string | null {
  const lines = (notes ?? '').split('\n').map((line) => {
    if (line.search(ENTRY_FEE) < 0) return line
    // What's left of a list, "NOR for entry fee, venue and housing", and of points between slashes, dashes or periods.
    return line
      .replace(ENTRY_FEE, '\0')
      .replace(/\0,\s*/g, '')
      .replace(/\s*[/–-]\s*\0(?=\s*(?:[/–.-]|$))|(?<=^|\.\s)\0\s*[/–.-]\s*/g, '')
      .replace(/\s*\0\s*/g, ' ')
      .replace(/^[\s,;:.–-]+|[\s,;:–-]+$/g, '')
  })
  return lines.filter((line) => /[a-z0-9]/i.test(line)).join('\n') || null
}

// ---------------------------------------------------------------- dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** By how they start, with the misspellings seen so far: "Sept.", "Febuary", "Sepetember", "Spetember". */
function monthNumber(word: string): number | null {
  const w = word.toLowerCase()
  if (/^sp?e?p?t/.test(w)) return 9
  const i = MONTHS.indexOf(w.slice(0, 3))
  return i < 0 ? null : i + 1
}

const iso = (y: number, m: number, d: number) => {
  const text = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return isIsoDate(text) ? text : null
}

export interface DateSpan {
  start: string
  end: string
}

/** The year a tab is for. On one for a fall, January comes after December. */
export interface TabYear {
  year: number
  fall: boolean
}

/**
 * An event's days: "Jan 16-17", "Feb 28 - Mar 1", "October 31-Nov. 1", "3/6-7", "4/29-5/1", "1/9/27", "Jan 8-9, 2028".
 * `tab` is for the dates that don't say (most). Null for "TBD" and the like.
 */
export function parseDates(text: string, tab: TabYear | number): DateSpan | null {
  let year = typeof tab === 'number' ? tab : tab.year
  const yearOf = (month: number) => (typeof tab !== 'number' && tab.fall && year === tab.year && month < 8 ? year + 1 : year)
  let t = squash(text).replace(/[–—]/g, '-')
  // A year at the end, or typed badly ("2-28" for 2028), which is then the one that puts it a year on.
  const own = /[,\s/]\s*(20\d\d)\s*$/.exec(t)
  if (own) {
    year = Number(own[1])
    t = t.slice(0, own.index)
  } else if (/,\s*\d-\d\d\s*$/.test(t)) {
    t = t.replace(/,\s*\d-\d\d\s*$/, '')
    year++
  }
  const word = /^([A-Za-z]+)\.?\s*(\d{1,2})(?:\s*-\s*(?:([A-Za-z]+)\.?\s*)?(\d{1,2}))?(?!\d)/.exec(t)
  if (word) {
    const from = monthNumber(word[1]!)
    const to = word[3] ? monthNumber(word[3]) : from
    if (!from || !to) return null
    const y = yearOf(from)
    return span(iso(y, from, Number(word[2])), iso(to < from ? y + 1 : y, to, Number(word[4] ?? word[2])))
  }
  const numbers = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?:\s*-\s*(?:(\d{1,2})\/)?(\d{1,2})(?:\/(\d{2}|\d{4}))?)?(?!\d)/.exec(t)
  if (!numbers) return null
  const given = numbers[3] ?? numbers[6]
  const from = Number(numbers[1])
  const y = given ? (Number(given) % 100) + 2000 : yearOf(from)
  const to = Number(numbers[4] ?? from)
  return span(iso(y, from, Number(numbers[2])), iso(to < from ? y + 1 : y, to, Number(numbers[5] ?? numbers[2])))
}

/** Ten days is longer than any event; more is a typo. */
function span(start: string | null, end: string | null): DateSpan | null {
  if (!start || !end || end < start || end > addDays(start, 10)) return null
  return { start, end }
}

/** Whether every day is a Friday, Saturday or Sunday, when nearly all college regattas are. */
export function atWeekend({ start, end }: DateSpan): boolean {
  for (let d = start; d <= end; d = addDays(d, 1)) if (![5, 6, 0].includes(weekday(d))) return false
  return true
}

/** "s27" for January to July, "f27" for August to December. */
export const seasonOf = (date: string) => `${Number(date.slice(5, 7)) >= 8 ? 'f' : 's'}${date.slice(2, 4)}`

// ---------------------------------------------------------------- drop deadline

/**
 * The last time a day came round before an event, from "8.23", "09/16", "12/15/2026" or "March 6". People leave last year's
 * year on dates they copy, so only the month and day count.
 */
export function dayBefore(text: string, end: string): string | null {
  const t = squash(text).replace(/^(\d{1,2})\.(\d{1,2})/, '$1/$2')
  const day = /^\d{1,2}\/\d{1,2}/.exec(t)?.[0] ?? /^[a-z]+\.?\s*\d{1,2}/i.exec(t)?.[0]
  if (!day) return null
  const year = Number(end.slice(0, 4))
  return [year, year - 1].map((y) => parseDates(day, y)?.start).find((d) => d && d <= end) ?? null
}

/** When a team can last drop out without a penalty, worked out from "1 Month", "2 Weeks" or a date. */
export function parseDeadline(text: string, start: string): string | null {
  const before = /^(\d)\s*(mon|we+k|day)/i.exec(squash(text))
  if (!before) {
    const day = dayBefore(text, start)
    return day && day >= addDays(start, -120) ? day : null
  }
  const n = Number(before[1])
  if (before[2]!.toLowerCase() !== 'mon') return addDays(start, -n * (before[2]!.toLowerCase() === 'day' ? 1 : 7))
  const month = addMonths(start.slice(0, 7), -n)
  const last = addDays(`${addMonths(month, 1)}-01`, -1)
  return [`${month}-${start.slice(8)}`, last].sort()[0]!
}

// ---------------------------------------------------------------- times

/** "9:00 AM", "10:30am", "9:30:00 AM", "12 PM", "1030", "930", "900" -> "09:00". */
function clock(text: string): string | null {
  const m = /^(\d{1,2})(?::?(\d{2}))?(?::\d{2})?\s*(am|pm|a|p)?\.?$/i.exec(text.trim())
  if (!m || (m[2] == null && !m[3])) return null
  let hour = Number(m[1])
  const minute = Number(m[2] ?? 0)
  if (m[3]?.toLowerCase().startsWith('p') && hour < 12) hour += 12
  // Nobody reports before six: "1:00" without am or pm is the afternoon.
  else if (!m[3] && hour < 6) hour += 12
  return hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : null
}

const TIME = String.raw`(?:\d{1,2}:\d{2}(?::\d{2})?|\d{3,4}|\d{1,2})(?!\d)\s*(?:am|pm)?`

export interface ReportTimes {
  report: string | null
  reportLater: string | null
}

/**
 * When to report on the first day and on later ones: "9:00 AM", "10:30 AM Sat 9:30 AM Sun", "Sat- 1030 Sun - 0930",
 * "1030/930 AM", "11:45 AM 8:00 AM". One time alone is for every day.
 */
export function parseReport(text: string, { start, end }: DateSpan): ReportTimes {
  const t = squash(text)
  const days: { day: number | null; time: string }[] = []
  const DAY: Record<string, number> = { fri: 5, sat: 6, sun: 0 }
  const pattern = new RegExp(String.raw`(?:(fri|sat|sun)[a-z]*\.?\s*[-:]?\s*)?(${TIME})(?:\s*[/,]?\s*(fri|sat|sun)[a-z]*(?:\s*/\s*(sun)[a-z]*)?)?`, 'gi')
  // A day before the time or after it, never one of each: "Sat 1030 Sun 930" has them before.
  const dayFirst = /^(fri|sat|sun)/i.test(t)
  for (const m of t.matchAll(dayFirst ? new RegExp(String.raw`(fri|sat|sun)[a-z]*\.?\s*[-:]?\s*(${TIME})`, 'gi') : pattern)) {
    const time = clock(m[2]!)
    if (!time) continue
    const named = (dayFirst ? m[1] : (m[3] ?? m[1]))?.toLowerCase()
    days.push({ day: named ? DAY[named]! : null, time })
    if (m[4]) days.push({ day: DAY[m[4].toLowerCase()]!, time })
  }
  if (!days.length) return { report: null, reportLater: null }
  const several = end > start
  if (days.length === 1 && days[0]!.day == null) return { report: days[0]!.time, reportLater: several ? days[0]!.time : null }
  if (days.every((d) => d.day == null)) return { report: days[0]!.time, reportLater: several ? days[1]!.time : null }
  const on = (date: string) => days.find((d) => d.day === weekday(date))?.time ?? null
  // On a one-day event the label can be wrong ("9:30 AM Sat, SUNDAY ONLY"); its only time is still its time.
  if (!several) return { report: on(start) ?? days[0]!.time, reportLater: null }
  return { report: on(start), reportLater: on(addDays(start, 1)) ?? on(end) }
}

/** The start of racing, where notes say: "first race 11:00", "racing starts at 10am". */
export function parseStartTime(text: string): string | null {
  const m = new RegExp(String.raw`\b(?:first (?:race|warning|start)|racing (?:starts|begins)|start(?:ing)? time|warning)\s*(?:at|is|:|-|–|will be)*\s*(${TIME})`, 'i').exec(squash(text))
  return m ? clock(m[1]!) : null
}
