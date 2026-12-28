import type { Letter } from './letter'

/*
 * Emails about the account itself. They're sent to whatever address was typed in on the register page, so
 * they don't repeat the name typed in with it: that would let anyone have us send their words to a stranger.
 */

export const confirmLetter = (site: string, siteName: string, token: string): Letter => ({
  subject: `Confirm your email address for ${siteName}`,
  intro: [`Someone, hopefully you, registered at ${siteName} with this address. Confirm that it's yours to get notifications by email.`],
  button: { label: 'Confirm this address', url: `${site}/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent('/email-confirmed')}` },
  outro: ["The link works for a day. If you didn't register, ignore this email: we won't send notifications to an address nobody confirmed."],
})

export const resetLetter = (site: string, siteName: string, token: string): Letter => ({
  subject: `Set a new password for ${siteName}`,
  intro: [`Someone, hopefully you, asked for a new password for the ${siteName} account with this address.`],
  button: { label: 'Set a new password', url: `${site}/reset-password?token=${encodeURIComponent(token)}` },
  outro: ["The link works for an hour, once. If you didn't ask for it, ignore this email: your password stays as it is."],
})
