/** Putting chat messages together for display. */
import type { HubMessage, HubMessagePage } from '../types/hub'

/** Add one message, or replace it if it's already there. Ids grow with time, so they give the order. */
export function putMessage(messages: HubMessage[], message: HubMessage): HubMessage[] {
  const i = messages.findIndex((m) => m.id === message.id)
  if (i >= 0) return messages.with(i, message)
  return [...messages, message].sort((a, b) => a.id - b.id)
}

/**
 * Bring what's on screen up to date with the latest page, after a time offline. If more was sent
 * than fits in a page there would be a hole in the middle, so start again from the page.
 */
export function catchUp(current: HubMessagePage, latest: HubMessagePage): HubMessagePage {
  const last = current.messages.at(-1)
  const first = latest.messages[0]
  if (!last || !first || (latest.more && first.id > last.id)) return latest
  const older = current.messages.filter((m) => m.id < first.id)
  return { messages: [...older, ...latest.messages], more: older.length ? current.more : latest.more }
}

export interface ChatLine {
  message: HubMessage
  /** Set on the first message of a day. */
  day: string | null
  /** Show who wrote it and when: false when it carries on from the message before. */
  heading: boolean
}

const CONTINUES_MS = 5 * 60_000

/** Messages with day breaks, and quick follow-ups by one person run together. `dayOf` gives a time's local day. */
export function chatLines(messages: HubMessage[], dayOf: (iso: string) => string): ChatLine[] {
  return messages.map((message, i) => {
    const before = messages[i - 1]
    const day = dayOf(message.createdAt)
    const newDay = !before || dayOf(before.createdAt) !== day
    const continues =
      !newDay &&
      !!before?.author &&
      before.author.userId === message.author?.userId &&
      Date.parse(message.createdAt) - Date.parse(before.createdAt) < CONTINUES_MS
    return { message, day: newDay ? day : null, heading: !continues }
  })
}

/** Split text into plain parts and web links. Only http and https become links. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = []
  let end = 0
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    // Leave out punctuation that ends the sentence, and a ")" the link didn't open.
    let url = match[0].replace(/[.,;:!?'\]]+$/, '')
    if (url.endsWith(')') && !url.includes('(')) url = url.slice(0, -1)
    if (!URL.canParse(url)) continue
    if (match.index > end) parts.push({ text: text.slice(end, match.index) })
    parts.push({ text: url, href: url })
    end = match.index + url.length
  }
  if (end < text.length) parts.push({ text: text.slice(end) })
  return parts
}
