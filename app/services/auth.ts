/**
 * Accounts: Better Auth's endpoints under /api/auth (register, log in, log out, passwords), and
 * /api/me for who is logged in. Each action resolves to an error message, or null when it worked.
 */
import { createAuthClient } from 'better-auth/client'
import type { AccountDeletion, Me } from '~~/shared/types/api'

const authClient = createAuthClient()

export async function logIn(email: string, password: string): Promise<string | null> {
  const { error } = await authClient.signIn.email({ email, password })
  return error ? error.message || 'Email or password is incorrect.' : null
}

export async function register(account: { name: string; email: string; password: string }): Promise<string | null> {
  const { error } = await authClient.signUp.email(account)
  return error ? error.message || 'Could not create the account.' : null
}

export async function logOut(): Promise<void> {
  await authClient.signOut()
  // The session took this browser's notifications with it. Forgetting them here too can take a while.
  dropPush().catch(() => {})
}

/** Also logs out every other session. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<string | null> {
  const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
  return error ? error.message || 'Could not change the password.' : null
}

/** What to know before deleting your account. */
export const fetchAccountDeletion = () => $fetch<AccountDeletion>('/api/me/account')

/** Delete your account, which logs it out everywhere. */
export async function deleteAccount(password: string): Promise<void> {
  await $fetch('/api/me/account', { method: 'DELETE', body: { password } })
  // Takes away this browser's cookie and its notifications.
  await logOut().catch(() => {})
}

/** Ask for a link to set a new password. It doesn't say whether the address has an account. */
export async function requestPasswordReset(email: string): Promise<string | null> {
  const { error } = await authClient.requestPasswordReset({ email })
  return error ? error.message || 'Could not send the email.' : null
}

/** Set a new password with the token from the link, which logs the account out everywhere. */
export async function resetPassword(token: string, newPassword: string): Promise<{ error: string; oldLink: boolean } | null> {
  const { error } = await authClient.resetPassword({ token, newPassword })
  return error ? { error: error.message || 'Could not set the password.', oldLink: error.code === 'INVALID_TOKEN' } : null
}

/**
 * Who is logged in. While rendering on the server, pass `useRequestFetch()` so the request's
 * cookies go along.
 */
export const fetchMe = (fetcher: typeof $fetch = $fetch) => fetcher<Me>('/api/me')
