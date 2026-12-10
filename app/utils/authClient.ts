import { createAuthClient } from 'better-auth/client'

/** Better Auth's browser client for /api/auth (sign up, sign in, sign out, change password). */
export const authClient = createAuthClient()
