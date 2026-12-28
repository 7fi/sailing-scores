import { betterAuth } from 'better-auth'
import { dropResetLinks } from '../db/queries/account'
import { confirmLetter, resetLetter } from '../email/account'
import { letterEmail, type Letter } from '../email/letter'

const HOUR = 60 * 60

/** Reset emails to one account. Better Auth limits how many one visitor can ask for; this is for many asking at once. */
const resetLimit = createLimit(5, HOUR * 1000)

/**
 * Better Auth on the same mysql2 pool as the rest of the app (tables from 001_auth.sql).
 * Mounted at /api/auth/**; the sign-in pages call it through app/services/auth.ts.
 * Server code reads the session with getSessionUser (server/utils/session.ts).
 *
 * Without email set up there's no resetting passwords or confirming addresses, and everything else works.
 */
function createAuth() {
  const config = useRuntimeConfig()
  const email = canEmail()
  const send = (to: string, letter: (site: string, siteName: string, token: string) => Letter, token: string) =>
    sendEmail({ to, ...letterEmail(letter(siteUrl(), config.public.siteName, token), config.public.siteName) })

  return betterAuth({
    database: getPool(),
    secret: config.betterAuthSecret || undefined,
    emailAndPassword: {
      enabled: true,
      ...(email && {
        sendResetPassword: async ({ user, token }) => {
          if (resetLimit.take(user.id)) await send(user.email, resetLetter, token)
        },
        resetPasswordTokenExpiresIn: HOUR,
        revokeSessionsOnPasswordReset: true,
        // The link was in an email to them, so the address is theirs.
        onPasswordReset: async ({ user }) => {
          const { internalAdapter } = await useAuth().$context
          await Promise.all([
            dropResetLinks(user.id),
            user.emailVerified ? null : internalAdapter.updateUser(user.id, { emailVerified: true }),
          ])
        },
      }),
    },
    // Nobody has to confirm to log in: accounts from before there was email never did.
    ...(email && {
      emailVerification: {
        sendVerificationEmail: ({ user, token }) => send(user.email, confirmLetter, token),
        sendOnSignUp: true,
        expiresIn: 24 * HOUR,
      },
    }),
    // It would write to any unconfirmed address for anyone. /api/me/confirm-email does it for the person logged in.
    disabledPaths: ['/send-verification-email'],
    advanced: {
      // Railway's edge proxy sets X-Real-IP to the client address. X-Forwarded-For arrives
      // with more than one hop, which Better Auth won't trust without a proxy list.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
      // Emails go out after the answer. Waiting for them would take longer for an address that has an account,
      // which would tell whoever asked. Better Auth logs any that fail.
      backgroundTasks: { handler: (task) => void task },
    },
  })
}

let auth: ReturnType<typeof createAuth> | undefined

export function useAuth() {
  auth ??= createAuth()
  return auth
}
