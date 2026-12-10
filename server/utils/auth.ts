import { betterAuth } from 'better-auth'

/**
 * Better Auth on the same mysql2 pool as the rest of the app (tables from 001_auth.sql).
 * Mounted at /api/auth/**; the sign-in pages call it through app/utils/authClient.ts.
 * Server code reads the session with getSessionUser (server/utils/session.ts).
 */
function createAuth() {
  return betterAuth({
    database: getPool(),
    secret: useRuntimeConfig().betterAuthSecret || undefined,
    emailAndPassword: { enabled: true },
    advanced: {
      // Railway's edge proxy sets X-Real-IP to the client address. X-Forwarded-For arrives
      // with more than one hop, which Better Auth won't trust without a proxy list.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
  })
}

let auth: ReturnType<typeof createAuth> | undefined

export function useAuth() {
  auth ??= createAuth()
  return auth
}
