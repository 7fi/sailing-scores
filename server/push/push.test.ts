import { describe, expect, it } from 'vitest'
import type { HubMessage } from '../../shared/types/hub'
import { notificationChoices } from '../../shared/utils/notifications'
import { pushDeviceInput } from '../../shared/validation/schemas'
import { chatNotice, hears } from './chat'
import { isPushService } from './services'

const message = (body: string, pings: HubMessage['pings'] = { everyone: false, people: [] }): HubMessage => ({
  id: 7, channelId: 3, author: { userId: 'u', name: 'Ann Lee', slug: null }, body, pings, createdAt: '', editedAt: null, deleted: false,
})
const channel = { id: 3, name: 'general', sailorsOnly: false }

describe('a message as a notification', () => {
  it('says where, who and what, and opens the channel', () => {
    expect(chatNotice('brown', channel, message('Vans leave\n\nat 7'), 'bo')).toEqual({
      title: 'general', body: 'Ann Lee: Vans leave at 7', url: '/hub/brown/chat/3', tag: 'chat-3', stack: true, order: 7,
    })
  })
  it('tells a regatta’s two chats apart', () => {
    expect(chatNotice('brown', { ...channel, name: 'Owen Trophy', sailorsOnly: true }, message('hi'), 'bo').title).toBe('Owen Trophy (sailors only)')
  })
  it('cuts a long one without splitting an emoji, and fits what a push service takes', () => {
    const { body } = chatNotice('brown', channel, message('⛵'.repeat(4000)), 'bo')
    expect(body).toBe(`Ann Lee: ${'⛵'.repeat(300)}…`)
    const widest = chatNotice('a'.repeat(100), { ...channel, name: '😀'.repeat(80) }, message('😀'.repeat(2000)), 'bo')
    expect(Buffer.byteLength(JSON.stringify(widest))).toBeLessThan(3900)
  })
})

describe('a ping', () => {
  const toBo = message('@Bo hi', { everyone: false, people: [{ userId: 'bo', name: 'Bo' }] })
  const toAll = message('@everyone hi', { everyone: true, people: [] })
  it('says so to whoever it is for', () => {
    expect(chatNotice('brown', channel, toBo, 'bo').title).toBe('Ann Lee pinged you in general')
    expect(chatNotice('brown', channel, toBo, 'cy').title).toBe('general')
    expect(chatNotice('brown', channel, toAll, 'cy').title).toBe('Ann Lee pinged everyone in general')
  })
  it('gets to people by what they turned off, for everything or one channel', () => {
    const push = (...off: string[]) => notificationChoices(off.map((kind) => ({ via: 'push', kind, on: false })), true).push
    const plain = message('hi')
    const told = (m: HubMessage, level: 'all' | 'pings' | 'none', ...off: string[]) => hears(m, 'bo', level, push(...off))
    expect([told(plain, 'all'), told(toBo, 'all'), told(toAll, 'all')]).toEqual([true, true, true])
    // Only pings, in this channel or everywhere.
    expect([told(plain, 'pings'), told(toBo, 'pings'), told(toAll, 'pings')]).toEqual([false, true, true])
    expect([told(plain, 'all', 'messages'), told(toBo, 'all', 'messages')]).toEqual([false, true])
    // Without pings, one is a message like any other.
    expect([told(toBo, 'all', 'pings'), told(toBo, 'pings', 'pings'), told(toBo, 'all', 'pings', 'messages')]).toEqual([true, false, false])
    // Off is off.
    expect([told(toBo, 'none'), told(toBo, 'all', 'all')]).toEqual([false, false])
  })
})

describe('where notifications may be sent', () => {
  it('takes the browsers’ push services', () => {
    for (const url of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGuQ',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ]) expect(isPushService(url), url).toBe(true)
  })
  it('and nothing else', () => {
    for (const url of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://fcm.googleapis.com.example.com/x',
      'https://example.com/push.apple.com',
      'https://evilpush.apple.com.example.com/',
      'https://notpush.apple.com/',
      'https://127.0.0.1/',
      'https://user@web.push.apple.com/x',
      'nonsense',
    ]) expect(isPushService(url), url).toBe(false)
  })
  it('only with keys of the right size', () => {
    const keys = { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16).toString('base64url') }
    const input = { endpoint: 'https://web.push.apple.com/x', keys, first: true }
    expect(pushDeviceInput.safeParse(input).success).toBe(true)
    expect(pushDeviceInput.safeParse({ ...input, keys: { ...keys, auth: 'AAAA' } }).success).toBe(false)
    expect(pushDeviceInput.safeParse({ ...input, keys: { ...keys, p256dh: 'AAAA' } }).success).toBe(false)
  })
})
