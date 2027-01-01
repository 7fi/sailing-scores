/**
 * Writes to /api/me, /api/manage and /api/hub are authorized by the session cookie, and a message from the contact
 * page carries whose it is, so refuse ones a browser sent from another site. Better Auth checks its own endpoints. Requests with no Origin header
 * (curl, scripts) carry no cross-site risk and pass.
 */
const PROTECTED = ['/api/me', '/api/manage', '/api/hub', '/api/contact']

export default defineEventHandler((event) => {
  if (event.method === 'GET' || event.method === 'HEAD' || event.method === 'OPTIONS') return
  if (!PROTECTED.some((p) => event.path.startsWith(p))) return
  const origin = getHeader(event, 'origin')
  if (!origin) return
  let host: string
  try {
    host = new URL(origin).host
  } catch {
    fail(403, 'Bad origin.')
  }
  if (host !== getRequestHost(event, { xForwardedHost: true })) fail(403, 'Cross-site request refused.')
})
