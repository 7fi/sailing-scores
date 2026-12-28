/**
 * Read a list of people pasted from a spreadsheet, a CSV file, an email or a document. It runs in the browser, so what
 * isn't a name or a class year (emails, phone numbers) is dropped there and never sent anywhere.
 */
import { nameKey } from './duplicates'
import { normalizeForMatch } from './match'
import { cleanName, splitName } from './names'
import { seniorYear, type TypedPerson } from './roster'

export interface PastedRoster {
  people: TypedPerson[]
  /** Lines with something in them that isn't a first and last name. */
  unread: string[]
  /** Names came in two columns that don't say which is the first name, so it may be the other way round. */
  eitherOrder: boolean
}

type Column = 'name' | 'first' | 'last' | 'year' | null

const HEADERS: [Column, RegExp][] = [
  ['first', /^(first|given|fore) ?name$|^first$/],
  ['last', /^(last|family|sur) ?name$|^last$/],
  ['name', /^((full|sailor|student|athlete|player|member)s? )?names?$|^(sailor|student|athlete|player|member)s?$/],
  ['year', /\b(class|grad|graduation|yr|year|yog)\b/],
]
const columnOf = (cell: string): Column => HEADERS.find(([, is]) => is.test(normalizeForMatch(cell)))?.[0] ?? null

/** What each column is, if this row is a header: it names a column of names, and nobody. */
function readHeader(cells: string[]): Column[] | null {
  const columns = cells.map(columnOf)
  const named = columns.includes('name') || (columns.includes('first') && columns.includes('last'))
  return named && !cells.some((c) => /[\d@]/.test(c)) ? columns : null
}

/** Cells of a line of CSV, where a quoted one can have the separator in it. */
function splitCells(line: string, separator: string): string[] {
  const cells = ['']
  let quoted = false
  for (const c of line) {
    if (c === '"') quoted = !quoted
    else if (c === separator && !quoted) cells.push('')
    else cells[cells.length - 1] += c
  }
  return cells
}

const EMAILS = /<[^<>\n]*>|[^\s,;<>"]+@[^\s,;<>"]+/g
const LIST_MARK = /^(?:[-*•·–]|\d{1,3}[.)])\s+/

/** Years after the seniors' that each class graduates. The short ones could be a name too ("So"). */
const STANDINGS: [RegExp, number][] = [
  [/^(fr|frosh|freshman|freshmen|first year|1st year)$/, 3],
  [/^(so|soph|sophomore|second year|2nd year)$/, 2],
  [/^(jr|junior|third year|3rd year)$/, 1],
  [/^(sr|senior|fourth year|4th year)$/, 0],
]

/** "2027", "'27", "Class of 2027" or "Junior", as a class year. */
export function readClassYear(text: string, season: string): number | null {
  const t = normalizeForMatch(text).replace(/^(class of|c o|class|co) /, '')
  const seniors = seniorYear(season)
  if (/^(19|20)\d\d$/.test(t)) return Number(t)
  // Two digits can be an age or a jersey number, so only the years people at college have.
  if (/^\d\d$/.test(t)) return 2000 + Number(t) >= seniors - 3 && 2000 + Number(t) <= seniors + 5 ? 2000 + Number(t) : null
  const standing = STANDINGS.find(([is]) => is.test(t))
  return standing ? seniors + standing[1] : null
}

