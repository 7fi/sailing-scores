/**
 * The links that stop one kind of notification without logging in. A link carries who and which kind,
 * signed with the site's secret so that nobody can make one for someone else, and all it can do is turn
 * emails off. It lasts long enough to work from an old email found in an inbox.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { NotificationKind } from '../../shared/types/api'
import { NOTIFICATION_KINDS } from '../../shared/validation/constants'

const LASTS_DAYS = 365
const DAY = 24 * 60 * 60 * 1000

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(`unsubscribe:${body}`).digest()

export function unsubscribeToken(userId: string, kind: NotificationKind, secret: string, now = new Date()): string {
  const body = Buffer.from(JSON.stringify([userId, kind, Math.floor(now.getTime() / DAY) + LASTS_DAYS])).toString('base64url')
  return `${body}.${sign(body, secret).toString('base64url')}`
}

/** Who and what a link is for, or null if it isn't one of ours or is too old. */
export function readUnsubscribeToken(token: unknown, secret: string, now = new Date()): { userId: string; kind: NotificationKind } | null {
  if (typeof token !== 'string' || token.length > 500 || !secret) return null
  const [body, mac, ...rest] = token.split('.')
  if (!body || !mac || rest.length) return null
  const given = Buffer.from(mac, 'base64url')
  const right = sign(body, secret)
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null
  const [userId, kind, lastDay] = JSON.parse(Buffer.from(body, 'base64url').toString()) as [string, NotificationKind, number]
  if (Math.floor(now.getTime() / DAY) > lastDay || !NOTIFICATION_KINDS.includes(kind)) return null
  return { userId, kind }
}
