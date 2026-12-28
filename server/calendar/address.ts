/**
 * The private address of someone's calendar. Calendar programs can't log in, so the address is what lets them in: a
 * random key kept in calendar_feeds, and a signature made with the site's secret, which nobody can make from the table.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** Both halves: 128 bits, as 22 characters. */
const HALF = 16
const TOKEN = /^([\w-]{22})([\w-]{22})$/

const sign = (key: string, secret: string) => createHmac('sha256', secret).update(`calendar:${key}`).digest().subarray(0, HALF)

export const newCalendarKey = () => randomBytes(HALF).toString('base64url')

export const calendarToken = (key: string, secret: string) => key + sign(key, secret).toString('base64url')

/** The key in an address, or null if this site didn't make it. */
export function readCalendarToken(token: string, secret: string): string | null {
  const [, key, mac] = TOKEN.exec(token) ?? []
  if (!key || !mac || !secret) return null
  const [given, right] = [Buffer.from(mac, 'base64url'), sign(key, secret)]
  return given.length === right.length && timingSafeEqual(given, right) ? key : null
}