/** Take a class year off the end of a name: "Jane Doe '27", "Jane Doe (2027)". */
function yearInName(text: string, season: string): { name: string; gradYear: number | null } {
  const m = /^(.*?\p{L}\.?)[\s,(\[]+((?:class of |c\/o )?['’‘]?(?:\d{4}|\d{2}))[)\]]?$/iu.exec(text)
  const gradYear = m ? readClassYear(m[2]!, season) : null
  return gradYear ? { name: m![1]!, gradYear } : { name: text, gradYear: null }
}

/** "DOE" or "doe" as "Doe". Names with both cases are left as they are. */
function tidyCase(name: string): string {
  if (name !== name.toUpperCase() && name !== name.toLowerCase()) return name
  return name
    .toLowerCase()
    .replace(/(^|[\s'’-])\p{L}/gu, (m) => m.toUpperCase())
    .replace(/\b(Ii|Iii|Iv)\b/g, (m) => m.toUpperCase())
}

interface Cell {
  name: string | null
  gradYear: number | null
}
const isName = (text: string) => /\p{L}/u.test(text) && !/\d/.test(text)
const words = (text: string) => text.split(' ').length
/** "So" and "Jr" beside a whole name are classes. On their own beside a first name, they're a last name. */
const SHORT_STANDING = /^(fr|so|jr|sr)\.?$/i

function readCells(cells: string[], season: string): Cell[] {
  const wholeName = cells.filter((c) => isName(c) && !SHORT_STANDING.test(c) && !readClassYear(c, season))
  const hasName = wholeName.length > 1 || wholeName.some((c) => words(c) > 1)
  return cells.map((text) => {
    const gradYear = SHORT_STANDING.test(text) && !hasName ? null : readClassYear(text, season)
    if (gradYear) return { name: null, gradYear }
    const inName = yearInName(text, season)
    return { name: isName(inName.name) ? inName.name : null, gradYear: inName.gradYear }
  })
}

export function readRoster(text: string, season: string): PastedRoster {
  const plain = text.replace(EMAILS, '')
  const count = (c: string) => plain.split(c).length
  const separator = plain.includes('\t') ? '\t' : count(';') > count(',') ? ';' : ','
  const lines = plain
    .split(/\r?\n/)
    .map((line) => splitCells(line, separator).map((c) => cleanName(c).replace(LIST_MARK, '')))
    .filter((cells) => cells.some((c) => /[\p{L}\d]/u.test(c)))

  const people: TypedPerson[] = []
  const unread: string[] = []
  const add = (first: string, last: string, gradYear: number | null) => {
    const person = { firstName: tidyCase(cleanName(first)), lastName: tidyCase(cleanName(last)), gradYear }
    if (!person.firstName || !person.lastName) return void unread.push(cleanName(`${first} ${last}`))
    const key = (p: TypedPerson) => nameKey(`${p.firstName} ${p.lastName}`)
    const twin = people.find((p) => key(p) === key(person) && (!p.gradYear || !gradYear || p.gradYear === gradYear))
    if (twin) twin.gradYear ??= gradYear
    else people.push(person)
  }
  const addFull = (name: string, gradYear: number | null) => {
    const comma = name.indexOf(',')
    if (comma > 0) return add(name.slice(comma + 1), name.slice(0, comma), gradYear)
    const { first, last } = splitName(name)
    add(first, last, gradYear)
  }

  const header = lines.length ? readHeader(lines[0]!) : null
  if (header) {
    for (const cells of lines.slice(1)) {
      const cell = (column: Column) => cells[header.indexOf(column)] ?? ''
      const inName = yearInName(cell('name'), season)
      const gradYear = readClassYear(cell('year'), season) ?? inName.gradYear
      if (header.includes('first') && header.includes('last')) add(cell('first'), cell('last'), gradYear)
      else addFull(inName.name, gradYear)
    }
    return { people, unread, eitherOrder: false }
  }

  // Without a header, each cell says for itself what it is, and only the whole list says whether two names on a
  // line are one person's or two people.
  const rows = lines.map((cells) => readCells(cells, season))
  const namesIn = (row: Cell[]) => row.flatMap((c) => c.name ?? [])
  const oneWord = (names: string[]) => names.some((n) => words(n) === 1)
  const inColumns = rows.map(namesIn).some((names) => names.length === 2 && oneWord(names))
  // "Smith, John" as people write it, but "John,Smith" and a spreadsheet's columns in the order they're usually in.
  const lastFirst = separator === ',' && /,\s/.test(plain)
  let eitherOrder = false

  rows.forEach((row, i) => {
    const names = namesIn(row)
    if (!names.length) return void unread.push(lines[i]!.filter(Boolean).join(' '))
    if (names.length > 1 && (inColumns || oneWord(names))) {
      const [a, b] = names as [string, string]
      eitherOrder = true
      add(lastFirst ? b : a, lastFirst ? a : b, row.find((c) => c.gradYear)?.gradYear ?? null)
      return
    }
    // Everyone on the line, each with the class year in or after their name, or before the first.
    const found: { name: string; gradYear: number | null }[] = []
    let first: number | null = null
    for (const { name, gradYear } of row) {
      if (name) found.push({ name, gradYear: gradYear ?? (found.length ? null : first) })
      else if (found.length) found.at(-1)!.gradYear ??= gradYear
      else first ??= gradYear
    }
    for (const p of found) addFull(p.name, p.gradYear)
  })
  return { people, unread, eitherOrder }
}
