/**
 * Accounts: Better Auth's endpoints under /api/auth (register, log in, log out, password), and
 * /api/me for who is logged in. Each action resolves to an error message, or null when it worked.
 */
import { createAuthClient } from 'better-auth/client'
import type { Me } from '~~/shared/types/api'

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
}

/** Also logs out every other session. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<string | null> {
  const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
  return error ? error.message || 'Could not change the password.' : null
}

/**
 * Who is logged in. While rendering on the server, pass `useRequestFetch()` so the request's
 * cookies go along.
 */
export const fetchMe = (fetcher: typeof $fetch = $fetch) => fetcher<Me>('/api/me')
