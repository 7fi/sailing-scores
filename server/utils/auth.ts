import { betterAuth } from 'better-auth'

/**
 * Better Auth on the same mysql2 pool as the rest of the app (tables from 001_auth.sql).
 * Mounted at /api/auth/**. Sign-in UI arrives in milestone 2.
 */
function createAuth() {
  return betterAuth({
    database: getPool(),
    secret: useRuntimeConfig().betterAuthSecret || undefined,
    emailAndPassword: { enabled: true },
  })
}

let auth: ReturnType<typeof createAuth> | undefined

export function useAuth() {
  auth ??= createAuth()
  return auth
}
