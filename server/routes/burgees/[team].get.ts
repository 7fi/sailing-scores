import { queryOne } from '../../utils/db'

/** Shown for teams that haven't uploaded a burgee. */
const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 24"><path d="M.5.7 35 12 .5 23.3Z" fill="#cbd5e1" stroke="#94a3b8" stroke-width=".8" stroke-linejoin="round"/></svg>`

/** GET /burgees/{team-slug}: the team's PNG burgee, or a neutral placeholder. */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'team') ?? ''
  const row = await queryOne<{ image: Buffer; updated_at: Date }>(
    `SELECT b.image, b.updated_at FROM burgees b JOIN teams t ON t.id = b.team_id WHERE t.slug = ?`,
    [slug],
  )

  // Cache briefly and revalidate with an ETag, so a new upload shows up within minutes.
  setResponseHeader(event, 'Cache-Control', 'public, max-age=300, stale-while-revalidate=86400')
  if (!row) {
    setResponseHeader(event, 'Content-Type', 'image/svg+xml')
    return PLACEHOLDER
  }
  const etag = `"${slug}-${row.updated_at.getTime()}"`
  setResponseHeader(event, 'ETag', etag)
  if (getRequestHeader(event, 'if-none-match') === etag) {
    setResponseStatus(event, 304)
    return null
  }
  setResponseHeader(event, 'Content-Type', 'image/png')
  return row.image
})
