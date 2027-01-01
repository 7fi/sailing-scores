import { describe, expect, it } from 'vitest'
import type { HubMessage } from '../types/hub'
import { catchUp, chatLines, linkParts, putMessage } from './chat'

const message = (id: number, over: Partial<HubMessage> = {}): HubMessage => ({
  id,
  channelId: 1,
  author: { userId: 'a', name: 'Ann', slug: 'ann' },
  body: `m${id}`,
  pings: { everyone: false, people: [] },
  createdAt: new Date(Date.UTC(2026, 11, 24, 12, id)).toISOString(),
  editedAt: null,
  deleted: false,
  ...over,
})
const ids = (messages: HubMessage[]) => messages.map((m) => m.id)

describe('putMessage', () => {
  it('adds a message once, though both the reply and the stream deliver it', () => {
    const once = putMessage([message(1)], message(2))
    expect(ids(putMessage(once, message(2)))).toEqual([1, 2])
  })
  it('replaces an edited message in place', () => {
    const edited = putMessage([message(1), message(2)], message(1, { body: 'new' }))
    expect(edited.map((m) => m.body)).toEqual(['new', 'm2'])
  })
  it('keeps the order when messages arrive out of order', () => {
    expect(ids(putMessage([message(1), message(3)], message(2)))).toEqual([1, 2, 3])
  })
})

describe('catchUp', () => {
  it('adds what was missed and keeps the older messages already loaded', () => {
    const now = catchUp({ messages: [1, 2, 3, 4].map((n) => message(n)), more: false }, { messages: [3, 4, 5].map((n) => message(n)), more: true })
    expect(ids(now.messages)).toEqual([1, 2, 3, 4, 5])
    expect(now.more).toBe(false)
  })
  it('starts again when more was missed than one page holds', () => {
    const now = catchUp({ messages: [message(1), message(2)], more: false }, { messages: [message(8), message(9)], more: true })
    expect(ids(now.messages)).toEqual([8, 9])
    expect(now.more).toBe(true)
  })
  it('picks up edits made meanwhile', () => {
    const now = catchUp({ messages: [message(1)], more: false }, { messages: [message(1, { body: '', deleted: true })], more: false })
    expect(now.messages[0]!.deleted).toBe(true)
  })
})

describe('chatLines', () => {
  const day = (iso: string) => iso.slice(0, 10)
  it('runs quick messages by one person together', () => {
    const lines = chatLines([message(1), message(2), message(20), message(21, { author: { userId: 'b', name: 'Bo', slug: null } })], day)
    expect(lines.map((l) => l.heading)).toEqual([true, false, true, true])
    expect(lines.map((l) => l.day)).toEqual(['2026-12-24', null, null, null])
  })
  it('starts a new heading on a new day and between deleted accounts', () => {
    const lines = chatLines(
      [
        message(1, { author: null, createdAt: '2026-12-24T23:59:00Z' }),
        message(2, { author: null, createdAt: '2026-12-24T23:59:30Z' }),
        message(3, { author: null, createdAt: '2026-12-25T00:00:00Z' }),
      ],
      day,
    )
    expect(lines.map((l) => l.heading)).toEqual([true, true, true])
    expect(lines[2]!.day).toBe('2026-12-25')
  })
})

describe('linkParts', () => {
  it('links web addresses without the punctuation around them', () => {
    expect(linkParts('Sheet (https://a.co/x?y=1). Also http://b.co!')).toEqual([
      { text: 'Sheet (' },
      { text: 'https://a.co/x?y=1', href: 'https://a.co/x?y=1' },
      { text: '). Also ' },
      { text: 'http://b.co', href: 'http://b.co' },
      { text: '!' },
    ])
  })
  it('keeps a bracket that belongs to the address', () => {
    expect(linkParts('https://en.wikipedia.org/wiki/Port_(nautical)')[0]!.href).toBe('https://en.wikipedia.org/wiki/Port_(nautical)')
  })
  it('never links anything but http and https', () => {
    expect(linkParts('javascript:alert(1) data:text/html,x')).toEqual([{ text: 'javascript:alert(1) data:text/html,x' }])
  })
})
