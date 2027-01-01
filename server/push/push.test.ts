import { describe, expect, it } from 'vitest'
import type { HubMessage } from '../../shared/types/hub'
import { pushDeviceInput } from '../../shared/validation/schemas'
import { chatNotice } from './chat'
import { isPushService } from './services'

const message = (body: string): HubMessage => ({
  id: 7, channelId: 3, author: { userId: 'u', name: 'Ann Lee', slug: null }, body, createdAt: '', editedAt: null, deleted: false,
})
const channel = { id: 3, name: 'general', sailorsOnly: false }

describe('a message as a notification', () => {
  it('says where, who and what, and opens the channel', () => {
    expect(chatNotice('brown', channel, message('Vans leave\n\nat 7'))).toEqual({
      title: 'general', body: 'Ann Lee: Vans leave at 7', url: '/hub/brown/chat/3', tag: 'chat-3', order: 7,
    })
  })
  it('tells a regatta’s two chats apart', () => {
    expect(chatNotice('brown', { ...channel, name: 'Owen Trophy', sailorsOnly: true }, message('hi')).title).toBe('Owen Trophy (sailors only)')
  })
  it('cuts a long one without splitting an emoji, and fits what a push service takes', () => {
    const { body } = chatNotice('brown', channel, message('⛵'.repeat(4000)))
    expect(body).toBe(`Ann Lee: ${'⛵'.repeat(300)}…`)
    const widest = chatNotice('a'.repeat(100), { ...channel, name: '😀'.repeat(80) }, message('😀'.repeat(2000)))
    expect(Buffer.byteLength(JSON.stringify(widest))).toBeLessThan(3900)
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
