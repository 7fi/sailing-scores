import type { H3Event } from 'h3'

export interface SessionUser {
  id: string
  name: string
  email: string
}

/** The signed-in user, or null. Looked up once per request. */
export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  if (event.context.sessionUser !== undefined) return event.context.sessionUser as SessionUser | null
  const session = await useAuth().api.getSession({ headers: event.headers })
  const user = session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null
  event.context.sessionUser = user
  event.context.sessionId = session?.session.id
  return user
}

export async function requireUser(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) fail(401, 'Sign in first.')
  return user
}

/** The signed-in user's session on this browser. Its id, not its token: knowing it lets nobody in. */
export async function requireSessionId(event: H3Event): Promise<string> {
  await requireUser(event)
  return event.context.sessionId as string
}
