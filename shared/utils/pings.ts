/** Pings in the team hub's chat: an @ and a teammate's name, or @everyone. Who a message pings comes from its text alone. */
import type { HubPings } from '../types/hub'
import { linkParts } from './chat'

export const EVERYONE = 'everyone'
export const noPings = (): HubPings => ({ everyone: false, people: [] })

export interface Pingable {
  userId: string
  name: string
}

/** An @ that starts a word, so not the one in an email address. */
const AT = /(?<![\p{L}\p{N}_.@])@(?=\S)/gu
/** Where a name ends: "@Ann's" is Ann, "@Anna" isn't, and neither is "@Ann-Marie". */
const NAME_ENDS = '(?![\\p{L}\\p{N}_]|-\\p{L})'
const ends = new RegExp(`^${NAME_ENDS}`, 'u')
const collator = new Intl.Collator('en', { sensitivity: 'base' })
/** Case and accents don't matter: few people type them on a phone. */
const startsWith = (text: string, name: string) => collator.compare(text.slice(0, name.length), name) === 0 && ends.test(text.slice(name.length))
const firstName = (name: string) => name.split(' ')[0]!
const longest = <T>(all: T[], name: (x: T) => string) => {
  const most = Math.max(...all.map((x) => name(x).length))
  return all.filter((x) => name(x).length === most)
}

/** Who a message pings out of the people who can read it. A first name is enough when only one of them has it. */
export function findPings(text: string, people: Pingable[]): HubPings {
  const found = noPings()
  const plain = linkParts(text).filter((p) => !p.href)
  for (const part of plain) {
    for (const { index } of part.text.matchAll(AT)) {
      const rest = part.text.slice(index + 1)
      if (startsWith(rest, EVERYONE)) {
        found.everyone = true
        continue
      }
      let length = 0
      // Two people with the same name are both pinged.
      let hit = longest(people.filter((p) => startsWith(rest, p.name)), (p) => p.name)
      if (hit.length) length = hit[0]!.name.length
      else {
        hit = longest(people.filter((p) => startsWith(rest, firstName(p.name))), (p) => firstName(p.name))
        if (hit.length !== 1) continue
        length = firstName(hit[0]!.name).length
      }
      for (const { userId } of hit) if (!found.people.some((p) => p.userId === userId)) found.people.push({ userId, name: rest.slice(0, length) })
    }
  }
  return found
}

export const pings = (found: HubPings, userId: string | undefined) => found.everyone || found.people.some((p) => p.userId === userId)

export interface MessagePart {
  text: string
  href?: string
  /** It's a ping: of this user (`me`) or someone else. */
  ping?: 'me' | 'other'
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A message's text in parts, with its links and pings apart, as `userId` sees it. */
export function messageParts(text: string, found: HubPings, userId?: string): MessagePart[] {
  const names = [...(found.everyone ? [EVERYONE] : []), ...found.people.map((p) => p.name)].sort((a, b) => b.length - a.length)
  const parts = linkParts(text)
  if (!names.length) return parts
  const ping = new RegExp(`(?<![\\p{L}\\p{N}_.@])@(${names.map(escaped).join('|')})${NAME_ENDS}`, 'giu')
  return parts.flatMap((part): MessagePart[] => {
    if (part.href) return [part]
    const out: MessagePart[] = []
    let end = 0
    for (const match of part.text.matchAll(ping)) {
      if (match.index > end) out.push({ text: part.text.slice(end, match.index) })
      const name = match[1]!.toLowerCase()
      const mine = (found.everyone && name === EVERYONE) || found.people.some((p) => p.userId === userId && p.name.toLowerCase() === name)
      out.push({ text: match[0], ping: mine ? 'me' : 'other' })
      end = match.index + match[0].length
    }
    if (end < part.text.length) out.push({ text: part.text.slice(end) })
    return out
  })
}

// ---------------------------------------------------------------- while writing

/** The name being written after an @, just before the cursor. Null when there's none. */
export const pingBeingWritten = (before: string): string | null => before.match(/(?:^|[^\p{L}\p{N}_.@])@((?:[\p{L}\p{M}'’-]+ ?){0,4})$/u)?.[1] ?? null

/** Who could be meant by it: names with a word that starts that way, those that start with it first. */
export function suggestPings<P extends Pingable>(written: string, people: P[]): (P | typeof EVERYONE)[] {
  const start = written.toLowerCase()
  const begins = (name: string) => name.toLowerCase().startsWith(start)
  // The name is there in full, so they're on to the rest of the message.
  if (start.endsWith(' ') && [EVERYONE, ...people.map((p) => p.name.toLowerCase())].includes(start.trimEnd())) return []
  const names = people.filter((p) => begins(p.name) || p.name.split(' ').some(begins))
  return [...(EVERYONE.startsWith(start) ? [EVERYONE] as const : []), ...names.filter((p) => begins(p.name)), ...names.filter((p) => !begins(p.name))]
}
