/** Mail services anyone can have an address at, so sharing one says nothing about who someone is. */
const ANYONE = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com',
  'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'zoho.com', 'comcast.net', 'verizon.net', 'att.net',
])

export const emailDomain = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase()

/** An address's domain, if it's an organization's, and how many of the others are at it too. */
export function sharedDomain(email: string, others: string[]): { name: string; others: number } | null {
  const name = emailDomain(email)
  return ANYONE.has(name) ? null : { name, others: others.filter((e) => emailDomain(e) === name).length }
}
